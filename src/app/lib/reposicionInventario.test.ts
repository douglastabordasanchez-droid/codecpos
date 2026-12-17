import { describe, it, expect } from 'vitest';
import { calcularReposicion } from './reposicionInventario';

const opciones = { diasVentas: 30, diasCubrir: 15 };

describe('qué reponer', () => {
  it('sugiere lo que falta para cubrir los días pedidos', () => {
    const [f] = calcularReposicion([{ id: 'a', nombre: 'Camiseta', stock: 10, costo: 1000 }], new Map([['a', 60]]), opciones);
    expect(f).toMatchObject({ vendido: 60, diasRestantes: 5, sugerido: 20, costoPedido: 20000, estado: 'por_agotarse' });
  });

  it('un stock negativo no infla el pedido y queda como agotado', () => {
    const [f] = calcularReposicion([{ id: 'a', nombre: 'X', stock: -8 }], new Map([['a', 30]]), opciones);
    expect(f).toMatchObject({ sugerido: 15, estado: 'agotado', diasRestantes: 0 });
  });

  it('por kilo pide con un decimal y por unidad redondea hacia arriba', () => {
    const r = calcularReposicion([{ id: 'k', nombre: 'Queso', stock: 0, porPeso: true }, { id: 'u', nombre: 'Salchicha', stock: 0 }], new Map([['k', 4.5], ['u', 4.5]]), opciones);
    expect(Object.fromEntries(r.map((x) => [x.id, x.sugerido]))).toEqual({ k: 2.3, u: 3 });
  });

  it('ordena agotados primero, marca los quietos y omite lo que ni hay ni se vende', () => {
    const r = calcularReposicion(
      [{ id: 'q', nombre: 'Quieto', stock: 5 }, { id: 'n', nombre: 'Nada', stock: 0 }, { id: 's', nombre: 'Sobra', stock: 500 }, { id: 'z', nombre: 'Agotado', stock: 0 }],
      new Map([['s', 10], ['z', 1]]), opciones,
    );
    expect(r.map((x) => [x.id, x.estado, x.sugerido])).toEqual([['z', 'agotado', 1], ['s', 'suficiente', 0], ['q', 'sin_movimiento', 0]]);
  });
});
