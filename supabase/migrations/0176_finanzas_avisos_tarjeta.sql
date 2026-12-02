-- 0176 · Mis finanzas: compras con tarjeta de crédito desde los avisos del celular.
--
-- «Nubank | Compra aprobada por $73.300,00 … con tu tarjeta terminada en 9315» se
-- anota en la cuenta tipo tarjeta de esa app (sube lo que debes), y «Pagaste tu
-- tarjeta» pasa como movimiento entre cuentas (no cuenta dos veces como gasto).
-- La cuenta se reconoce por cualquier palabra de su nombre («Tarjeta Nu» con Nubank).

-- Categoría de un gasto por las palabras del aviso.
create or replace function public._finanzas_categoria_aviso(p_texto text, p_tipo text)
returns text
language sql
immutable
as $$
  select case
    when p_tipo = 'ingreso' then 'otros'
    when t ~ '(\md1\M|exito|olimpica|carulla|jumbo|\mara\M|surtimax|makro|alkosto|metro|isimo|justo y bueno|supermercado|fruver|panaderia|carniceria)' then 'mercado'
    when t ~ '(uber|didi|cabify|indrive|picap|transmilenio|tullave|sitp|terpel|primax|texaco|biomax|gasolina|peaje|parqueadero)' then 'transporte'
    when t ~ '(rappi|ifood|domicilios|restaurante|frisby|kfc|mcdonald|burger|crepes|el corral|presto|subway|juan valdez|tostao|oma)' then 'restaurantes'
    when t ~ '(netflix|spotify|youtube|disney|prime video|hbo|max\.com|apple\.com|google|claude|anthropic|openai|chatgpt|icloud|microsoft|adobe|canva)' then 'suscripciones'
    when t ~ '(claro|movistar|tigo|\mwom\M|etb|recarga)' then 'celular'
    when t ~ '(enel|codensa|vanti|gas natural|acueducto|eaab|epm|aseo)' then 'servicios'
    when t ~ '(drogueria|farmacia|cruz verde|farmatodo|locatel|\meps\M|clinica|odontolog|salud|medic|laboratorio|optica|hospital)' then 'salud'
    when t ~ '(cine|cinecolombia|procinal|cinemark|bar\M|discoteca|tienda de juegos|steam|playstation)' then 'entretenimiento'
    when t ~ '(falabella|zara|arturo calle|koaj|studio f|adidas|nike|totto)' then 'ropa'
    when t ~ '(diezmo|ofrenda|iglesia)' then 'diezmo'
    when t ~ '(enviaste|le enviaste|transferiste|envio a|enviado a)' then 'envios'
    else 'otros' end
  from (select lower(translate(coalesce(p_texto, ''), 'ÁÉÍÓÚáéíóúÑñ', 'AEIOUaeiouNn')) as t) x
$$;

-- ¿Esta cuenta es la de la app o entidad que avisó?
create or replace function public._finanzas_cuenta_coincide(p_nombre text, p_tipo text, p_entidad text, p_app text)
returns boolean
language sql
immutable
as $$
  select coalesce(p_tipo = nullif(p_entidad, ''), false)
    or (coalesce(p_entidad, '') <> '' and lower(p_nombre) like '%' || replace(p_entidad, '_', ' ') || '%')
    or (p_app is not null and exists (
      select 1 from unnest(string_to_array(lower(translate(p_nombre, 'ÁÉÍÓÚáéíóú', 'AEIOUaeiou')), ' ')) w
      where length(w) >= 2 and w not in ('de', 'la', 'el', 'mi', 'mis', 'del', 'los', 'las', 'con', 'cuenta', 'tarjeta', 'banco', 'bank', 'ahorros', 'ahorro', 'credito')
        and (p_app like w || '%' or w like p_app || '%')))
$$;

create or replace function public.finanzas_registrar_aviso(p_token text, p_texto text, p_entidad text default null, p_huella text default null)
returns text
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_libro uuid;
  v_texto text := left(coalesce(p_texto, ''), 500);
  v_norm text;
  v_clase record;
  v_tipo text;
  v_monto numeric;
  v_cuenta uuid;
  v_destino uuid;
  v_es_tarjeta boolean;
  v_pago_tarjeta boolean;
  v_entidad text := lower(coalesce(p_entidad, ''));
  v_app text;
  v_hoy date := (now() at time zone 'America/Bogota')::date;
  v_mes text := to_char((now() at time zone 'America/Bogota')::date, 'YYYY-MM');
  v_fijo record;
  v_categoria text;
  v_ambito text := 'personal';
  v_desc text;
begin
  if coalesce(p_token, '') = '' then raise exception 'Falta el código de Mis finanzas'; end if;
  select id into v_libro from public.finanzas_libros where token_avisos = p_token;
  if v_libro is null then raise exception 'Código de Mis finanzas inválido'; end if;

  select * into v_clase from public.clasificar_aviso_pago(v_texto);
  if v_clase.clasificacion = 'recibido' then v_tipo := 'ingreso';
  elsif v_clase.clasificacion = 'enviado' then v_tipo := 'gasto';
  else return 'ignorado: ' || coalesce(v_clase.motivo, 'no es un movimiento');
  end if;

  v_norm := lower(translate(v_texto, 'ÁÉÍÓÚáéíóúÑñ', 'AEIOUaeiouNn'));
  if v_tipo = 'gasto' and v_norm ~ '(rechazad|declinad|no procesad|no fue posible|no se pudo|fallid|fondos insuficientes|saldo insuficiente)' then
    return 'ignorado: el movimiento no se hizo';
  end if;

  v_monto := public._finanzas_monto_aviso(v_texto);
  if v_monto is null or v_monto <= 0 then return 'ignorado: sin valor'; end if;

  if exists (
    select 1 from public.finanzas_movimientos
    where libro_id = v_libro and origen = 'aviso' and tipo = v_tipo and monto = v_monto
      and created_at > now() - interval '3 minutes'
  ) then
    return 'repetido';
  end if;

  -- La app que avisó viene al inicio («Nu | Recibiste…», «Global66 | …»).
  if position('|' in v_texto) between 2 and 40 then
    v_app := lower(trim(split_part(v_texto, '|', 1)));
  end if;
  -- Compra con tarjeta de crédito: va a la cuenta tipo tarjeta de esa app (sube la deuda).
  -- Pago de la tarjeta: no es gasto, es plata que pasa de tu cuenta a la tarjeta.
  v_es_tarjeta := v_norm ~ '(tarjeta|credito)' and v_norm !~ 'debito';
  v_pago_tarjeta := v_tipo = 'gasto' and v_norm ~ '(pag[a-z]* (\$ ?[0-9.,]+ )?(de |a |para )?(tu |la |su )?tarjeta|abon[a-z]* (\$ ?[0-9.,]+ )?a (tu |la )?tarjeta|pago (de )?(tu )?(tarjeta|tc\M))';

  select c.id into v_cuenta from public.finanzas_cuentas c
  where c.libro_id = v_libro and c.activa and public._finanzas_cuenta_coincide(c.nombre, c.tipo, v_entidad, v_app)
  order by ((c.tipo = 'tarjeta') = (v_es_tarjeta and not v_pago_tarjeta)) desc, (c.tipo = v_entidad) desc, c.created_at
  limit 1;

  if v_pago_tarjeta then
    select c.id into v_destino from public.finanzas_cuentas c
    where c.libro_id = v_libro and c.activa and c.tipo = 'tarjeta'
    order by public._finanzas_cuenta_coincide(c.nombre, c.tipo, v_entidad, v_app) desc, c.created_at
    limit 1;
    if v_destino is not null then
      if v_cuenta = v_destino then v_cuenta := null; end if;
      v_tipo := 'transferencia';
    end if;
  end if;

  -- ¿Es un ingreso o gasto esperado del mes, aún sin registrar, del mismo valor (2 %)?
  select f.* into v_fijo from public.finanzas_fijos f
  where f.libro_id = v_libro and f.activo and f.tipo = v_tipo
    and public._finanzas_fijo_aplica(f.cada_meses, f.mes_inicio, f.hasta_mes, v_mes)
    and abs(f.monto - v_monto) <= f.monto * 0.02
    and not exists (select 1 from public.finanzas_movimientos m where m.fijo_id = f.id and to_char(m.fecha, 'YYYY-MM') = v_mes)
  order by abs(f.dia_mes - extract(day from v_hoy)), f.created_at
  limit 1;

  v_desc := left(regexp_replace(v_texto, '\s+', ' ', 'g'), 160);
  if v_fijo.id is not null then
    v_categoria := v_fijo.categoria;
    v_ambito := v_fijo.ambito;
    v_desc := left(v_fijo.nombre || ' · ' || v_desc, 160);
  elsif v_tipo = 'transferencia' then
    v_categoria := 'transferencia';
  else
    v_categoria := public._finanzas_categoria_aviso(v_texto, v_tipo);
  end if;

  insert into public.finanzas_movimientos (libro_id, fecha, tipo, ambito, categoria, monto, cuenta_id, cuenta_destino_id, descripcion, origen, por_revisar, huella, fijo_id)
  values (v_libro, v_hoy, v_tipo, case when v_tipo = 'transferencia' then 'personal' else v_ambito end, v_categoria, v_monto, v_cuenta, v_destino, v_desc, 'aviso', true, nullif(p_huella, ''), v_fijo.id)
  on conflict (libro_id, huella) where huella is not null do nothing;
  if not found then return 'repetido'; end if;
  return 'anotado';
end;
$$;
revoke all on function public.finanzas_registrar_aviso(text, text, text, text) from public;
grant execute on function public.finanzas_registrar_aviso(text, text, text, text) to anon, authenticated;
