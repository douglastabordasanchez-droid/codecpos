import { describe, expect, it } from 'vitest';
import { cantidadParaGuardar, porcentajeAhorro, precioUnitarioPromo, promoParaProducto, textoPromo } from './promoPrecioCantidad';
import type { Promocion } from './promocionesService';

const base = (cambios: Partial<Promocion> = {}): Promocion => ({
  id: 'P1', nombre: 'Pernil 5 lb por $20.000', descripcion: '', tipo: 'precio_cantidad', aplicaA: 'productos',
  productos: ['pernil'], cantidadMinima: 5, valorDescuento: 20000, fechaInicio: '2026-01-01T00:00:00', fechaFin: '2027-01-01T00:00:00',
  activa: true, usosActuales: 0, prioridad: 1, acumulable: false, ventasGeneradas: 0, descuentoTotalOtorgado: 0,
  fechaCreacion: '2026-12-15', creadoPor: 'prueba', ...cambios,
});
const hoy = new Date('2026-12-15T10:00:00');

describe('precio por cantidad', () => {
  it('la libra de pernil a 5.000, 5 libras por 20.000', () => {
    expect(promoParaProducto('pernil', 5, 5000, [base()], hoy)?.precioUnitario).toBe(4000);
  });
  it('con más libras cada una sigue a 4.000', () => {
    expect(promoParaProducto('pernil', 7, 5000, [base()], hoy)?.precioUnitario).toBe(4000);
    expect(promoParaProducto('pernil', 5.3, 5000, [base()], hoy)?.precioUnitario).toBe(4000);
  });
  it('con menos de 5 libras va al precio normal', () => {
    expect(promoParaProducto('pernil', 4.5, 5000, [base()], hoy)).toBeNull();
  });
  it('acepta el peso de la báscula apenas por debajo', () => {
    expect(promoParaProducto('pernil', 4.9996, 5000, [base()], hoy)).not.toBeNull();
  });
  it('no aplica a otro producto, inactiva o vencida', () => {
    expect(promoParaProducto('queso', 5, 5000, [base()], hoy)).toBeNull();
    expect(promoParaProducto('pernil', 5, 5000, [base({ activa: false })], hoy)).toBeNull();
    expect(promoParaProducto('pernil', 5, 5000, [base({ fechaFin: '2026-12-01T00:00:00' })], hoy)).toBeNull();
  });
  it('si hay dos, gana la más barata', () => {
    const otra = base({ id: 'P2', cantidadMinima: 10, valorDescuento: 35000 });
    expect(promoParaProducto('pernil', 10, 5000, [base(), otra], hoy)?.promocionId).toBe('P2');
    expect(promoParaProducto('pernil', 6, 5000, [base(), otra], hoy)?.promocionId).toBe('P1');
  });
  it('no sube el precio si la promo es más cara', () => {
    expect(promoParaProducto('pernil', 5, 3000, [base()], hoy)).toBeNull();
  });
  it('pernil pesado en la báscula: 5 libras son 2,5 kg y el kilo a 10.000', () => {
    const porPeso = base({ cantidadMinima: cantidadParaGuardar(5, 'libra'), unidadCantidad: 'libra' });
    expect(promoParaProducto('pernil', 2.5, 10000, [porPeso], hoy)?.precioUnitario).toBe(8000);
    expect(promoParaProducto('pernil', 2.2, 10000, [porPeso], hoy)).toBeNull();
  });
  it('porcentaje y texto', () => {
    expect(porcentajeAhorro(5000, 5, 20000)).toBe(20);
    expect(precioUnitarioPromo(3, 10000)).toBe(3333);
    expect(textoPromo({ cantidad: 5, precioPaquete: 20000 })).toBe('5 por $20.000');
    expect(textoPromo({ cantidad: 2.5, precioPaquete: 20000, unidadCantidad: 'libra' })).toBe('5 lb por $20.000');
  });
});

describe('promo en la ventana del peso', () => {
  const promos = [{
    id: 'p1', nombre: 'Pernil', tipo: 'precio_cantidad', productos: ['pernil'], cantidadMinima: 2.5, unidadCantidad: 'libra',
    valorDescuento: 20000, activa: true, usosActuales: 0,
  }] as any;
  it('la muestra aunque todavía no llegue a la cantidad y dice cuánto falta', async () => {
    const { promoCantidadDisponible, faltaParaPromo } = await import('./promoPrecioCantidad');
    const promo = promoCantidadDisponible('pernil', 10000, promos)!;
    expect(promo.precioUnitario).toBe(8000);
    expect(faltaParaPromo(promo, 2.1)).toBe('0,8 lb');
    expect(promoCantidadDisponible('otro', 10000, promos)).toBeNull();
  });
  it('el total usa el precio de la promo desde la cantidad', async () => {
    const { totalConPromo } = await import('../../pwa/components/AvisoPromoPeso');
    const { promoCantidadDisponible } = await import('./promoPrecioCantidad');
    const promo = promoCantidadDisponible('pernil', 10000, promos)!;
    expect(totalConPromo(2, 10000, promo)).toBe(20000);
    expect(totalConPromo(2.5, 10000, promo)).toBe(20000);
    expect(totalConPromo(3, 10000, promo)).toBe(24000);
  });
});

describe('escalas del mismo producto', () => {
  // Pollo a $5.500 la libra; desde 2 lb a $5.000; desde 4 lb a $4.500.
  const escalas = [
    base({ id: 'E2', productos: ['pollo'], cantidadMinima: 2, valorDescuento: 10000 }),
    base({ id: 'E4', productos: ['pollo'], cantidadMinima: 4, valorDescuento: 18000 }),
  ];
  it('menos de 2 libras paga el precio normal', () => {
    expect(promoParaProducto('pollo', 1.5, 5500, escalas, hoy)).toBeNull();
  });
  it('de 2 a menos de 4 libras, cada una a 5.000', () => {
    expect(promoParaProducto('pollo', 2, 5500, escalas, hoy)?.precioUnitario).toBe(5000);
    expect(promoParaProducto('pollo', 3.5, 5500, escalas, hoy)?.precioUnitario).toBe(5000);
  });
  it('desde 4 libras, cada una a 4.500', () => {
    expect(promoParaProducto('pollo', 4, 5500, escalas, hoy)?.precioUnitario).toBe(4500);
    expect(promoParaProducto('pollo', 6, 5500, escalas, hoy)?.promocionId).toBe('E4');
  });
});

describe('promoción a cualquier peso (desde la báscula)', () => {
  // Pollo a 11.000 el kilo (5.500 la libra), promoción a 10.000 el kilo (5.000 la libra).
  const promo = base({ id: 'C1', productos: ['pollo'], cantidadMinima: 0.001, valorDescuento: 10, unidadCantidad: 'libra' });
  it('aplica con cualquier peso', () => {
    expect(promoParaProducto('pollo', 0.3, 11000, [promo], hoy)?.precioUnitario).toBe(10000);
  });
  it('el texto dice el precio de la libra', () => {
    expect(textoPromo({ cantidad: 0.001, precioPaquete: 10, unidadCantidad: 'libra' })).toBe('$5.000 la libra');
  });
});
