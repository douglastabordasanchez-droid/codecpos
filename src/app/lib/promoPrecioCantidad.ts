/**
 * Promoción «precio por cantidad»: «la libra de pernil a $5.000, pero 5 libras
 * por $20.000». Desde la cantidad de la promoción, cada unidad (o libra) sale
 * al precio rebajado: 5 lb = $20.000, 7 lb = 7 × $4.000 = $28.000. Así el
 * precio por unidad queda redondo y sirve igual para productos pesados.
 *
 * La caja la aplica sola al llegar a la cantidad; el cliente ve en la factura
 * cuánto se ahorró.
 */
import { getCached } from './cachedLocalStorage';
import type { Promocion } from './promocionesService';

export const CLAVE_PROMOCIONES = 'codec_pos_promociones';

export interface PromoCantidadAplicada {
  promocionId: string;
  nombre: string;
  /** Desde cuántas unidades aplica (ej. 5 libras). */
  cantidad: number;
  /** Lo que valen esas unidades con la promoción (ej. $20.000). */
  precioPaquete: number;
  /** Precio por unidad con la promoción (ej. $4.000). */
  precioUnitario: number;
  /** Cómo la escribió el negocio: por unidades, libras (500 g) o kilos. */
  unidadCantidad: UnidadPromo;
}

/**
 * Los productos pesados se venden por kilo en la caja, así que la cantidad
 * de la promoción se guarda en kilos y se muestra como la escribió el negocio.
 * En Colombia la libra es de 500 g.
 */
export type UnidadPromo = 'unidad' | 'libra' | 'kilo';
export const KILOS_POR_LIBRA = 0.5;

/** Cantidad guardada (kilos si es por peso) a la unidad que se muestra. */
export function cantidadParaMostrar(cantidadGuardada: number, unidad: UnidadPromo = 'unidad'): number {
  return unidad === 'libra' ? Math.round((cantidadGuardada / KILOS_POR_LIBRA) * 1000) / 1000 : cantidadGuardada;
}

/** Cantidad escrita por el negocio a la que se guarda (libras a kilos). */
export function cantidadParaGuardar(cantidadEscrita: number, unidad: UnidadPromo = 'unidad'): number {
  return unidad === 'libra' ? cantidadEscrita * KILOS_POR_LIBRA : cantidadEscrita;
}

/** Cantidad mínima (en kilos) de una promoción que vale para cualquier peso. */
export const CANTIDAD_CUALQUIER_PESO_KG = 0.001;

/** Precio por unidad de la promoción, redondeado al peso. */
export function precioUnitarioPromo(cantidad: number, precioPaquete: number): number {
  if (!(cantidad > 0) || !(precioPaquete > 0)) return 0;
  return Math.round(precioPaquete / cantidad);
}

/** Porcentaje que se ahorra frente al precio normal (para mostrarlo, nunca se escribe a mano). */
export function porcentajeAhorro(precioNormal: number, cantidad: number, precioPaquete: number): number {
  const normal = precioNormal * cantidad;
  if (!(normal > 0) || precioPaquete >= normal) return 0;
  return Math.round(((normal - precioPaquete) / normal) * 100);
}

function vigente(p: Promocion, ahora: Date): boolean {
  if (!p.activa) return false;
  if (p.fechaInicio && new Date(p.fechaInicio) > ahora) return false;
  if (p.fechaFin && new Date(p.fechaFin) < ahora) return false;
  if (p.diasSemana && p.diasSemana.length > 0 && !p.diasSemana.includes(ahora.getDay())) return false;
  const hhmm = `${String(ahora.getHours()).padStart(2, '0')}:${String(ahora.getMinutes()).padStart(2, '0')}`;
  if (p.horaInicio && hhmm < p.horaInicio) return false;
  if (p.horaFin && hhmm > p.horaFin) return false;
  if (p.usosMaximos && p.usosActuales >= p.usosMaximos) return false;
  return true;
}

/**
 * La mejor promoción de precio por cantidad para este producto y cantidad, o
 * null si no llega a ninguna o no le baja el precio.
 */
export function promoParaProducto(
  productoId: string,
  cantidadVendida: number,
  precioNormal: number,
  promociones: Promocion[] = getCached<Promocion[]>(CLAVE_PROMOCIONES, []),
  ahora: Date = new Date(),
): PromoCantidadAplicada | null {
  if (!productoId || !(cantidadVendida > 0) || !Array.isArray(promociones)) return null;
  let mejor: PromoCantidadAplicada | null = null;
  for (const p of promociones) {
    if (p?.tipo !== 'precio_cantidad') continue;
    if (!(p.productos || []).includes(productoId)) continue;
    const cantidad = Number(p.cantidadMinima) || 0;
    const precioPaquete = Number(p.valorDescuento) || 0;
    // Pequeña tolerancia para pesos de báscula (4,999 lb cuenta como 5).
    if (cantidad <= 0 || cantidadVendida + 0.0005 < cantidad || !vigente(p, ahora)) continue;
    const precioUnitario = precioUnitarioPromo(cantidad, precioPaquete);
    if (!(precioUnitario > 0) || precioUnitario >= precioNormal) continue;
    if (!mejor || precioUnitario < mejor.precioUnitario) {
      mejor = { promocionId: p.id, nombre: p.nombre, cantidad, precioPaquete, precioUnitario, unidadCantidad: (p.unidadCantidad as UnidadPromo) || 'unidad' };
    }
  }
  return mejor;
}

/** Texto corto para la línea y la factura: «5 lb por $20.000». */
export function textoPromo(p: Pick<PromoCantidadAplicada, 'cantidad' | 'precioPaquete'> & { unidadCantidad?: UnidadPromo }): string {
  const unidad = p.unidadCantidad || 'unidad';
  const cant = cantidadParaMostrar(p.cantidad, unidad);
  const u = unidad === 'libra' ? ' lb' : unidad === 'kilo' ? ' kg' : '';
  // Promoción a cualquier peso (se guarda desde 1 gramo): «$5.000 la libra».
  if (unidad !== 'unidad' && p.cantidad <= CANTIDAD_CUALQUIER_PESO_KG + 1e-9) {
    const porUnidad = cant > 0 ? p.precioPaquete / cant : 0;
    return `$${Math.round(porUnidad).toLocaleString('es-CO')} ${unidad === 'libra' ? 'la libra' : 'el kilo'}`;
  }
  return `${cant.toLocaleString('es-CO')}${u} por $${Math.round(p.precioPaquete).toLocaleString('es-CO')}`;
}

/**
 * La promoción de precio por cantidad vigente para un producto, sin importar
 * cuánto lleve todavía: sirve para mostrarla en la ventana del peso («faltan
 * 0,8 lb para la promo») antes de llegar a la cantidad.
 */
export function promoCantidadDisponible(
  productoId: string,
  precioNormal: number,
  promociones: Promocion[] = getCached<Promocion[]>(CLAVE_PROMOCIONES, []),
  ahora: Date = new Date(),
): PromoCantidadAplicada | null {
  if (!productoId || !Array.isArray(promociones)) return null;
  let mejor: PromoCantidadAplicada | null = null;
  for (const p of promociones) {
    if (p?.tipo !== 'precio_cantidad' || !(p.productos || []).includes(productoId) || !vigente(p, ahora)) continue;
    const cantidad = Number(p.cantidadMinima) || 0;
    const precioPaquete = Number(p.valorDescuento) || 0;
    const precioUnitario = precioUnitarioPromo(cantidad, precioPaquete);
    if (!(cantidad > 0) || !(precioUnitario > 0) || precioUnitario >= precioNormal) continue;
    if (!mejor || precioUnitario < mejor.precioUnitario) {
      mejor = { promocionId: p.id, nombre: p.nombre, cantidad, precioPaquete, precioUnitario, unidadCantidad: (p.unidadCantidad as UnidadPromo) || 'unidad' };
    }
  }
  return mejor;
}

/** Lo que falta para llegar a la promo, en la unidad en que se escribió («0,8 lb»). */
export function faltaParaPromo(promo: Pick<PromoCantidadAplicada, 'cantidad' | 'unidadCantidad'>, cantidadActual: number): string {
  const falta = Math.max(0, promo.cantidad - cantidadActual);
  const unidad = promo.unidadCantidad || 'unidad';
  const valor = cantidadParaMostrar(falta, unidad);
  const u = unidad === 'libra' ? ' lb' : unidad === 'kilo' ? ' kg' : '';
  return `${(Math.round(valor * 100) / 100).toLocaleString('es-CO')}${u}`;
}
