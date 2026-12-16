// Subida a la nube de la plantilla con productos: actualiza por ID y nunca repite.
import { describe, expect, it, vi } from 'vitest';

const A = '11111111-1111-4111-8111-111111111111';
const tabla = [
  { id: A, cliente_id: 'c', local_id: 'LP-1', codigo_barras: null, nombre: 'Queso', precio_venta: 12000, costo: 9000, stock: 0, tipo_producto: null, activo: true },
  { id: 'b', cliente_id: 'c', local_id: 'LP-2', codigo_barras: null, nombre: 'Arroz', precio_venta: 3500, costo: 2500, stock: 7, tipo_producto: null, activo: true },
];
const insertados: any[] = []; const subidos: any[] = [];
const client = {
  rpc: async () => ({ data: { nube: false } }),
  from: () => ({
    select: () => ({ eq: () => ({ in: async (col: string, v: string[]) => ({ data: tabla.filter((p: any) => v.includes(p[col])), error: null }) }) }),
    insert: async (f: any[]) => { insertados.push(...f); return { error: null }; },
    upsert: async (f: any[]) => { subidos.push(...f); return { error: null }; },
  }),
};
vi.mock('./supabase/config', () => ({ getSupabaseClient: () => client }));
const { importarProductos } = await import('./importarProductos');

describe('subir la plantilla a la nube', () => {
  it('actualiza por ID, guarda por kilo y no crea repetidos', async () => {
    const f = (fila: number, datos: any) => ({ fila, datos, errores: [], avisos: [] });
    const r = await importarProductos('c', null, [
      f(2, { id_codec: A, nombre: 'Queso', se_vende_por: 'Libra', precio_venta: 12000, costo: 9000, stock: 10 }),
      f(3, { id_codec: 'LP-2', nombre: 'Arroz', se_vende_por: 'Unidad', precio_venta: 3600 }),
      f(4, { id_codec: 'borrado', nombre: 'Viejo', precio_venta: 1 }),
      f(5, { nombre: 'Nuevo', se_vende_por: 'Kilo', precio_venta: 8000 }),
    ], { actualizarExistentes: true });
    expect(r).toMatchObject({ nuevos: 1, actualizados: 2, omitidos: 1 });
    expect(subidos[0]).toMatchObject({ id: A, precio_venta: 24000, costo: 18000, stock: 5, tipo_producto: 'granel', unidad: 'libra' });
    expect(subidos[1]).toMatchObject({ id: 'b', precio_venta: 3600, stock: 7, tipo_producto: null });
    expect(insertados).toHaveLength(1);
    for (const x of [...subidos, ...insertados]) { expect(x).not.toHaveProperty('se_vende_por'); expect(x).not.toHaveProperty('id_codec'); }
  });
});
