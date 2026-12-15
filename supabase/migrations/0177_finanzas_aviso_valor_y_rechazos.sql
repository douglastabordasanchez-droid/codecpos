-- Mis finanzas: dos fallas al anotar avisos de billeteras.
-- 1) «Recibimos tu pago por $70.000,00.» se leía como 7.000.000: el punto final de
--    la frase quedaba pegado al número y ya no se reconocían los centavos.
-- 2) «Tu pago por $70.000,00 no fue aprobado» (Nu) se anotaba como gasto.

create or replace function public._finanzas_monto_aviso(p_texto text)
returns numeric
language plpgsql
immutable
set search_path to 'public'
as $function$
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
  -- Puntuación de la frase pegada al final: «$70.000,00.» o «$12.300,».
  t := regexp_replace(t, '[.,]+$', '');
  if t ~ ',\d{2}$' then return nullif(replace(replace(t, '.', ''), ',', '.'), '')::numeric; end if;
  if t ~ '\.\d{2}$' then return nullif(replace(t, ',', ''), '')::numeric; end if;
  return nullif(replace(replace(t, '.', ''), ',', ''), '')::numeric;
exception when others then
  return null;
end;
$function$;

-- El chequeo de rechazos vive dentro de finanzas_registrar_aviso; se amplía con
-- las frases de Nu («no fue aprobado», «Algo salió mal con tu pago»).
do $$
declare
  v_def text;
begin
  v_def := pg_get_functiondef('public.finanzas_registrar_aviso'::regproc);
  if position('no fue aprobad' in v_def) = 0 then
    v_def := replace(v_def,
      '(rechazad|declinad|no procesad|no fue posible|no se pudo|fallid|fondos insuficientes|saldo insuficiente)',
      '(rechazad|declinad|no procesad|no fue posible|no se pudo|fallid|fondos insuficientes|saldo insuficiente|no fue aprobad|no aprobad|algo salio mal)');
    if position('no fue aprobad' in v_def) = 0 then
      raise exception 'No se encontró la lista de rechazos en finanzas_registrar_aviso';
    end if;
    execute v_def;
  end if;
end $$;
