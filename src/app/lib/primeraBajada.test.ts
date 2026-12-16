// Computador recién instalado: baja todo el catálogo de la nube y no lo vuelve a subir.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import fs from 'fs';

const ls = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => { ls.set(k, v); }, removeItem: (k: string) => { ls.delete(k); } });
const eventos: string[] = [];
vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {}, dispatchEvent: (e: Event) => { eventos.push(e.type); return true; }, setTimeout, clearTimeout, setInterval, clearInterval });

const config = new Map<string, any>(); const base = new Map<string, any>();
vi.mock('./indexedDB', () => ({
  dbManager: {
    getConfig: async (k: string) => config.get(k), setConfig: async (k: string, v: any) => { config.set(k, v); },
    getAllProductos: async () => [...base.values()], putProductoRaw: async (p: any) => { base.set(p.id, p); },
    getAllVentas: async () => [], addLog: async () => {}, getProductosPendientes: async () => [],
  },
}));

const real = process.env.PRODUCTOS_REALES;
const nube: any[] = real ? JSON.parse(fs.readFileSync(real, 'utf8')) : Array.from({ length: 1492 }, (_, i) => ({
  id: `uuid-${String(i).padStart(5, '0')}`, cliente_id: 'c', local_id: `LP2026-${i}`, codigo_barras: null, nombre: `Producto ${i}`, categoria: 'Pollo',
  precio_venta: 1000 + i, costo: 500, stock: 0, iva: i % 3 === 0 ? 5 : 0, activo: true, tipo_producto: i < 41 ? 'granel' : null, unidad: i < 41 ? 'libra' : null,
  created_at: '2026-12-15T19:35:27Z', updated_at: '2026-12-15T19:35:27Z', venta_por_unidad: true,
}));
const subidas: any[] = [];
const client: any = {
  from: () => {
    const q: any = { eq: () => q, gt: () => q, order: () => q, select: () => q, range: async (a: number, b: number) => ({ data: nube.slice(a, b + 1), error: null }),
      update: (f: any) => { subidas.push(f); const u: any = { eq: () => u, select: async () => ({ data: [{ id: 'x' }], error: null }) }; return u; },
      upsert: (f: any) => { subidas.push(f); const u: any = { select: () => ({ ...{ data: [], error: null }, single: async () => ({ data: { id: 'x' }, error: null }) }) }; return u; } };
    return q;
  },
  rpc: async () => ({ data: null, error: null }),
};

describe('primera bajada en un computador nuevo', () => {
  let s: any;
  beforeAll(async () => { s = (await import('./syncService')).syncService; });
  const caja = () => JSON.parse(ls.get('pos-productos') || '[]');

  it('quedan todos en la caja y la pantalla se entera', async () => {
    await s.pullProductosRemotos(client, 'c');
    expect(caja()).toHaveLength(nube.length);
    expect(caja()[0]).toMatchObject({ nombre: nube[0].nombre, precio: nube[0].precio_venta });
    expect(caja().filter((p: any) => p.pesable)).toHaveLength(nube.filter((p) => p.tipo_producto === 'granel').length);
    expect(eventos).toContain('codecpos:productos-sincronizados');
  });

  it('no los vuelve a subir; una edición sí sube y conserva el IVA del 5 %', async () => {
    await s.pushProductosLocalStorage(client, 'c');
    expect(subidas).toHaveLength(0);
    const l = caja(); l[0].precio = 9999; ls.set('pos-productos', JSON.stringify(l));
    await s.pushProductosLocalStorage(client, 'c');
    expect(subidas).toHaveLength(1);
    expect(subidas[0]).toMatchObject({ precio_venta: 9999, iva: nube[0].iva });
  });
});
