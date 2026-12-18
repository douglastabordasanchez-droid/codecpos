/**
 * Marca en Ventas las que tuvieron devolución, en la caja y en la web.
 * Liga por el id de la venta; el número de factura solo cuando la devolución no trae id,
 * porque el mismo número puede repetirse entre cajas.
 */
export interface DevolucionParaMarcar {
  ventaId?: string | null;
  numeroFactura?: string | null;
  total: number;
}

export interface DevolucionesPorVenta {
  porId: Map<string, number>;
  porNumero: Map<string, number>;
}

export type MarcaDevolucion = { tipo: 'total' | 'parcial'; devuelto: number } | null;

export function agruparDevoluciones(devs: DevolucionParaMarcar[]): DevolucionesPorVenta {
  const porId = new Map<string, number>();
  const porNumero = new Map<string, number>();
  for (const d of devs) {
    const total = Number(d.total) || 0;
    if (total <= 0) continue;
    const mapa = d.ventaId ? porId : d.numeroFactura ? porNumero : null;
    const clave = d.ventaId || d.numeroFactura;
    if (!mapa || !clave) continue;
    mapa.set(clave, (mapa.get(clave) || 0) + total);
  }
  return { porId, porNumero };
}

export function marcaDevolucion(
  grupos: DevolucionesPorVenta,
  venta: { ids: (string | null | undefined)[]; numero?: string | null; total: number },
): MarcaDevolucion {
  let devuelto = 0;
  const vistos = new Set<string>();
  for (const id of venta.ids) {
    if (!id || vistos.has(id)) continue;
    vistos.add(id);
    devuelto += grupos.porId.get(id) || 0;
  }
  if (venta.numero && !vistos.has(venta.numero)) devuelto += grupos.porNumero.get(venta.numero) || 0;
  if (devuelto <= 0) return null;
  // Un peso de margen por redondeos.
  return { tipo: devuelto >= (Number(venta.total) || 0) - 1 ? 'total' : 'parcial', devuelto };
}

export function textoMarcaDevolucion(m: NonNullable<MarcaDevolucion>): string {
  const dinero = `$${Math.round(m.devuelto).toLocaleString('es-CO')}`;
  return m.tipo === 'total' ? `Devuelta ${dinero}` : `Devolución parcial ${dinero}`;
}
