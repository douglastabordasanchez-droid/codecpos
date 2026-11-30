-- 0174 · Mis finanzas: plan del mes, ingresos esperados y avisos de cobro.
--
-- 1) finanzas_fijos ya no es solo «pagos fijos»: también son los ingresos que
--    se esperan cada mes (la cuota de un cliente). Cada fila puede repetirse
--    cada N meses (el agua llega cada dos), empezar y terminar en un mes (una
--    cuota que se acaba, un pago único) y, si es el cobro de un negocio de
--    Codec POS, avisarle a ese negocio dos días antes.
-- 2) Cada cuenta dice para qué es: diario, ahorro, recibir o por cerrar.
-- 3) Los avisos de las billeteras se ponen solos en la cuenta de esa app,
--    con una categoría por palabras (D1 es mercado, Uber es transporte) y,
--    si el valor coincide con un ingreso o gasto esperado del mes, quedan
--    ligados a él (la cuota de Papotas queda cobrada sola).
-- 4) Cron diario: aviso al negocio dos días antes de su cuota.

alter table public.finanzas_fijos add column if not exists tipo text not null default 'gasto';
alter table public.finanzas_fijos add column if not exists cada_meses int not null default 1;
alter table public.finanzas_fijos add column if not exists mes_inicio text;
alter table public.finanzas_fijos add column if not exists hasta_mes text;
alter table public.finanzas_fijos add column if not exists nota text;
alter table public.finanzas_fijos add column if not exists cliente_id uuid references public.clientes_pos(id) on delete set null;
alter table public.finanzas_fijos add column if not exists avisar_cliente boolean not null default false;
do $$ begin
  alter table public.finanzas_fijos add constraint finanzas_fijos_tipo_chk check (tipo in ('gasto', 'ingreso'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.finanzas_fijos add constraint finanzas_fijos_cada_chk check (cada_meses between 1 and 12);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.finanzas_fijos add constraint finanzas_fijos_meses_chk check (
    (mes_inicio is null or mes_inicio ~ '^\d{4}-\d{2}$') and (hasta_mes is null or hasta_mes ~ '^\d{4}-\d{2}$'));
exception when duplicate_object then null; end $$;

alter table public.finanzas_cuentas add column if not exists proposito text;
do $$ begin
  alter table public.finanzas_cuentas add constraint finanzas_cuentas_proposito_chk check (proposito in ('diario', 'ahorro', 'recibir', 'cerrar'));
exception when duplicate_object then null; end $$;

-- ¿Un fijo va en este mes ('YYYY-MM')?
create or replace function public._finanzas_fijo_aplica(p_cada int, p_inicio text, p_hasta text, p_mes text)
returns boolean
language sql
immutable
as $$
  select (p_hasta is null or p_mes <= p_hasta)
     and (p_inicio is null or p_mes >= p_inicio)
     and (coalesce(p_cada, 1) <= 1 or p_inicio is null or
          mod((split_part(p_mes, '-', 1)::int * 12 + split_part(p_mes, '-', 2)::int)
            - (split_part(p_inicio, '-', 1)::int * 12 + split_part(p_inicio, '-', 2)::int), p_cada) = 0)
$$;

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
    when t ~ '(drogueria|farmacia|cruz verde|farmatodo|locatel|eps|clinica|odontolog)' then 'salud'
    when t ~ '(cine|cinecolombia|procinal|cinemark|bar\M|discoteca|tienda de juegos|steam|playstation)' then 'entretenimiento'
    when t ~ '(falabella|zara|arturo calle|koaj|studio f|adidas|nike|totto)' then 'ropa'
    when t ~ '(diezmo|ofrenda|iglesia)' then 'diezmo'
    when t ~ '(enviaste|le enviaste|transferiste|envio a|enviado a)' then 'envios'
    else 'otros' end
  from (select lower(translate(coalesce(p_texto, ''), 'ÁÉÍÓÚáéíóúÑñ', 'AEIOUaeiouNn')) as t) x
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
  select id into v_cuenta from public.finanzas_cuentas c
  where c.libro_id = v_libro and c.activa
    and (c.tipo = v_entidad
      or (v_entidad <> '' and lower(c.nombre) like '%' || replace(v_entidad, '_', ' ') || '%')
      or (v_app is not null and length(split_part(lower(c.nombre), ' ', 1)) >= 2
          and (v_app like split_part(lower(c.nombre), ' ', 1) || '%' or split_part(lower(c.nombre), ' ', 1) like v_app || '%')))
  order by (c.tipo = v_entidad) desc, c.created_at
  limit 1;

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
  else
    v_categoria := public._finanzas_categoria_aviso(v_texto, v_tipo);
  end if;

  insert into public.finanzas_movimientos (libro_id, fecha, tipo, ambito, categoria, monto, cuenta_id, descripcion, origen, por_revisar, huella, fijo_id)
  values (v_libro, v_hoy, v_tipo, v_ambito, v_categoria, v_monto, v_cuenta, v_desc, 'aviso', true, nullif(p_huella, ''), v_fijo.id)
  on conflict (libro_id, huella) where huella is not null do nothing;
  if not found then return 'repetido'; end if;
  return 'anotado';
end;
$$;
revoke all on function public.finanzas_registrar_aviso(text, text, text, text) from public;
grant execute on function public.finanzas_registrar_aviso(text, text, text, text) to anon, authenticated;

-- Aviso a cada negocio dos días antes de su cuota (si aún no se cobró ese mes).
create or replace function public.finanzas_avisos_cobro()
returns int
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_objetivo date := (now() at time zone 'America/Bogota')::date + 2;
  v_mes text := to_char(v_objetivo, 'YYYY-MM');
  v_ultimo int := extract(day from (date_trunc('month', v_objetivo) + interval '1 month - 1 day'))::int;
  v_meses text[] := array['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  f record;
  v_lic uuid;
  v_n int := 0;
begin
  for f in
    select * from public.finanzas_fijos
    where activo and tipo = 'ingreso' and avisar_cliente and cliente_id is not null
      and public._finanzas_fijo_aplica(cada_meses, mes_inicio, hasta_mes, v_mes)
      and least(dia_mes, v_ultimo) = extract(day from v_objetivo)::int
  loop
    if exists (select 1 from public.finanzas_movimientos m where m.fijo_id = f.id and to_char(m.fecha, 'YYYY-MM') = v_mes) then continue; end if;
    -- Si en los últimos 3 días ya le salió un aviso de pago, no se repite.
    if exists (select 1 from public.avisos_licencia a where a.cliente_id = f.cliente_id and a.created_at > now() - interval '3 days'
               and a.tipo in ('PAGO_PENDIENTE_HOY', 'VENCE_EN_2_DIAS', 'VENCE_EN_1_DIA')) then continue; end if;
    select id into v_lic from public.licencias where cliente_id = f.cliente_id and vigente order by created_at desc limit 1;
    if v_lic is null then continue; end if;
    insert into public.avisos_licencia (cliente_id, licencia_id, tipo, programado_para, mensaje)
    values (f.cliente_id, v_lic, 'PAGO_PENDIENTE_HOY', now(),
      'Hola, tu cuota de Codec POS por $' || replace(to_char(f.monto, 'FM999G999G999'), ',', '.') || ' vence el ' ||
      extract(day from v_objetivo)::int || ' de ' || v_meses[extract(month from v_objetivo)::int] ||
      '. Puedes pagar en Planes o enviarnos el comprobante por WhatsApp. ¡Gracias!')
    on conflict do nothing;
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;
revoke all on function public.finanzas_avisos_cobro() from public, anon, authenticated;

do $$ begin
  perform cron.unschedule('finanzas-avisos-cobro');
exception when others then null; end $$;
-- 9:00 a. m. de Bogotá.
select cron.schedule('finanzas-avisos-cobro', '0 14 * * *', 'select public.finanzas_avisos_cobro()');
