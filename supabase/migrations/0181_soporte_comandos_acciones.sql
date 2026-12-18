-- Soporte remoto: la caja ya sabe hacer las reparaciones de 2026-12-15
-- (ajustes, registros, deshacer, sincronizar, pantalla descargada), pero la
-- nube solo aceptaba las 7 órdenes de 0167 y rechazaba las demás.
-- Se agrega también «bascula»: ver puertos, controladores y reconectarla.
alter table public.soporte_comandos drop constraint if exists soporte_comandos_accion_check;
alter table public.soporte_comandos add constraint soporte_comandos_accion_check check (accion in (
  'diagnostico', 'logs', 'subir_respaldo_actual', 'subir_respaldo_blindado',
  'restaurar_respaldo_nube', 'restaurar_respaldo_blindado', 'recargar',
  'leer_ajuste', 'cambiar_ajuste', 'listar_tablas', 'leer_registros', 'cambiar_registro',
  'borrar_registro', 'deshacer_ultimo', 'sincronizar',
  'estado_pantalla', 'actualizar_pantalla', 'pantalla_de_fabrica', 'limpiar_cache',
  'bascula'
));
