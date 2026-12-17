-- Entradas de inventario: qué entró, cuándo, cuánto y quién lo ingresó.
--
-- Alimenta Inventario › Reporte de entradas (caja, web y celular). Cada fila es
-- un producto de una entrada. La caja las guarda primero en el equipo y las
-- sube con el mismo id, así un reintento nunca las repite. Es un historial: no
-- mueve el stock y no se edita ni se borra desde la aplicación.
create table if not exists public.entradas_inventario (
  id uuid primary key,
  cliente_id uuid not null references public.clientes_pos(id) on delete cascade,
  tienda_id text not null default 'tienda_principal',
  ingresado_en timestamptz not null,
  origen text not null check (origen in ('entrada', 'producto_nuevo', 'edicion', 'importacion', 'compra')),
  producto_ref text,
  codigo text,
  producto text not null,
  cantidad numeric not null check (cantidad > 0),
  unidad text,
  costo numeric,
  proveedor text,
  factura text,
  usuario text,
  created_at timestamptz not null default now()
);
create index if not exists idx_entradas_inventario_fecha on public.entradas_inventario (cliente_id, ingresado_en desc);

alter table public.entradas_inventario enable row level security;

drop policy if exists entradas_inventario_select on public.entradas_inventario;
create policy entradas_inventario_select on public.entradas_inventario for select to authenticated
  using (cliente_id = (select public.current_cliente_id()) and (
    (select public.current_empleado_es_admin())
    or tienda_id = coalesce((select public.current_empleado_tienda_id()), 'tienda_principal')));

drop policy if exists entradas_inventario_insert on public.entradas_inventario;
create policy entradas_inventario_insert on public.entradas_inventario for insert to authenticated
  with check (cliente_id = (select public.current_cliente_id()));

revoke all on public.entradas_inventario from anon, authenticated;
grant select, insert on public.entradas_inventario to authenticated;

-- Lo que ya se había ingresado desde la web con «Entrada de mercancía».
insert into public.entradas_inventario (id, cliente_id, tienda_id, ingresado_en, origen, producto_ref, codigo, producto, cantidad, unidad, proveedor, usuario)
select md5('mov:' || m.id)::uuid, m.cliente_id, coalesce(m.tienda_id, 'tienda_principal'), m.creado_en, 'entrada', p.id::text, p.codigo_barras, p.nombre, m.cantidad,
       case when p.tipo_producto = 'granel' then 'kg' else p.unidad end,
       nullif(regexp_replace(m.referencia, '^Entrada( · )?', ''), ''), m.usuario
from public.movimientos_stock_sede m
join public.productos p on p.id = m.producto_id
where m.referencia like 'Entrada%' and m.cantidad > 0
on conflict (id) do nothing;
