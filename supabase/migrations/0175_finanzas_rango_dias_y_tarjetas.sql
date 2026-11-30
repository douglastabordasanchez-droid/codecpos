-- 0175 · Mis finanzas: pagos con rango de días y tarjetas de crédito.
--
-- 1) Un gasto fijo se paga en un rango (el arriendo del 1 al 5): dia_desde es
--    el primer día y dia_mes sigue siendo el último (el límite).
-- 2) Una cuenta tipo tarjeta tiene cupo, día de corte y día de pago. Su saldo
--    es negativo: lo que se debe.

alter table public.finanzas_fijos add column if not exists dia_desde int;
do $$ begin
  alter table public.finanzas_fijos add constraint finanzas_fijos_dia_desde_chk check (dia_desde is null or (dia_desde between 1 and 31 and dia_desde <= dia_mes));
exception when duplicate_object then null; end $$;

alter table public.finanzas_cuentas add column if not exists cupo numeric(14,2);
alter table public.finanzas_cuentas add column if not exists dia_corte int;
alter table public.finanzas_cuentas add column if not exists dia_pago int;
do $$ begin
  alter table public.finanzas_cuentas add constraint finanzas_cuentas_tarjeta_chk check (
    (cupo is null or cupo >= 0) and (dia_corte is null or dia_corte between 1 and 31) and (dia_pago is null or dia_pago between 1 and 31));
exception when duplicate_object then null; end $$;
