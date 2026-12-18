import { describe, expect, it } from 'vitest';
import { agruparDevoluciones, marcaDevolucion, textoMarcaDevolucion } from './devolucionesVenta';

describe('marca de devolución en Ventas', () => {
  const grupos = agruparDevoluciones([
    { ventaId: 'v1', numeroFactura: 'FE1', total: 30000 },
    { ventaId: 'v1', numeroFactura: 'FE1', total: 20000 },
    { ventaId: 'v2', numeroFactura: 'FE2', total: 5000 },
    { ventaId: null, numeroFactura: 'FE3', total: 7000 },
    { ventaId: 'v4', total: 0 },
  ]);

  it('suma varias devoluciones de la misma venta y la marca como total', () => {
    const m = marcaDevolucion(grupos, { ids: ['v1'], numero: 'FE1', total: 50000 });
    expect(m).toEqual({ tipo: 'total', devuelto: 50000 });
    expect(textoMarcaDevolucion(m!)).toBe('Devuelta $50.000');
  });

  it('marca la parcial', () => {
    expect(marcaDevolucion(grupos, { ids: ['v2'], numero: 'FE2', total: 20000 })?.tipo).toBe('parcial');
  });

  it('no usa el número de factura cuando la devolución trae id, porque se repite entre cajas', () => {
    expect(marcaDevolucion(grupos, { ids: ['otra'], numero: 'FE1', total: 50000 })).toBeNull();
  });

  it('usa el número cuando la devolución no trae id', () => {
    expect(marcaDevolucion(grupos, { ids: ['x'], numero: 'FE3', total: 7000 })?.tipo).toBe('total');
  });

  it('una venta sin devolución no lleva marca', () => {
    expect(marcaDevolucion(grupos, { ids: ['v9'], numero: 'FE9', total: 1000 })).toBeNull();
  });
});
