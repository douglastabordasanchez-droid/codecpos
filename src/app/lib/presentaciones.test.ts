import { describe, it, expect } from 'vitest';
import { esPresentacion, productoDeInventario, stockDePresentacion } from './presentaciones';

const leche = { id: 'a', codigo: '7702001', stock: 300, activo: true };
const paca = { id: 'b', codigo: '7702006', stock: 0, activo: true, presentacionDeCodigo: '7702001', presentacionUnidades: 6 };
const productos = [leche, paca];

describe('presentaciones (paca de 6)', () => {
  it('la paca descuenta 6 del producto base', () => {
    const r = productoDeInventario(paca, productos);
    expect(r.producto).toBe(leche);
    expect(r.factor).toBe(6);
  });

  it('la unidad se descuenta a sí misma', () => {
    const r = productoDeInventario(leche, productos);
    expect(r.producto).toBe(leche);
    expect(r.factor).toBe(1);
  });

  it('las existencias de la paca salen del base', () => {
    expect(stockDePresentacion(paca, productos)).toBe(50);
    expect(stockDePresentacion(paca, [{ ...leche, stock: 17 }, paca])).toBe(2);
  });

  it('sin base o con el base inactivo se comporta como un producto normal', () => {
    expect(productoDeInventario(paca, [paca]).factor).toBe(1);
    expect(productoDeInventario(paca, [{ ...leche, activo: false }, paca]).factor).toBe(1);
  });

  it('sin unidades o sin código no es presentación', () => {
    expect(esPresentacion({ presentacionDeCodigo: '7702001', presentacionUnidades: 0 })).toBe(false);
    expect(esPresentacion({ presentacionDeCodigo: ' ', presentacionUnidades: 6 })).toBe(false);
    expect(esPresentacion(paca)).toBe(true);
  });
});
