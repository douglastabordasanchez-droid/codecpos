#!/usr/bin/env node
/**
 * Publica la pantalla de la caja para que los Electron instalados la bajen
 * sin compilar (ver electron/pantallaRemota.js).
 *
 *   node scripts/publicar-pantalla.mjs                       compila y publica para todas las cajas
 *   node scripts/publicar-pantalla.mjs --nota "arreglo X"    con una nota que se ve en el diagnóstico
 *   node scripts/publicar-pantalla.mjs --solo-equipo ID      solo para una caja (probar primero); se repite para varias
 *   node scripts/publicar-pantalla.mjs --sin-compilar        usa el dist/ que ya está
 *   node scripts/publicar-pantalla.mjs --volver VERSION      vuelve a publicar una versión anterior
 *   node scripts/publicar-pantalla.mjs --retirar             todas las cajas vuelven a su pantalla de fábrica
 *   node scripts/publicar-pantalla.mjs --ver                 muestra lo que está publicado
 *
 * Firma con la llave privada de %USERPROFILE%\.codec\pantalla-firma-privada.pem
 * (o la ruta de CODEC_PANTALLA_LLAVE). Esa llave nunca va al repositorio.
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BUCKET = 'pantalla-electron';
const args = process.argv.slice(2);
const opcion = (nombre) => { const i = args.indexOf(nombre); return i >= 0 ? args[i + 1] : undefined; };
const todas = (nombre) => args.flatMap((a, i) => (a === nombre && args[i + 1] ? [args[i + 1]] : []));
const tiene = (nombre) => args.includes(nombre);

function env() {
  const texto = fs.readFileSync(path.join(RAIZ, '.env'), 'utf8');
  return Object.fromEntries(texto.split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => {
    const i = l.indexOf('=');
    return [l.slice(0, i), l.slice(i + 1).trim().replace(/^["']|["']$/g, '')];
  }));
}

function llavePrivada() {
  const ruta = process.env.CODEC_PANTALLA_LLAVE || path.join(os.homedir(), '.codec', 'pantalla-firma-privada.pem');
  if (!fs.existsSync(ruta)) {
    console.error(`No encuentro la llave de firma en ${ruta}. Sin ella no se puede publicar.`);
    process.exit(1);
  }
  return crypto.createPrivateKey(fs.readFileSync(ruta));
}

function firmar(datos) {
  const texto = JSON.stringify(datos);
  return { datos: texto, firma: crypto.sign(null, Buffer.from(texto, 'utf8'), llavePrivada()).toString('base64') };
}

function archivosDe(carpeta, base = carpeta) {
  return fs.readdirSync(carpeta, { withFileTypes: true }).flatMap((e) => {
    const ruta = path.join(carpeta, e.name);
    if (e.isDirectory()) return archivosDe(ruta, base);
    return [{ ruta: path.relative(base, ruta).split(path.sep).join('/'), absoluta: ruta }];
  });
}

const e = env();
const url = e.VITE_SUPABASE_URL;
const llaveServicio = e.SUPABASE_SERVICE_ROLE_KEY || e.SUPABASE_SECRET_KEY;
if (!url || !llaveServicio) { console.error('Faltan VITE_SUPABASE_URL o la llave de servicio en .env'); process.exit(1); }
const supabase = createClient(url, llaveServicio, { auth: { persistSession: false } });

async function subir(ruta, contenido, tipo, cache = '31536000') {
  const { error } = await supabase.storage.from(BUCKET).upload(ruta, contenido, { contentType: tipo, cacheControl: cache, upsert: true });
  if (error) throw new Error(`${ruta}: ${error.message}`);
}

async function publicarManifiesto(manifiesto, version) {
  const cuerpo = JSON.stringify(manifiesto);
  await subir(`versiones/${version}.json`, cuerpo, 'application/json');
  // El canal casi sin caché, para que las cajas vean el cambio en segundos.
  await subir('canal/estable.json', cuerpo, 'application/json', '5');
}

async function ver() {
  const r = await fetch(`${url}/storage/v1/object/public/${BUCKET}/canal/estable.json?t=${Date.now()}`);
  if (!r.ok) { console.log('Todavía no hay nada publicado.'); return; }
  const m = await r.json();
  const d = JSON.parse(m.datos);
  console.log({ version: d.version, creada: d.creada, minApp: d.minApp, nota: d.nota, retirar: !!d.retirar, soloEquipos: d.soloEquipos, archivos: d.archivos?.length });
}

async function main() {
  if (tiene('--ver')) return ver();

  const pkg = JSON.parse(fs.readFileSync(path.join(RAIZ, 'package.json'), 'utf8'));
  const sello = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 13);

  if (tiene('--retirar')) {
    const version = `retirada-${sello}`;
    await publicarManifiesto(firmar({ version, creada: new Date().toISOString(), minApp: '0.0.0', retirar: true, archivos: [] }), version);
    console.log('Publicado: todas las cajas vuelven a su pantalla de fábrica en la próxima revisión.');
    return;
  }

  if (opcion('--volver')) {
    const v = opcion('--volver');
    const { data, error } = await supabase.storage.from(BUCKET).download(`versiones/${v}.json`);
    if (error || !data) throw new Error(`No existe la versión ${v}`);
    await subir('canal/estable.json', Buffer.from(await data.arrayBuffer()), 'application/json', '5');
    console.log(`Vuelve a estar publicada la ${v}.`);
    return;
  }

  if (!tiene('--sin-compilar')) {
    console.log('Compilando la pantalla (vite build)…');
    execSync('npx vite build', { cwd: RAIZ, stdio: 'inherit' });
  }
  const dist = path.join(RAIZ, 'dist');
  if (!fs.existsSync(path.join(dist, 'index.html'))) throw new Error('No hay dist/index.html');

  let commit = '';
  try { commit = execSync('git rev-parse --short HEAD', { cwd: RAIZ }).toString().trim(); } catch { /* sin git */ }
  const version = `${pkg.version}-${sello}${commit ? `-${commit}` : ''}`;

  const archivos = archivosDe(dist).map((a) => {
    const contenido = fs.readFileSync(a.absoluta);
    return { ruta: a.ruta, sha256: crypto.createHash('sha256').update(contenido).digest('hex'), bytes: contenido.length, contenido };
  });

  // Solo se suben los archivos que no estén ya (van por su huella).
  const existentes = new Set();
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await supabase.storage.from(BUCKET).list('objetos', { limit: 1000, offset: desde });
    if (error) throw error;
    (data || []).forEach((o) => existentes.add(o.name));
    if (!data || data.length < 1000) break;
  }
  const nuevos = archivos.filter((a) => !existentes.has(a.sha256));
  let n = 0;
  for (const a of nuevos) {
    await subir(`objetos/${a.sha256}`, a.contenido, 'application/octet-stream');
    n++;
    if (n % 20 === 0) console.log(`  subidos ${n} de ${nuevos.length}`);
  }

  const datos = {
    version,
    creada: new Date().toISOString(),
    minApp: opcion('--min-app') || pkg.version,
    nota: opcion('--nota') || '',
    commit,
    ...(todas('--solo-equipo').length ? { soloEquipos: todas('--solo-equipo') } : {}),
    archivos: archivos.map(({ ruta, sha256, bytes }) => ({ ruta, sha256, bytes })),
  };
  await publicarManifiesto(firmar(datos), version);
  const total = archivos.reduce((s, a) => s + a.bytes, 0);
  console.log(`Publicada la pantalla ${version}`);
  console.log(`  ${archivos.length} archivos (${Math.round(total / 1024)} KB), ${nuevos.length} nuevos subidos`);
  console.log(`  pide Electron ${datos.minApp} o más${datos.soloEquipos ? `; solo para ${datos.soloEquipos.join(', ')}` : '; para todas las cajas'}`);
  console.log('Las cajas la bajan en menos de 30 minutos y la usan al reiniciar; desde el panel se puede aplicar al momento.');
}

main().catch((err) => { console.error('No se pudo publicar:', err?.message || err); process.exit(1); });
