/**
 * Conexión remota de soporte (migración 0167).
 *
 * El equipo de Codec deja una orden en soporte_comandos desde el panel y esta
 * caja la toma, la ejecuta y escribe el resultado. Sirve para revisar y
 * reparar un PC ya instalado sin compilar de nuevo ni entrar por TeamViewer.
 *
 * Solo se ejecutan las acciones de esta lista; nunca código que llegue de la
 * nube. Antes de restaurar se guarda un respaldo del estado actual, y no se
 * restaura un archivo más viejo que lo que hay en el PC salvo que la orden
 * diga forzar.
 */
import { getSupabaseClient } from './supabase/config';
import { getLinkedClienteId } from './supabase/tenantLink';
import { comprimirJson, descomprimirBlob } from './supabase/backupCloudService';
import { backupService } from './backupService';
import { dbManager, openDB } from './indexedDB';
import { logger } from './logger';

const BUCKET = 'respaldos-nube';
const INTERVALO_MS = 60_000;

type Comando = {
  id: string;
  cliente_id: string;
  machine_id: string | null;
  accion: string;
  parametros: Record<string, any>;
  estado: string;
};

let machineId: string | null = null;
let ocupado = false;
let canalActivo: { clienteId: string; quitar: () => void } | null = null;

async function miMachineId(): Promise<string> {
  if (machineId) return machineId;
  try { machineId = String(await (window as any).electron?.getMachineId?.() || ''); } catch { machineId = ''; }
  return machineId || '';
}

function tamanoLocalStorage(): { claves: number; bytes: number; grandes: Array<{ clave: string; bytes: number }>; archivados: Record<string, number> } {
  const grandes: Array<{ clave: string; bytes: number }> = [];
  const archivados: Record<string, number> = {};
  let bytes = 0;
  for (let i = 0; i < localStorage.length; i++) {
    const clave = localStorage.key(i) || '';
    const largo = (localStorage.getItem(clave) || '').length;
    bytes += largo + clave.length;
    grandes.push({ clave, bytes: largo });
    // Datos de otra empresa guardados aparte al cambiar de negocio (tenantSwap).
    const m = clave.match(/^codec_pos_tenant__([^_]+(?:-[^_]+)*)__/);
    if (m) archivados[m[1]] = (archivados[m[1]] || 0) + 1;
  }
  grandes.sort((a, b) => b.bytes - a.bytes);
  return { claves: localStorage.length, bytes, grandes: grandes.slice(0, 40), archivados };
}

async function diagnostico() {
  const electron = (window as any).electron;
  const [productos, ventas, usuarios] = await Promise.all([
    dbManager.getAllProductos().catch(() => []),
    dbManager.getAllVentas().catch(() => []),
    dbManager.getAllUsuarios().catch(() => []),
  ]);
  const ultimaVenta = (ventas as any[]).reduce((max, v) => (String(v.fecha || '') > String(max?.fecha || '') ? v : max), null as any);
  let basesIndexedDB: any[] = [];
  try { basesIndexedDB = (await (indexedDB as any).databases?.()) || []; } catch { /* no disponible */ }
  let respaldosBlindados: any[] = [];
  try { respaldosBlindados = await backupService.listSafeBackups(); } catch { /* sin acceso */ }
  let carpetaRespaldos = '';
  try { carpetaRespaldos = await electron?.backup?.getDir?.(); } catch { /* sin acceso */ }
  let version = '';
  try { version = await electron?.getAppVersion?.(); } catch { /* sin acceso */ }
  let sesion: any = null;
  try { sesion = JSON.parse(localStorage.getItem('codecpos_sesion_activa') || 'null'); } catch { /* sin sesión */ }
  return {
    version,
    machineId: await miMachineId(),
    clienteVinculado: getLinkedClienteId(),
    sesion: sesion ? { usuarioId: sesion.usuarioId, nombre: sesion.nombreUsuario, rol: sesion.rol, inicio: sesion.horaInicio } : null,
    conteos: {
      productos: productos.length,
      productosActivos: (productos as any[]).filter((p) => p.activo !== false).length,
      ventas: ventas.length,
      usuarios: (usuarios as any[]).map((u) => `${u.username}/${u.rol}${u.activo === false ? '/inactivo' : ''}`),
      gastos: (() => { try { return JSON.parse(localStorage.getItem('pos-gastos') || '[]').length; } catch { return -1; } })(),
    },
    ultimaVenta: ultimaVenta ? { id: ultimaVenta.id, fecha: ultimaVenta.fecha, total: ultimaVenta.total, cajero: ultimaVenta.cajero } : null,
    localStorage: tamanoLocalStorage(),
    basesIndexedDB,
    carpetaRespaldos,
    respaldosBlindados,
    hora: new Date().toISOString(),
  };
}

/** Sube un respaldo a la nube SIN borrar los que ya hay (la subida normal sí los reemplaza). */
async function subirRespaldo(contenido: string, etiqueta: string) {
  const client = getSupabaseClient();
  const clienteId = getLinkedClienteId();
  if (!client || !clienteId) throw new Error('Caja sin vínculo con la nube');
  const { blob, extension } = await comprimirJson(contenido);
  const nombreArchivo = `backup-soporte-${etiqueta}-${new Date().toISOString().replace(/[:.]/g, '-')}.${extension}`;
  const storagePath = `${clienteId}/${nombreArchivo}`;
  const { error } = await client.storage.from(BUCKET).upload(storagePath, blob, {
    contentType: extension === 'json.gz' ? 'application/gzip' : 'application/json',
  });
  if (error) throw error;
  const { error: errorFila } = await client.from('respaldos_nube').insert({
    cliente_id: clienteId, storage_path: storagePath, nombre_archivo: nombreArchivo, tamano_bytes: blob.size,
  });
  if (errorFila) throw errorFila;
  return { storage_path: storagePath, bytes: blob.size };
}

function resumenRespaldo(backup: any) {
  const ventas: any[] = backup?.datos?.ventas || [];
  const ultima = ventas.reduce((max, v) => (String(v.fecha || '') > max ? String(v.fecha || '') : max), '');
  return { ventas: ventas.length, productos: (backup?.datos?.productos || []).length, usuarios: (backup?.datos?.usuarios || []).length, ultimaVenta: ultima };
}

async function antesDeRestaurar(backup: any, forzar: boolean) {
  const ventasPC = await dbManager.getAllVentas().catch(() => [] as any[]);
  const ultimaPC = (ventasPC as any[]).reduce((max, v) => (String(v.fecha || '') > max ? String(v.fecha || '') : max), '');
  const archivo = resumenRespaldo(backup);
  if (!forzar && ultimaPC && archivo.ultimaVenta && ultimaPC > archivo.ultimaVenta) {
    throw new Error(`El PC tiene ventas más nuevas (${ultimaPC}) que el respaldo (${archivo.ultimaVenta}). Usa forzar si de verdad quieres reemplazar.`);
  }
  // Copia de lo que hay ahora, por si hay que volver atrás.
  const copia = await backupService.createBackup();
  return { pcAntes: { ventas: ventasPC.length, ultimaVenta: ultimaPC, copiaGuardada: !!copia }, archivo };
}

// ── Herramientas para reparar datos sin compilar ─────────────────────────
// Leen y corrigen ajustes (localStorage) y registros (IndexedDB) puntuales.
// Siempre devuelven cómo estaba antes, y guardan una copia para deshacer.

const LIMITE_TEXTO = 200_000;
const recortar = (t: string) => (t.length > LIMITE_TEXTO ? `${t.slice(0, LIMITE_TEXTO)}… (${t.length} caracteres)` : t);
const CLAVE_COPIA = 'codec_soporte_copias';

/** Guarda lo que había antes de un cambio remoto (las últimas 30) para poder deshacerlo. */
function guardarCopia(tipo: 'ajuste' | 'registro', destino: string, antes: unknown) {
  try {
    const lista = JSON.parse(localStorage.getItem(CLAVE_COPIA) || '[]');
    lista.unshift({ tipo, destino, antes, fecha: new Date().toISOString() });
    localStorage.setItem(CLAVE_COPIA, JSON.stringify(lista.slice(0, 30)));
  } catch { /* sin espacio: el resultado de la orden igual trae el valor anterior */ }
}

async function nombresDeTablas(): Promise<string[]> {
  const db = await dbManager.ensureDB();
  return Array.from(db.objectStoreNames);
}

async function exigirTabla(tabla: unknown): Promise<string> {
  const t = String(tabla || '');
  const tablas = await nombresDeTablas();
  if (!tablas.includes(t)) throw new Error(`No existe la tabla «${t}». Tablas: ${tablas.join(', ')}`);
  return t;
}

/** Valor de un registro sin las fotos en base64, que harían el resultado enorme. */
function sinFotos(r: any) {
  if (!r || typeof r !== 'object') return r;
  const copia: any = Array.isArray(r) ? [...r] : { ...r };
  for (const k of Object.keys(copia)) {
    if (typeof copia[k] === 'string' && copia[k].startsWith('data:') && copia[k].length > 500) copia[k] = `[imagen de ${copia[k].length} caracteres]`;
  }
  return copia;
}

async function ejecutar(cmd: Comando): Promise<any> {
  const electron = (window as any).electron;
  const p = cmd.parametros || {};
  switch (cmd.accion) {
    case 'diagnostico':
      return diagnostico();
    case 'logs': {
      const r = await electron?.logs?.readRecent?.(Math.min(Number(p.lineas) || 300, 2000));
      return { lineas: r?.lines || [], error: r?.error };
    }
    case 'subir_respaldo_actual': {
      const backup = await backupService.createBackup();
      if (!backup) throw new Error('No se pudo generar el respaldo');
      return { ...(await subirRespaldo(JSON.stringify(backup), 'actual')), resumen: resumenRespaldo(backup) };
    }
    case 'subir_respaldo_blindado': {
      if (!p.archivo) throw new Error('Falta parametros.archivo (nombre del respaldo blindado)');
      const r = await electron?.backup?.read?.(String(p.archivo));
      if (!r?.success || !r.data) throw new Error(r?.error || 'No se pudo leer ese respaldo');
      return { ...(await subirRespaldo(r.data, String(p.archivo).replace(/[^\w.-]/g, '_'))), resumen: resumenRespaldo(JSON.parse(r.data)) };
    }
    case 'restaurar_respaldo_nube': {
      const client = getSupabaseClient();
      if (!client || !p.storage_path) throw new Error('Falta parametros.storage_path');
      const { data, error } = await client.storage.from(BUCKET).download(String(p.storage_path));
      if (error || !data) throw error || new Error('No se pudo descargar el respaldo');
      const texto = await descomprimirBlob(data, String(p.storage_path));
      const backup = JSON.parse(texto);
      const previo = await antesDeRestaurar(backup, p.forzar === true);
      const r = await backupService.restaurarDesdeArchivo(new File([texto], 'soporte-remoto.json', { type: 'application/json' }));
      if (!r.exito) throw new Error(r.error || 'La restauración falló');
      setTimeout(() => window.location.reload(), 4000);
      return { ...previo, restaurado: true, seRecarga: true };
    }
    case 'restaurar_respaldo_blindado': {
      if (!p.archivo) throw new Error('Falta parametros.archivo');
      const r = await electron?.backup?.read?.(String(p.archivo));
      if (!r?.success || !r.data) throw new Error(r?.error || 'No se pudo leer ese respaldo');
      const previo = await antesDeRestaurar(JSON.parse(r.data), p.forzar === true);
      const ok = await backupService.restoreFromSafeBackup(String(p.archivo));
      if (!ok) throw new Error('La restauración falló');
      setTimeout(() => window.location.reload(), 4000);
      return { ...previo, restaurado: true, seRecarga: true };
    }
    case 'recargar':
      setTimeout(() => window.location.reload(), 3000);
      return { seRecarga: true };

    // ── Ajustes (localStorage) ──
    case 'leer_ajuste': {
      if (!p.clave) {
        const claves = Object.keys(localStorage).sort();
        return { claves: claves.filter((c) => !p.buscar || c.toLowerCase().includes(String(p.buscar).toLowerCase())) };
      }
      const valor = localStorage.getItem(String(p.clave));
      return { clave: p.clave, existe: valor !== null, valor: valor === null ? null : recortar(valor) };
    }
    case 'cambiar_ajuste': {
      if (!p.clave) throw new Error('Falta parametros.clave');
      const clave = String(p.clave);
      const antes = localStorage.getItem(clave);
      guardarCopia('ajuste', clave, antes);
      if (p.borrar === true) localStorage.removeItem(clave);
      else {
        if (p.valor === undefined) throw new Error('Falta parametros.valor (o borrar: true)');
        localStorage.setItem(clave, typeof p.valor === 'string' ? p.valor : JSON.stringify(p.valor));
      }
      if (p.recargar) setTimeout(() => window.location.reload(), 3000);
      return { clave, antes: antes === null ? null : recortar(antes), borrado: p.borrar === true, seRecarga: !!p.recargar };
    }

    // ── Registros (IndexedDB) ──
    case 'listar_tablas': {
      const g = await openDB();
      const tablas = await nombresDeTablas();
      const conteos: Record<string, number> = {};
      for (const t of tablas) { try { conteos[t] = (await g.getAll(t)).length; } catch { conteos[t] = -1; } }
      return { tablas: conteos };
    }
    case 'leer_registros': {
      const tabla = await exigirTabla(p.tabla);
      const g = await openDB();
      let filas = await g.getAll(tabla);
      if (p.id) filas = filas.filter((f: any) => String(f?.id ?? f?.key ?? '') === String(p.id));
      if (p.campo) filas = filas.filter((f: any) => String(f?.[p.campo] ?? '') === String(p.valor ?? ''));
      if (p.buscar) { const q = String(p.buscar).toLowerCase(); filas = filas.filter((f: any) => JSON.stringify(f).toLowerCase().includes(q)); }
      const total = filas.length;
      if (p.ordenar) filas = [...filas].sort((a: any, b: any) => String(b?.[p.ordenar] ?? '').localeCompare(String(a?.[p.ordenar] ?? '')));
      const limite = Math.min(Number(p.limite) || 50, 500);
      return { tabla, total, mostrando: Math.min(total, limite), filas: filas.slice(0, limite).map(sinFotos) };
    }
    case 'cambiar_registro': {
      const tabla = await exigirTabla(p.tabla);
      if (!p.id || !p.cambios || typeof p.cambios !== 'object') throw new Error('Faltan parametros.id y parametros.cambios');
      const g = await openDB();
      const antes = await g.get(tabla, String(p.id));
      if (!antes && !p.crear) throw new Error(`No hay registro ${p.id} en ${tabla} (usa crear: true para crearlo)`);
      guardarCopia('registro', `${tabla}/${p.id}`, antes);
      const despues = { ...(antes || { id: p.id }), ...p.cambios };
      await g.put(tabla, despues);
      if (p.recargar) setTimeout(() => window.location.reload(), 3000);
      return { tabla, id: p.id, antes: sinFotos(antes), despues: sinFotos(despues), seRecarga: !!p.recargar };
    }
    case 'borrar_registro': {
      const tabla = await exigirTabla(p.tabla);
      if (!p.id) throw new Error('Falta parametros.id');
      const g = await openDB();
      const antes = await g.get(tabla, String(p.id));
      if (!antes) throw new Error(`No hay registro ${p.id} en ${tabla}`);
      guardarCopia('registro', `${tabla}/${p.id}`, antes);
      await g.delete(tabla, String(p.id));
      return { tabla, id: p.id, borrado: sinFotos(antes) };
    }
    case 'deshacer_ultimo': {
      const lista = JSON.parse(localStorage.getItem(CLAVE_COPIA) || '[]');
      const ultimo = lista.shift();
      if (!ultimo) throw new Error('No hay cambios remotos para deshacer');
      if (ultimo.tipo === 'ajuste') {
        if (ultimo.antes === null) localStorage.removeItem(ultimo.destino); else localStorage.setItem(ultimo.destino, ultimo.antes);
      } else {
        const [tabla, ...resto] = String(ultimo.destino).split('/');
        const id = resto.join('/');
        const g = await openDB();
        if (ultimo.antes) await g.put(tabla, ultimo.antes); else await g.delete(tabla, id);
      }
      localStorage.setItem(CLAVE_COPIA, JSON.stringify(lista));
      return { deshecho: { tipo: ultimo.tipo, destino: ultimo.destino, fecha: ultimo.fecha } };
    }

    // ── Sincronización ──
    case 'sincronizar': {
      const { syncService } = await import('./syncService');
      await syncService.forceSyncNow();
      return { ok: true, estado: await syncService.getSyncStats().catch(() => null) };
    }

    // ── Báscula ──
    case 'bascula': {
      const scale = electron?.scale;
      if (!scale?.estado) throw new Error('Esta caja no tiene la versión con soporte remoto de la báscula (2.0.19 o superior)');
      const config = localStorage.getItem('codecpos_bascula_web');
      const busqueda = p.buscar || p.olvidar ? await scale.buscarDeNuevo(p.olvidar === true) : null;
      if (busqueda?.encontrada) {
        // Igual que cuando la pantalla la encuentra sola: se guarda y se conecta.
        const r = busqueda.encontrada;
        const { guardarConfigBascula, reconectarBascula } = await import('../../pwa/lib/basculaWeb');
        guardarConfigBascula({ baudRate: r.baudRate, dataBits: r.dataBits, parity: r.parity, stopBits: r.stopBits, comando: r.comando, puerto: {}, nombre: `Báscula en ${r.portName}` });
        busqueda.conectada = await reconectarBascula().catch(() => false);
      }
      return {
        ...(await scale.estado()),
        sinControlador: await scale.diagnostico?.().catch((e: Error) => [{ error: e.message }]),
        config: config ? JSON.parse(config) : null,
        busqueda,
      };
    }

    // ── Pantalla descargada (actualizaciones sin compilar) ──
    case 'estado_pantalla':
    case 'actualizar_pantalla':
    case 'pantalla_de_fabrica':
    case 'limpiar_cache': {
      const pantalla = electron?.pantalla;
      if (!pantalla) throw new Error('Esta caja no tiene la versión con actualizaciones sin compilar');
      if (cmd.accion === 'estado_pantalla') return pantalla.estado();
      if (cmd.accion === 'actualizar_pantalla') return pantalla.revisar({ aplicar: p.aplicar !== false });
      if (cmd.accion === 'pantalla_de_fabrica') return pantalla.deFabrica();
      return pantalla.limpiarCache();
    }
    default:
      throw new Error(`Acción desconocida: ${cmd.accion}`);
  }
}

async function revisarPendientes(): Promise<void> {
  if (ocupado) return;
  const client = getSupabaseClient();
  const clienteId = getLinkedClienteId();
  if (!client || !clienteId) return;
  ocupado = true;
  try {
    const yo = await miMachineId();
    const { data } = await client.from('soporte_comandos')
      .select('id, cliente_id, machine_id, accion, parametros, estado')
      .eq('cliente_id', clienteId).eq('estado', 'pendiente')
      .order('created_at', { ascending: true }).limit(5);
    for (const cmd of (data || []) as Comando[]) {
      if (cmd.machine_id && cmd.machine_id !== yo) continue;
      // Tomarla solo si sigue pendiente: si hay dos cajas, una sola la ejecuta.
      const { data: tomada } = await client.from('soporte_comandos')
        .update({ estado: 'tomado', tomado_en: new Date().toISOString(), tomado_por_machine: yo })
        .eq('id', cmd.id).eq('estado', 'pendiente').select('id');
      if (!tomada?.length) continue;
      logger.info('🛠️ Orden de soporte remoto', { accion: cmd.accion, id: cmd.id });
      let estado = 'hecho';
      let resultado: any;
      try { resultado = await ejecutar(cmd); } catch (e) { estado = 'error'; resultado = { error: e instanceof Error ? e.message : String(e) }; }
      await client.from('soporte_comandos')
        .update({ estado, resultado, terminado_en: new Date().toISOString() })
        .eq('id', cmd.id);
    }
  } catch (e) {
    logger.warn('Soporte remoto: no se pudo revisar órdenes', { error: e instanceof Error ? e.message : String(e) });
  } finally {
    ocupado = false;
  }
}

function escucharRealtime(): void {
  const client = getSupabaseClient();
  const clienteId = getLinkedClienteId();
  if (!client || !clienteId || canalActivo?.clienteId === clienteId) return;
  canalActivo?.quitar();
  const canal = client.channel(`soporte-remoto-${clienteId}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'soporte_comandos', filter: `cliente_id=eq.${clienteId}` }, () => { void revisarPendientes(); })
    .subscribe();
  canalActivo = { clienteId, quitar: () => { client.removeChannel(canal); } };
}

/** Arranca una sola vez en Electron: revisa al abrir, cada minuto y cuando llega una orden. */
export function iniciarSoporteRemoto(): void {
  if (typeof window === 'undefined' || !(window as any).electron) return;
  if ((window as any).__soporteRemotoIniciado) return;
  (window as any).__soporteRemotoIniciado = true;
  const tick = () => { escucharRealtime(); void revisarPendientes(); };
  setTimeout(tick, 15_000);
  setInterval(tick, INTERVALO_MS);
}
