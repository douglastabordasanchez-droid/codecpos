-- 0183 · Presentaciones: la paca, el sixpack o la caja de un producto.
--
-- Manantiales (2026-12-18): la leche se vende por unidad y por paca de 6. La
-- paca es su propio producto (su código de barras y su precio), pero no lleva
-- inventario propio: al venderla se descuentan 6 unidades del producto base.
--
--   presentacion_de_codigo  código del producto base (el que lleva el stock)
--   presentacion_unidades   cuántas unidades del base trae (6)
--
-- Se liga por código y no por id porque la caja guarda sus productos con su
-- propio id y el código es el mismo en la caja, la web y el celular.

alter table public.productos
  add column if not exists presentacion_de_codigo text,
  add column if not exists presentacion_unidades numeric;

-- Producto que lleva el inventario de p_producto y cuántas unidades descuenta
-- cada una vendida. Sin presentación (o con el base inactivo o inexistente)
-- devuelve el mismo producto con factor 1: nada cambia para los demás.
create or replace function public._producto_de_inventario(p_producto uuid, out producto_id uuid, out factor numeric)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_codigo text;
  v_unidades numeric;
  v_cliente uuid;
  v_base uuid;
begin
  producto_id := p_producto;
  factor := 1;
  select nullif(trim(presentacion_de_codigo), ''), presentacion_unidades, cliente_id
    into v_codigo, v_unidades, v_cliente
    from public.productos where id = p_producto;
  if v_codigo is null or coalesce(v_unidades, 0) <= 0 then return; end if;
  select id into v_base
    from public.productos
   where cliente_id = v_cliente and codigo_barras = v_codigo and activo is not false and id <> p_producto
   order by updated_at desc nulls last
   limit 1;
  if v_base is null then return; end if;
  producto_id := v_base;
  factor := v_unidades;
end;
$$;
revoke all on function public._producto_de_inventario(uuid) from public, anon;
grant execute on function public._producto_de_inventario(uuid) to authenticated;

-- Ventas de la caja (multitienda en la nube): igual que 0146, pero la paca
-- descuenta del producto base.
create or replace function public._descontar_stock_venta_electron()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_venta record;
  v_nube boolean;
  v_desde timestamptz;
  v_producto uuid;
  v_cantidad numeric;
begin
  if new.producto_id is null or coalesce(new.cantidad, 0) <= 0 then return new; end if;
  if public._es_servicio(new.producto_id) then return new; end if;
  select cliente_id, tienda_id, terminal_id, created_at, local_id into v_venta from public.ventas where id = new.venta_id;
  if v_venta is null or v_venta.local_id is null or coalesce(v_venta.terminal_id, '') = 'PWA' then return new; end if;
  select multitienda_nube, multitienda_nube_desde into v_nube, v_desde from public.clientes_pos where id = v_venta.cliente_id;
  if not coalesce(v_nube, false) or v_venta.created_at < v_desde then return new; end if;

  select i.producto_id, new.cantidad * i.factor into v_producto, v_cantidad
    from public._producto_de_inventario(new.producto_id) i;

  if public._es_sede_principal(v_venta.tienda_id) then
    update public.productos set stock = coalesce(stock, 0) - v_cantidad, updated_at = now()
    where id = v_producto and cliente_id = v_venta.cliente_id;
  else
    insert into public.tiendas_stock (cliente_id, tienda_id, tienda_nombre, producto_id, cantidad, actualizado_en)
    values (v_venta.cliente_id, v_venta.tienda_id, public._nombre_sede(v_venta.cliente_id, v_venta.tienda_id), v_producto, -v_cantidad, now())
    on conflict (cliente_id, tienda_id, producto_id)
    do update set cantidad = public.tiendas_stock.cantidad - v_cantidad, actualizado_en = now();
  end if;
  return new;
end;
$function$;

-- Ventas de la web y el celular: igual que 0146, con la paca descontando del base.
create or replace function public.descontar_stock_producto(p_producto_id uuid, p_cantidad numeric, p_tienda_id text default null::text)
returns void
language plpgsql
set search_path to 'public'
as $function$
declare
  v_producto uuid;
  v_cantidad numeric;
begin
  if public._es_servicio(p_producto_id) then return; end if;
  select i.producto_id, p_cantidad * i.factor into v_producto, v_cantidad
    from public._producto_de_inventario(p_producto_id) i;
  if p_tienda_id is null or p_tienda_id = 'tienda_principal' then
    update public.productos
    set stock = greatest(stock - v_cantidad, 0), updated_at = now()
    where id = v_producto;
  else
    insert into public.tiendas_stock (cliente_id, tienda_id, producto_id, cantidad)
    values (public.current_cliente_id(), p_tienda_id, v_producto, 0)
    on conflict (cliente_id, tienda_id, producto_id) do nothing;

    update public.tiendas_stock
    set cantidad = greatest(cantidad - v_cantidad, 0), actualizado_en = now()
    where cliente_id = public.current_cliente_id()
      and tienda_id = p_tienda_id
      and producto_id = v_producto;
  end if;
end;
$function$;
