/**
 * Pantalla descargada: arreglos de la caja sin compilar.
 *
 * La caja trae su pantalla de fábrica (dist/ dentro del instalador). Cuando
 * hay internet, revisa si Codec publicó una pantalla nueva; si la hay, baja
 * solo los archivos que cambiaron, comprueba la firma y el contenido de cada
 * uno, y la guarda en la carpeta de datos del programa. Desde el siguiente
 * arranque (o al momento, si la orden lo pide) la caja abre esa pantalla. Sin
 * internet sigue usando la última que bajó.
 *
 * Seguridad:
 *   · Solo se acepta un manifiesto firmado con la llave privada de Codec
 *     (Ed25519). La llave pública va aquí abajo; la privada nunca sale del PC
 *     desde el que se publica (scripts/publicar-pantalla.mjs).
 *   · Cada archivo se compara con su huella SHA-256 del manifiesto firmado.
 *   · Solo se usa si este Electron es igual o más nuevo que la versión mínima
 *     que pide la pantalla (para no llamar funciones que el programa no tiene).
 *
 * Si algo falla, vuelve sola a la de fábrica:
 *   · si la pantalla no carga, el proceso se cae o a los 25 s no dibujó nada;
 *   · si arranca dos veces seguidas sin confirmar que quedó bien;
 *   · si el manifiesto publicado dice «retirar».
 * Los datos del negocio no se tocan: localStorage e IndexedDB son los mismos
 * para cualquier archivo local (probado), así que cambiar de pantalla nunca
 * deja el PC vacío.
 */
import { app, net, session, BrowserWindow } from 'electron';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';

const LLAVE_PUBLICA = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAV8Z8je2bwxMbSMeHeVRajihf7kGn35INICe3La7yTtk=
-----END PUBLIC KEY-----`;

export const BASE_PANTALLA = 'https://ophsckohhjajcsqniqvw.supabase.co/storage/v1/object/public/pantalla-electron';
const CANAL = 'canal/estable.json';
const ESPERA_CONFIRMAR_MS = 25_000;
const MAX_ARRANQUES_SIN_CONFIRMAR = 2;

let obtenerEquipo = async () => '';
let log = (...a) => console.log('[pantalla]', ...a);
let revisando = null;

const dir = () => path.join(app.getPath('userData'), 'pantalla');
const archivoEstado = () => path.join(dir(), 'estado.json');
const carpetaVersion = (v) => path.join(dir(), 'versiones', v.replace(/[^\w.-]/g, '_'));
const carpetaObjetos = () => path.join(dir(), 'objetos');

function leerEstado() {
  try { return { malas: [], arranquesSinConfirmar: 0, ...JSON.parse(fs.readFileSync(archivoEstado(), 'utf8')) }; }
  catch { return { activa: null, malas: [], arranquesSinConfirmar: 0 }; }
}

function guardarEstado(e) {
  fs.mkdirSync(dir(), { recursive: true });
  const tmp = `${archivoEstado()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(e, null, 2));
  fs.renameSync(tmp, archivoEstado());
}

/** 2.0.15 >= 2.0.14 */
export function versionMayorOIgual(a, b) {
  const pa = String(a || '0').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  }
  return true;
}

/** Comprueba la firma y devuelve los datos del manifiesto, o lanza error. */
export function abrirManifiesto(texto, llave = LLAVE_PUBLICA) {
  const m = JSON.parse(texto);
  if (typeof m?.datos !== 'string' || typeof m?.firma !== 'string') throw new Error('Manifiesto sin firma');
  const ok = crypto.verify(null, Buffer.from(m.datos, 'utf8'), crypto.createPublicKey(llave), Buffer.from(m.firma, 'base64'));
  if (!ok) throw new Error('La firma del manifiesto no es válida');
  const datos = JSON.parse(m.datos);
  for (const a of datos.archivos || []) {
    if (typeof a.ruta !== 'string' || a.ruta.includes('..') || path.isAbsolute(a.ruta) || !/^[a-f0-9]{64}$/.test(a.sha256 || '')) {
      throw new Error(`Archivo no permitido en el manifiesto: ${a.ruta}`);
    }
  }
  return datos;
}

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

async function bajar(url) {
  // fetch de Node primero; si falla (proxy de la empresa, por ejemplo), la red de Chromium.
  const intentos = [typeof fetch === 'function' ? fetch : null, typeof net?.fetch === 'function' ? net.fetch.bind(net) : null].filter(Boolean);
  let ultimo;
  for (const pedir of intentos) {
    try {
      const r = await pedir(url);
      if (!r.ok) throw new Error(`${r.status} al bajar ${url.split('/').slice(-2).join('/')}`);
      return Buffer.from(await r.arrayBuffer());
    } catch (err) { ultimo = err; }
  }
  throw ultimo || new Error('Sin forma de descargar');
}

/** index.html de la pantalla descargada que toca usar, o null para la de fábrica. Se llama al crear la ventana. */
export function rutaPantallaAlArrancar() {
  try {
    const e = leerEstado();
    if (!e.activa) return null;
    const index = path.join(carpetaVersion(e.activa.version), 'index.html');
    const completa = fs.existsSync(path.join(carpetaVersion(e.activa.version), '.completa'));
    if (!completa || !fs.existsSync(index) || !versionMayorOIgual(app.getVersion(), e.activa.minApp)) {
      e.activa = null; guardarEstado(e); return null;
    }
    if (e.arranquesSinConfirmar >= MAX_ARRANQUES_SIN_CONFIRMAR) {
      log(`La pantalla ${e.activa.version} no confirmó ${e.arranquesSinConfirmar} veces: vuelve la de fábrica`);
      e.malas = [...new Set([...(e.malas || []), e.activa.version])];
      e.activa = null; e.arranquesSinConfirmar = 0; e.ultimoError = 'No arrancó bien dos veces seguidas';
      guardarEstado(e); return null;
    }
    e.arranquesSinConfirmar = (e.arranquesSinConfirmar || 0) + 1;
    guardarEstado(e);
    log(`Usando la pantalla descargada ${e.activa.version}`);
    return index;
  } catch (err) {
    log('No se pudo leer el estado de la pantalla', err?.message);
    return null;
  }
}

function marcarMala(motivo) {
  const e = leerEstado();
  if (!e.activa) return;
  log(`Pantalla ${e.activa.version} marcada como mala: ${motivo}`);
  e.malas = [...new Set([...(e.malas || []), e.activa.version])];
  e.activa = null; e.arranquesSinConfirmar = 0; e.ultimoError = motivo;
  guardarEstado(e);
}

/**
 * Vigila la ventana que abrió una pantalla descargada: si no carga, se cae o
 * no dibuja nada, vuelve a la de fábrica en el acto.
 */
export function vigilarVentana(win, indexFabrica, usandoDescargada) {
  if (!usandoDescargada || !win) return;
  let resuelto = false;
  const volver = (motivo) => {
    if (resuelto) return;
    resuelto = true;
    marcarMala(motivo);
    try { if (!win.isDestroyed()) win.loadFile(indexFabrica); } catch { /* ventana cerrada */ }
  };
  win.webContents.on('did-fail-load', (_e, codigo, descripcion, _url, esPrincipal) => {
    if (esPrincipal && codigo !== -3) volver(`No cargó (${descripcion || codigo})`);
  });
  win.webContents.on('render-process-gone', (_e, d) => volver(`Se cayó la pantalla (${d?.reason || 'desconocido'})`));
  win.webContents.once('did-finish-load', () => {
    setTimeout(async () => {
      if (resuelto || win.isDestroyed()) return;
      try {
        const dibujo = await win.webContents.executeJavaScript("(document.getElementById('root')?.childElementCount || 0) > 0", true);
        if (!dibujo) return volver('La pantalla quedó en blanco');
        resuelto = true;
        const e = leerEstado();
        e.arranquesSinConfirmar = 0; e.confirmadaEn = new Date().toISOString();
        guardarEstado(e);
      } catch (err) {
        volver(`No respondió: ${err?.message}`);
      }
    }, ESPERA_CONFIRMAR_MS);
  });
}

function limpiarViejas(e) {
  try {
    const guardar = new Set([e.activa?.version, e.anterior?.version].filter(Boolean).map((v) => path.basename(carpetaVersion(v))));
    const base = path.join(dir(), 'versiones');
    for (const c of fs.existsSync(base) ? fs.readdirSync(base) : []) {
      if (!guardar.has(c)) fs.rmSync(path.join(base, c), { recursive: true, force: true });
    }
    // Objetos que ya no usa ninguna de las versiones guardadas.
    const usados = new Set();
    for (const c of guardar) {
      try { for (const a of JSON.parse(fs.readFileSync(path.join(base, c, '.manifiesto.json'), 'utf8')).archivos || []) usados.add(a.sha256); } catch { /* sin manifiesto */ }
    }
    for (const o of fs.existsSync(carpetaObjetos()) ? fs.readdirSync(carpetaObjetos()) : []) {
      if (!usados.has(o)) fs.rmSync(path.join(carpetaObjetos(), o), { force: true });
    }
  } catch (err) {
    log('No se pudo limpiar pantallas viejas', err?.message);
  }
}

async function revisarInterno({ aplicar = false, ventana = null } = {}) {
  const e = leerEstado();
  e.ultimaRevision = new Date().toISOString();
  let datos;
  try {
    datos = abrirManifiesto((await bajar(`${BASE_PANTALLA}/${CANAL}?t=${Date.now()}`)).toString('utf8'));
  } catch (err) {
    e.ultimoError = `Revisión: ${err?.message}`; guardarEstado(e);
    return { ok: false, error: err?.message };
  }

  const equipo = await obtenerEquipo().catch(() => '');
  if (Array.isArray(datos.soloEquipos) && datos.soloEquipos.length && !datos.soloEquipos.includes(equipo)) {
    guardarEstado(e);
    return { ok: true, noAplica: true, version: datos.version, motivo: 'La publicación es solo para otros equipos' };
  }

  if (datos.retirar) {
    const teniaUna = !!e.activa;
    e.anterior = e.activa || e.anterior; e.activa = null; e.arranquesSinConfirmar = 0;
    guardarEstado(e);
    if (teniaUna && aplicar && ventana && !ventana.isDestroyed()) setTimeout(() => ventana.loadFile(globalThis.__indexFabricaCodec), 1500);
    return { ok: true, retirada: true, usando: 'fabrica', seRecarga: teniaUna && aplicar };
  }

  if (!versionMayorOIgual(app.getVersion(), datos.minApp)) {
    guardarEstado(e);
    return { ok: true, requiereVersion: datos.minApp, version: datos.version, motivo: `Esta caja tiene ${app.getVersion()}; la pantalla pide ${datos.minApp} o más` };
  }
  if ((e.malas || []).includes(datos.version)) {
    guardarEstado(e);
    return { ok: true, version: datos.version, marcadaMala: true, motivo: 'Esa pantalla ya falló en esta caja' };
  }
  if (e.activa?.version === datos.version) {
    guardarEstado(e);
    return { ok: true, alDia: true, version: datos.version };
  }

  // Bajar solo lo que no está ya guardado.
  const destino = carpetaVersion(datos.version);
  fs.rmSync(destino, { recursive: true, force: true });
  fs.mkdirSync(carpetaObjetos(), { recursive: true });
  let bajados = 0; let reusados = 0; let bytes = 0;
  for (const a of datos.archivos) {
    const objeto = path.join(carpetaObjetos(), a.sha256);
    let contenido = null;
    if (fs.existsSync(objeto)) {
      const c = fs.readFileSync(objeto);
      if (sha256(c) === a.sha256) { contenido = c; reusados++; }
    }
    if (!contenido) {
      const c = await bajar(`${BASE_PANTALLA}/objetos/${a.sha256}`);
      if (sha256(c) !== a.sha256) throw new Error(`El archivo ${a.ruta} llegó dañado`);
      fs.writeFileSync(objeto, c);
      contenido = c; bajados++; bytes += c.length;
    }
    const ruta = path.join(destino, a.ruta);
    fs.mkdirSync(path.dirname(ruta), { recursive: true });
    fs.writeFileSync(ruta, contenido);
  }
  if (!fs.existsSync(path.join(destino, 'index.html'))) throw new Error('La pantalla publicada no trae index.html');
  fs.writeFileSync(path.join(destino, '.manifiesto.json'), JSON.stringify(datos));
  fs.writeFileSync(path.join(destino, '.completa'), new Date().toISOString());

  e.anterior = e.activa || e.anterior;
  e.activa = { version: datos.version, minApp: datos.minApp, nota: datos.nota || '', bajadaEn: new Date().toISOString() };
  e.arranquesSinConfirmar = 0; e.ultimoError = null;
  guardarEstado(e);
  limpiarViejas(e);
  log(`Pantalla ${datos.version} lista (${bajados} archivos bajados, ${reusados} reusados)`);

  if (aplicar && ventana && !ventana.isDestroyed()) {
    setTimeout(() => {
      try {
        e.arranquesSinConfirmar = 1; guardarEstado(e);
        ventana.loadFile(path.join(destino, 'index.html'));
        vigilarVentana(ventana, globalThis.__indexFabricaCodec, true);
      } catch (err) { log('No se pudo abrir la pantalla nueva', err?.message); }
    }, 1500);
  }
  return { ok: true, nueva: datos.version, nota: datos.nota || '', bajados, reusados, kb: Math.round(bytes / 1024), seRecarga: !!(aplicar && ventana), seUsaAlReiniciar: !aplicar };
}

/** Revisa si hay pantalla nueva (una sola revisión a la vez). */
export function revisarPantalla(opciones) {
  if (!revisando) revisando = revisarInterno(opciones).catch((err) => {
    const e = leerEstado(); e.ultimoError = err?.message; guardarEstado(e);
    return { ok: false, error: err?.message };
  }).finally(() => { revisando = null; });
  return revisando;
}

export function estadoPantalla(usandoAhora) {
  const e = leerEstado();
  return {
    appVersion: app.getVersion(),
    usando: usandoAhora ? 'descargada' : 'fabrica',
    activa: e.activa, anterior: e.anterior || null, malas: e.malas || [],
    ultimaRevision: e.ultimaRevision || null, confirmadaEn: e.confirmadaEn || null, ultimoError: e.ultimoError || null,
  };
}

/** Vuelve a la pantalla de fábrica y no vuelve a usar la que tenía. */
export function volverDeFabrica(ventana) {
  const e = leerEstado();
  const tenia = e.activa?.version || null;
  if (tenia) e.malas = [...new Set([...(e.malas || []), tenia])];
  e.anterior = e.activa || e.anterior; e.activa = null; e.arranquesSinConfirmar = 0; e.ultimoError = tenia ? `Vuelta a fábrica a pedido (${tenia})` : e.ultimoError;
  guardarEstado(e);
  if (ventana && !ventana.isDestroyed()) setTimeout(() => ventana.loadFile(globalThis.__indexFabricaCodec), 1500);
  return { ok: true, quitada: tenia, usando: 'fabrica', seRecarga: !!ventana };
}

export async function limpiarCacheNavegador() {
  await session.defaultSession.clearCache();
  return { ok: true };
}

/**
 * Arranca las revisiones: al minuto de abrir y cada 30 minutos. Lo que baje
 * se usa en el siguiente arranque, para no cambiar la pantalla en plena venta;
 * desde el panel se puede pedir que se aplique al momento.
 */
export function iniciarPantallaRemota({ indexFabrica, equipo, logger }) {
  globalThis.__indexFabricaCodec = indexFabrica;
  if (equipo) obtenerEquipo = equipo;
  if (logger) log = logger;
  setTimeout(() => { void revisarPantalla({ aplicar: false }); }, 60_000);
  setInterval(() => { void revisarPantalla({ aplicar: false }); }, 30 * 60_000);
}

export function ventanaDe(evento) {
  try { return BrowserWindow.fromWebContents(evento.sender); } catch { return null; }
}
