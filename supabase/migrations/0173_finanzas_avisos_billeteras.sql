-- 0173 · Mis finanzas lee las billeteras del dueño.
--
-- La app Android (Codec Verify) ya distingue un aviso de dinero RECIBIDO de
-- uno ENVIADO. Con este cambio, si el dueño lo activa en su celular, los dos
-- se anotan solos en su libro de Mis finanzas: lo que recibe como ingreso y lo
-- que envía, paga o compra como gasto. Quedan «por revisar» para que con un
-- toque les ponga categoría (tinto, regalo, mercado...) o los borre.
--
-- El celular no tiene sesión de Supabase: se identifica con un código secreto
-- del libro (token_avisos) que la web le pasa al activar la lectura. Ese
-- código solo sirve para anotar avisos en ese libro; no deja leer nada.

alter table public.finanzas_libros add column if not exists token_avisos text unique;

alter table public.finanzas_movimientos add column if not exists origen text not null default 'manual';
alter table public.finanzas_movimientos add column if not exists por_revisar boolean not null default false;
alter table public.finanzas_movimientos add column if not exists huella text;
do $$ begin
  alter table public.finanzas_movimientos add constraint finanzas_movimientos_origen_chk check (origen in ('manual', 'rapido', 'aviso'));
exception when duplicate_object then null; end $$;
create unique index if not exists finanzas_movimientos_huella_idx on public.finanzas_movimientos (libro_id, huella) where huella is not null;

-- Código del libro para el celular. p_nuevo = true lo cambia (los celulares con el anterior dejan de anotar).
create or replace function public.finanzas_token_avisos(p_libro uuid, p_nuevo boolean default false)
returns text
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_token text;
begin
  if public.finanzas_rol(p_libro) not in ('dueno', 'editor') then
    raise exception 'No puedes activar la lectura de billeteras en este libro';
  end if;
  select token_avisos into v_token from public.finanzas_libros where id = p_libro;
  if v_token is null or p_nuevo then
    v_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
    update public.finanzas_libros set token_avisos = v_token where id = p_libro;
  end if;
  return v_token;
end;
$$;
revoke all on function public.finanzas_token_avisos(uuid, boolean) from public, anon;
grant execute on function public.finanzas_token_avisos(uuid, boolean) to authenticated;

-- Valor en pesos de un aviso ("$50.000", "50.000,00", "COP 1.200").
create or replace function public._finanzas_monto_aviso(p_texto text)
returns numeric
language plpgsql
immutable
set search_path to 'public'
as $$
declare
  t text;
begin
  -- Primero un valor con signo de pesos: "Pagaste en D1 $12.300" no debe leer el 1 de «D1».
  t := substring(p_texto from '\$\s?([0-9][0-9.,]*)');
  if t is null then t := substring(p_texto from '(?i)cop\s?([0-9][0-9.,]*)'); end if;
  if t is null then
    t := substring(p_texto from
      '(?i)(?:recib\w*|envi\w*|transfer\w*|pag\w*|compr\w*|retir\w*|recarg\w*|debit\w*|deposit\w*|consign\w*|abon\w*)\D{0,40}([0-9][0-9.,]{2,})');
  end if;
  if t is null then t := substring(p_texto from '([0-9][0-9.,]{3,})'); end if;
  if t is null then return null; end if;
  if t ~ ',\d{2}$' then return nullif(replace(replace(t, '.', ''), ',', '.'), '')::numeric; end if;
  if t ~ '\.\d{2}$' then return nullif(replace(t, ',', ''), '')::numeric; end if;
  return nullif(replace(replace(t, '.', ''), ',', ''), '')::numeric;
exception when others then
  return null;
end;
$$;

-- Lo llama el celular con el texto del aviso. Responde 'anotado', 'repetido' o 'ignorado: ...'.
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
  v_hoy date := (now() at time zone 'America/Bogota')::date;
begin
  if coalesce(p_token, '') = '' then raise exception 'Falta el código de Mis finanzas'; end if;
  select id into v_libro from public.finanzas_libros where token_avisos = p_token;
  if v_libro is null then raise exception 'Código de Mis finanzas inválido'; end if;

  select * into v_clase from public.clasificar_aviso_pago(v_texto);
  if v_clase.clasificacion = 'recibido' then v_tipo := 'ingreso';
  elsif v_clase.clasificacion = 'enviado' then v_tipo := 'gasto';
  else return 'ignorado: ' || coalesce(v_clase.motivo, 'no es un movimiento');
  end if;

  -- Un envío que no salió (rechazado, sin saldo, fallido) no movió plata.
  v_norm := lower(translate(v_texto, 'ÁÉÍÓÚáéíóúÑñ', 'AEIOUaeiouNn'));
  if v_tipo = 'gasto' and v_norm ~ '(rechazad|declinad|no procesad|no fue posible|no se pudo|fallid|fondos insuficientes|saldo insuficiente)' then
    return 'ignorado: el movimiento no se hizo';
  end if;

  v_monto := public._finanzas_monto_aviso(v_texto);
  if v_monto is null or v_monto <= 0 then return 'ignorado: sin valor'; end if;

  -- El mismo movimiento avisado por la app y por SMS: uno solo.
  if exists (
    select 1 from public.finanzas_movimientos
    where libro_id = v_libro and origen = 'aviso' and tipo = v_tipo and monto = v_monto
      and created_at > now() - interval '3 minutes'
  ) then
    return 'repetido';
  end if;

  -- La cuenta de esa billetera, si el dueño la creó (por tipo o por nombre).
  select id into v_cuenta from public.finanzas_cuentas
  where libro_id = v_libro and activa
    and (tipo = v_entidad or (v_entidad <> '' and lower(nombre) like '%' || replace(v_entidad, '_', ' ') || '%'))
  order by (tipo = v_entidad) desc, created_at
  limit 1;

  insert into public.finanzas_movimientos (libro_id, fecha, tipo, ambito, categoria, monto, cuenta_id, descripcion, origen, por_revisar, huella)
  values (v_libro, v_hoy, v_tipo, 'personal', 'otros', v_monto, v_cuenta, left(regexp_replace(v_texto, '\s+', ' ', 'g'), 160), 'aviso', true, nullif(p_huella, ''))
  on conflict (libro_id, huella) where huella is not null do nothing;
  if not found then return 'repetido'; end if;
  return 'anotado';
end;
$$;
revoke all on function public.finanzas_registrar_aviso(text, text, text, text) from public;
grant execute on function public.finanzas_registrar_aviso(text, text, text, text) to anon, authenticated;
