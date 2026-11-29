-- Logo del negocio desde la web y el celular.
--
-- Hasta ahora el logo solo se subía desde Electron (Configuración > Logo de
-- la empresa) al bucket empresa-logos y a empresa_configuraciones.logo_path.
-- La web ya lo leía para la factura (logo arriba y marca de agua) pero no
-- tenía cómo subirlo. Esta función deja al administrador del negocio fijar
-- o quitar el logo sin tocar el resto de la configuración de Electron.

create or replace function public.actualizar_logo_negocio(p_logo_path text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_cliente_id uuid := public.current_cliente_id();
begin
  if v_cliente_id is null or not public.empleado_es_admin_de(v_cliente_id) then
    raise exception 'Solo un administrador puede cambiar el logo del negocio';
  end if;
  -- El archivo tiene que estar en la carpeta del propio negocio.
  if p_logo_path is not null and p_logo_path not like v_cliente_id::text || '/%' then
    raise exception 'El logo no pertenece a este negocio';
  end if;
  insert into public.empresa_configuraciones (cliente_id, datos, logo_path, updated_at, updated_by)
  values (v_cliente_id, '{}'::jsonb, p_logo_path, now(), auth.uid())
  on conflict (cliente_id) do update set
    logo_path = excluded.logo_path,
    updated_at = now(),
    updated_by = auth.uid();
end;
$function$;

revoke all on function public.actualizar_logo_negocio(text) from public, anon;
grant execute on function public.actualizar_logo_negocio(text) to authenticated;
