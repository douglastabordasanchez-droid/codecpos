/**
 * Presentaciones: la paca, el sixpack o la caja de un producto.
 *
 * La paca de leche es su propio producto (su código de barras y su precio),
 * pero no lleva inventario propio: está ligada al producto base por su código
 * y, al venderla, se descuentan del base las unidades que trae (6). Su
 * existencia es la del base dividida por esas unidades.
 *
 * Mismo criterio en la nube: migración 0183 (_producto_de_inventario).
 * Manantiales, 2026-12-18.
 */

export interface DatosPresentacion {
  /** Código del producto base, el que lleva el inventario. */
  presentacionDeCodigo?: string | null;
  /** Cuántas unidades del base trae una de esta presentación. */
  presentacionUnidades?: number | null;
}

interface ProductoConCodigo extends DatosPresentacion {
  id?: string | number;
  codigo?: string | null;
  codigoBarras?: string | null;
  codigo_barras?: string | null;
  activo?: boolean | null;
  stock?: number | string | null;
}

export function esPresentacion(p: DatosPresentacion | null | undefined): boolean {
  return !!p && !!String(p.presentacionDeCodigo ?? '').trim() && Number(p.presentacionUnidades) > 0;
}

const codigoDe = (p: ProductoConCodigo) => String(p.codigo ?? p.codigoBarras ?? p.codigo_barras ?? '').trim();

/**
 * El producto que lleva el inventario de `producto` y cuántas unidades se
 * descuentan por cada una vendida. Si no es presentación, o el base no existe
 * o está inactivo, devuelve el mismo producto con factor 1.
 */
export function productoDeInventario<T extends ProductoConCodigo>(producto: T, productos: Iterable<T>): { producto: T; factor: number } {
  if (!esPresentacion(producto)) return { producto, factor: 1 };
  const codigo = String(producto.presentacionDeCodigo).trim();
  for (const p of productos) {
    if (p === producto || (p.id != null && p.id === producto.id)) continue;
    if (p.activo === false) continue;
    if (codigoDe(p) === codigo) return { producto: p, factor: Number(producto.presentacionUnidades) };
  }
  return { producto, factor: 1 };
}

/** Existencias que se muestran de una presentación: las del base divididas por sus unidades. */
export function stockDePresentacion<T extends ProductoConCodigo>(producto: T, productos: Iterable<T>): number {
  const { producto: base, factor } = productoDeInventario(producto, productos);
  if (base === producto) return Number(producto.stock) || 0;
  return Math.floor((Number(base.stock) || 0) / factor);
}
