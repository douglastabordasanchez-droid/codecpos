-- Arreglos de la caja Electron sin compilar (electron/pantallaRemota.js).
--
-- Bucket público de solo lectura con la pantalla publicada:
--   canal/estable.json      manifiesto firmado (Ed25519) de la pantalla vigente
--   versiones/<v>.json      historial, para volver a una anterior
--   objetos/<sha256>        cada archivo guardado por su huella
-- Las cajas solo leen; publicar se hace con la llave de servicio desde el PC
-- de Codec (scripts/publicar-pantalla.mjs). La firma, no el bucket, es lo que
-- garantiza que una caja nunca use una pantalla que no publicó Codec.
insert into storage.buckets (id, name, public, file_size_limit)
values ('pantalla-electron', 'pantalla-electron', true, 20971520)
on conflict (id) do update set public = true;
