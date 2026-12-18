/**
 * Historial de entradas de inventario: qué producto entró, cuánto, cuándo y
 * quién lo ingresó. Sirve igual en la caja (Electron), la web y el celular.
 *
 * Se guarda primero en el equipo y se sube a la nube (entradas_inventario,
 * migración 0180) con el mismo id: sin internet no se pierde y al reintentar no
 * se repite. No mueve el stock: solo deja la constancia.
 */
import { getSupabaseClient } from './supabase/config';
import { getLinkedClienteId } from './supabase/tenantLink';

export type OrigenEntrada = 'entrada' | 'producto_nuevo' | 'edicion' | 'importacion' | 'compra';

export const NOMBRE_ORIGEN: Record<OrigenEntrada, string> = {
  entrada: 'Entrada de mercancía',
  producto_nuevo: 'Producto nuevo',
  edicion: 'Aumento al editar',
  importacion: 'Importación de Excel',
  compra: 'Factura de compra',
};

export interface EntradaInventario {
  id: string;
  clienteId: string | null;
  tiendaId: string;
  ingresadoEn: string;
  origen: OrigenEntrada;
  productoRef?: string;
  codigo?: string;
  producto: string;
  cantidad: number;
  unidad?: string;
  costo?: number;
  proveedor?: string;
  factura?: string;
  usuario?: string;
  /** Ya está en la nube (solo en la copia del equipo). */
  subida?: boolean;
}

export type ItemEntrada = Pick<EntradaInventario, 'productoRef' | 'codigo' | 'producto' | 'cantidad' | 'unidad' | 'costo'>;

export interface DatosEntrada {
  origen: OrigenEntrada;
  tiendaId?: string | null;
  proveedor?: string;
  factura?: string;
  usuario?: string;
  clienteId?: string | null;
}

const CLAVE = 'codecpos_entradas_inventario';
const CLAVE_ANTERIOR = 'codecpos_entradas_mercancia';
const CLAVE_MIGRADO = 'codecpos_entradas_inventario_migrado';
/** Copia en el equipo de lo ya subido; lo pendiente se conserva siempre. */
const MAXIMO_SUBIDAS = 2000;

const nuevoId = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16)));

function usuarioDelEquipo(): string {
  try {
    const s = JSON.parse(localStorage.getItem('codec_pos_sesion_activa') || 'null');
    if (s?.nombreUsuario) return String(s.nombreUsuario);
  } catch { /* sin sesión */ }
  return localStorage.getItem('usuario_actual') || '';
}

function leer(): EntradaInventario[] {
  try {
    const l = JSON.parse(localStorage.getItem(CLAVE) || '[]');
    return Array.isArray(l) ? l : [];
  } catch { return []; }
}

function escribir(lista: EntradaInventario[]): void {
  let subidas = 0;
  const recortada = lista.filter((e) => !e.subida || ++subidas <= MAXIMO_SUBIDAS);
  try {
    localStorage.setItem(CLAVE, JSON.stringify(recortada));
  } catch {
    // Sin espacio: lo que ya está en la nube se puede soltar; lo pendiente no.
    localStorage.setItem(CLAVE, JSON.stringify(recortada.filter((e) => !e.subida)));
  }
}

/** Las entradas que la caja anotaba antes de existir este historial. */
function traerHistorialAnterior(): void {
  if (localStorage.getItem(CLAVE_MIGRADO)) return;
  try {
    const viejas = JSON.parse(localStorage.getItem(CLAVE_ANTERIOR) || '[]');
    const filas: EntradaInventario[] = (Array.isArray(viejas) ? viejas : []).flatMap((v: any) => (v?.items || [])
      .filter((i: any) => Number(i?.cantidad) > 0 && i?.nombre && v?.fecha)
      .map((i: any) => ({
        id: nuevoId(), clienteId: getLinkedClienteId(), tiendaId: v.sede || 'tienda_principal', ingresadoEn: v.fecha, origen: 'entrada' as const,
        productoRef: i.id, producto: i.nombre, cantidad: Number(i.cantidad), costo: Number(i.costo) || undefined,
        proveedor: v.proveedor || undefined, factura: v.factura || undefined,
      })));
    if (filas.length) escribir([...leer(), ...filas]);
    localStorage.setItem(CLAVE_MIGRADO, '1');
  } catch { /* historial viejo ilegible: se sigue sin él */ }
}

/**
 * Deja constancia de lo que entró. Nunca lanza: el inventario ya se sumó y no
 * se puede deshacer porque falle el historial.
 */
export function registrarEntradas(items: ItemEntrada[], datos: DatosEntrada): void {
  try {
    const validos = items.filter((i) => Number(i.cantidad) > 0 && i.producto?.trim());
    if (validos.length === 0) return;
    traerHistorialAnterior();
    const ahora = new Date().toISOString();
    const filas: EntradaInventario[] = validos.map((i) => ({
      ...i,
      id: nuevoId(),
      cantidad: Number(i.cantidad),
      clienteId: datos.clienteId ?? getLinkedClienteId(),
      tiendaId: datos.tiendaId || 'tienda_principal',
      ingresadoEn: ahora,
      origen: datos.origen,
      proveedor: datos.proveedor?.trim() || undefined,
      factura: datos.factura?.trim() || undefined,
      usuario: datos.usuario?.trim() || usuarioDelEquipo() || undefined,
    }));
    escribir([...filas, ...leer()]);
    void subirEntradasPendientes(datos.clienteId).catch(() => undefined);
  } catch (e) {
    console.error('[Entradas] No se pudo guardar el historial:', e);
  }
}

export type ProductoCaja = { id?: string; codigo?: string; nombre?: string; stock?: number | string; costo?: number | string; pesable?: boolean; tipoProducto?: string };

/** Productos cuyo stock aumentó entre dos copias del catálogo de la caja. */
export function aumentosDeStock(antes: ProductoCaja[], despues: ProductoCaja[]): ItemEntrada[] {
  const previo = new Map(antes.map((p) => [p.id, Number(p.stock) || 0]));
  return despues.flatMap((p) => {
    if (p.tipoProducto === 'servicio') return [];
    const cantidad = Math.round(((Number(p.stock) || 0) - (previo.get(p.id) ?? 0)) * 1000) / 1000;
    return cantidad > 0 ? [{
      productoRef: p.id, codigo: p.codigo || undefined, producto: p.nombre || '', cantidad,
      costo: Number(p.costo) || undefined, unidad: p.pesable || p.tipoProducto === 'granel' ? 'kg' : undefined,
    }] : [];
  });
}

const aFila = (e: EntradaInventario, clienteId: string) => ({
  id: e.id, cliente_id: clienteId, tienda_id: e.tiendaId, ingresado_en: e.ingresadoEn, origen: e.origen,
  producto_ref: e.productoRef ?? null, codigo: e.codigo ?? null, producto: e.producto, cantidad: e.cantidad, unidad: e.unidad ?? null,
  costo: e.costo ?? null, proveedor: e.proveedor ?? null, factura: e.factura ?? null, usuario: e.usuario ?? null,
});

const deFila = (f: any): EntradaInventario => ({
  id: f.id, clienteId: f.cliente_id, tiendaId: f.tienda_id, ingresadoEn: f.ingresado_en, origen: f.origen,
  productoRef: f.producto_ref ?? undefined, codigo: f.codigo ?? undefined, producto: f.producto, cantidad: Number(f.cantidad) || 0,
  unidad: f.unidad ?? undefined, costo: f.costo == null ? undefined : Number(f.costo), proveedor: f.proveedor ?? undefined,
  factura: f.factura ?? undefined, usuario: f.usuario ?? undefined, subida: true,
});

let subiendo: Promise<void> | null = null;

/** Sube lo que este equipo tenga pendiente. Lo llama también la sincronización. */
export function subirEntradasPendientes(clienteIdWeb?: string | null): Promise<void> {
  subiendo ??= (async () => {
    traerHistorialAnterior();
    const clienteId = clienteIdWeb ?? getLinkedClienteId();
    const client = getSupabaseClient();
    if (!clienteId || !client || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
    const pendientes = leer().filter((e) => !e.subida && (!e.clienteId || e.clienteId === clienteId));
    for (let i = 0; i < pendientes.length; i += 500) {
      const lote = pendientes.slice(i, i + 500);
      const { error } = await client.from('entradas_inventario').upsert(lote.map((e) => aFila(e, clienteId)), { onConflict: 'id', ignoreDuplicates: true });
      if (error) throw new Error(error.message);
      const ids = new Set(lote.map((e) => e.id));
      // Se relee: pudo entrar otra mientras subía este lote.
      escribir(leer().map((e) => (ids.has(e.id) ? { ...e, clienteId, subida: true } : e)));
    }
  })().finally(() => { subiendo = null; });
  return subiendo;
}

export interface FiltroEntradas {
  /** 'YYYY-MM-DD', en la hora del equipo. Los dos días se incluyen. */
  desde: string;
  hasta: string;
  clienteId?: string | null;
  tiendaId?: string | null;
}

export interface ResultadoEntradas {
  filas: EntradaInventario[];
  /** Solo se pudo leer lo de este equipo (sin internet o sin nube). */
  soloEsteEquipo: boolean;
}

/** Une lo de la nube con lo del equipo sin repetir, de lo más reciente a lo más antiguo. */
export function unirEntradas(nube: EntradaInventario[], equipo: EntradaInventario[]): EntradaInventario[] {
  const porId = new Map([...equipo, ...nube].map((e) => [e.id, e]));
  return [...porId.values()].sort((a, b) => Date.parse(b.ingresadoEn) - Date.parse(a.ingresadoEn) || a.producto.localeCompare(b.producto, 'es'));
}

/** Fecha de la primera y la última entrada, para avisar cuando el rango elegido queda vacío. */
export async function extremosEntradas(filtro: { clienteId?: string | null; tiendaId?: string | null }): Promise<{ primera: string; ultima: string } | null> {
  const clienteId = filtro.clienteId ?? getLinkedClienteId();
  const fechas = leer()
    .filter((e) => (!filtro.tiendaId || e.tiendaId === filtro.tiendaId) && (!e.clienteId || !clienteId || e.clienteId === clienteId))
    .map((e) => e.ingresadoEn);
  const client = getSupabaseClient();
  if (client && clienteId) {
    for (const asc of [true, false]) {
      let q = client.from('entradas_inventario').select('ingresado_en').eq('cliente_id', clienteId);
      if (filtro.tiendaId) q = q.eq('tienda_id', filtro.tiendaId);
      const { data } = await q.order('ingresado_en', { ascending: asc }).limit(1);
      if (data?.[0]?.ingresado_en) fechas.push(data[0].ingresado_en as string);
    }
  }
  if (fechas.length === 0) return null;
  fechas.sort((a, b) => Date.parse(a) - Date.parse(b));
  return { primera: fechas[0], ultima: fechas[fechas.length - 1] };
}

export async function listarEntradas(filtro: FiltroEntradas): Promise<ResultadoEntradas> {
  const desde = new Date(`${filtro.desde}T00:00:00`);
  const hasta = new Date(`${filtro.hasta}T23:59:59.999`);
  const clienteId = filtro.clienteId ?? getLinkedClienteId();
  await subirEntradasPendientes(clienteId).catch(() => undefined);

  const enRango = (e: EntradaInventario) => {
    const t = Date.parse(e.ingresadoEn);
    return t >= desde.getTime() && t <= hasta.getTime() && (!filtro.tiendaId || e.tiendaId === filtro.tiendaId)
      && (!e.clienteId || !clienteId || e.clienteId === clienteId);
  };
  const equipo = leer().filter(enRango);

  const client = getSupabaseClient();
  if (!client || !clienteId) return { filas: unirEntradas([], equipo), soloEsteEquipo: true };
  try {
    const nube: EntradaInventario[] = [];
    // El servidor entrega máximo 1.000 filas por consulta.
    for (let i = 0; ; i += 1000) {
      let q = client.from('entradas_inventario').select('*').eq('cliente_id', clienteId)
        .gte('ingresado_en', desde.toISOString()).lte('ingresado_en', hasta.toISOString());
      if (filtro.tiendaId) q = q.eq('tienda_id', filtro.tiendaId);
      const { data, error } = await q.order('ingresado_en', { ascending: false }).order('id').range(i, i + 999);
      if (error) throw new Error(error.message);
      nube.push(...(data || []).map(deFila));
      if (!data || data.length < 1000) break;
    }
    return { filas: unirEntradas(nube, equipo), soloEsteEquipo: false };
  } catch (e) {
    console.warn('[Entradas] No se pudo leer la nube:', (e as Error).message);
    return { filas: unirEntradas([], equipo), soloEsteEquipo: true };
  }
}
