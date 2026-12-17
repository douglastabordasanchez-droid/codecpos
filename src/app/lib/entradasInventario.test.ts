import { describe, it, expect, beforeEach, vi } from 'vitest';

const almacen = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => almacen.get(k) ?? null,
  setItem: (k: string, v: string) => { almacen.set(k, v); },
  removeItem: (k: string) => { almacen.delete(k); },
});

const subidas: any[] = [];
let falla = false;
vi.mock('./supabase/config', () => ({
  getSupabaseClient: () => ({
    from: () => ({
      upsert: async (filas: any[]) => {
        if (falla) return { error: { message: 'sin red' } };
        subidas.push(...filas);
        return { error: null };
      },
    }),
  }),
}));
vi.mock('./supabase/tenantLink', () => ({ getLinkedClienteId: () => 'cliente-1' }));

import { aumentosDeStock, registrarEntradas, subirEntradasPendientes, unirEntradas, type EntradaInventario } from './entradasInventario';

const guardadas = (): EntradaInventario[] => JSON.parse(almacen.get('codecpos_entradas_inventario') || '[]');

beforeEach(() => { almacen.clear(); subidas.length = 0; falla = false; });

describe('historial de entradas de inventario', () => {
  it('solo cuenta lo que aumentó, incluidos los productos nuevos', () => {
    const r = aumentosDeStock(
      [{ id: 'a', nombre: 'Queso', stock: 5 }, { id: 'b', nombre: 'Jamón', stock: 8 }],
      [{ id: 'a', nombre: 'Queso', stock: 7.5, pesable: true }, { id: 'b', nombre: 'Jamón', stock: 3 }, { id: 'c', nombre: 'Pollo', stock: 2 }, { id: 'd', nombre: 'Corte', stock: 9, tipoProducto: 'servicio' }],
    );
    expect(r.map((x) => [x.producto, x.cantidad, x.unidad])).toEqual([['Queso', 2.5, 'kg'], ['Pollo', 2, undefined]]);
  });

  it('sin internet queda en el equipo y al volver sube una sola vez', async () => {
    falla = true;
    registrarEntradas([{ producto: 'Queso', cantidad: 3 }, { producto: 'Nada', cantidad: 0 }], { origen: 'entrada', proveedor: 'Proveedor', usuario: 'Cajero' });
    await subirEntradasPendientes().catch(() => undefined);
    expect(guardadas()).toHaveLength(1);
    expect(guardadas()[0].subida).toBeFalsy();
    falla = false;
    await subirEntradasPendientes();
    await subirEntradasPendientes();
    expect(subidas).toHaveLength(1);
    expect(subidas[0]).toMatchObject({ cliente_id: 'cliente-1', producto: 'Queso', cantidad: 3, proveedor: 'Proveedor', usuario: 'Cajero' });
    expect(guardadas()[0].subida).toBe(true);
  });

  it('recupera las entradas que la caja anotaba antes, una sola vez', async () => {
    almacen.set('codecpos_entradas_mercancia', JSON.stringify([{ fecha: '2026-12-01T15:00:00.000Z', proveedor: 'P', items: [{ id: 'x', nombre: 'Salami', cantidad: 4 }] }]));
    await subirEntradasPendientes();
    await subirEntradasPendientes();
    expect(guardadas()).toHaveLength(1);
    expect(subidas[0]).toMatchObject({ producto: 'Salami', ingresado_en: '2026-12-01T15:00:00.000Z' });
  });

  it('une nube y equipo sin repetir, lo más reciente primero', () => {
    const e = (id: string, ingresadoEn: string) => ({ id, ingresadoEn, producto: id }) as EntradaInventario;
    expect(unirEntradas([e('1', '2026-12-01T10:00:00Z')], [e('1', '2026-12-01T10:00:00Z'), e('2', '2026-12-02T10:00:00Z')]).map((x) => x.id)).toEqual(['2', '1']);
  });
});
