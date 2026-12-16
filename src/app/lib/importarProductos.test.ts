import { describe, expect, it, vi } from 'vitest';
import * as XLSX from 'xlsx';

vi.mock('./supabase/config', () => ({ getSupabaseClient: () => null }));
const m = await import('./importarProductos');
const { COLUMNAS, leerArchivoProductos, leerNumero } = m;

function excel(filas: unknown[][], hoja = 'Productos'): File {
  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet(filas), hoja);
  const datos = XLSX.write(libro, { type: 'array', bookType: 'xlsx' });
  return new File([datos], 'productos.xlsx');
}

describe('importar productos', () => {
  it('lee números en formato colombiano y de Excel', () => {
    expect(leerNumero('$ 12.500')).toBe(12500);
    expect(leerNumero('12.500,50')).toBe(12500.5);
    expect(leerNumero('12,500.50')).toBe(12500.5);
    expect(leerNumero('1.250.000')).toBe(1250000);
    expect(leerNumero('3500')).toBe(3500);
    expect(leerNumero(19)).toBe(19);
    expect(leerNumero('abc')).toBeNull();
  });

  it('lee la plantilla con sus encabezados (con *) y valida cada fila', async () => {
    const encabezados = COLUMNAS.map((c) => c.encabezado + (c.obligatoria ? ' *' : ''));
    const r = await leerArchivoProductos(excel([
      encabezados,
      ['7702001001', 'Arroz Diana x 500 g', 'Granos', 3500, 2500, 150, 30, 0, 'unidad', 'Diana', '', '31/12/2027', '', '', ''],
      ['7702001001', 'Arroz repetido', 'Granos', 3500, 2500, 1, '', '', '', '', '', '', '', '', ''],
      ['', '', 'Sin nombre', 1000, '', '', '', '', '', '', '', '', '', '', ''],
      ['REF-9', 'Vaso cristal', 'Cristalería', '$ 8.900', 9500, '', '', 7, '', '', '', 'mañana', '', '', ''],
    ]));
    expect(r.filas).toHaveLength(4);
    expect(r.filas[0].errores).toEqual([]);
    expect(r.filas[0].datos).toMatchObject({ codigo_barras: '7702001001', nombre: 'Arroz Diana x 500 g', precio_venta: 3500, stock: 150, fecha_vencimiento: '2027-12-31' });
    expect(r.filas[1].errores[0]).toMatch(/Código repetido/);
    expect(r.filas[2].errores).toContain('Falta el nombre');
    expect(r.filas[3].errores).toEqual([]);
    expect(r.filas[3].datos.precio_venta).toBe(8900);
    expect(r.filas[3].avisos.join(' ')).toMatch(/IVA 7%|costo es mayor|Fecha/);
  });

  it('reconoce un CSV exportado de otro sistema (Referencia, PVP, Existencias) con punto y coma', async () => {
    const csv = '﻿Referencia;Descripción corta;Línea;PVP;Costo unitario;Existencias;Columna rara\nVAJ-01;Vajilla 20 piezas;Vajillas;189.900;120.000;12;x\nVAJ-02;Plato hondo;Vajillas;12.500;7.000;300;y\n';
    const r = await leerArchivoProductos(new File([csv], 'oasis.csv'));
    expect(r.columnasReconocidas).toEqual(expect.arrayContaining(['codigo_barras', 'nombre', 'categoria', 'precio_venta', 'costo', 'stock']));
    expect(r.columnasIgnoradas).toContain('Columna rara');
    expect(r.filas.map((f) => f.datos.precio_venta)).toEqual([189900, 12500]);
    expect(r.filas.every((f) => f.errores.length === 0)).toBe(true);
  });

  it('avisa claro si falta la columna de precio', async () => {
    await expect(leerArchivoProductos(excel([['Código', 'Nombre'], ['1', 'Algo']]))).rejects.toThrow(/Precio de venta/);
  });
});

describe('plantilla con los productos cargados y venta por peso', () => {
  const caja = [
    { id: 'remote-11111111-1111-4111-8111-111111111111', supabaseId: '11111111-1111-4111-8111-111111111111', codigo: '', nombre: 'Queso COSTEÑO', categoria: 'Quesos', precio: 12000, costo: 9000, stock: 0, unidad: 'unidad' },
    { id: 'LP2026-5', codigo: '', nombre: 'Arroz', categoria: 'Víveres', precio: 3500, costo: 2500, stock: 7, aplicaIVA: true },
    { id: 'LP2026-6', codigo: 'G1', nombre: 'Pernil', categoria: 'Pollo', precio: 10000, costo: 6000, stock: 4, pesable: true, tipoProducto: 'granel', unidad: 'libra' },
  ];
  const armar = async (cambiar: (f: (string | number)[][]) => void) => {
    const filas = m.filasPlantillaInventario(m.productosDeLaCaja(caja), 'salsamentaria');
    cambiar(filas);
    return m.leerArchivoProductos(excel(filas));
  };
  const fila = (f: (string | number)[][], nombre: string) => f.find((x) => x[2] === nombre)!;

  it('descargar y volver a subir sin tocar nada no cambia precios ni stock ni repite productos', async () => {
    const r = await armar((f) => { fila(f, 'Queso COSTEÑO')[4] = 'Unidad'; });
    expect(r.filas.flatMap((f) => f.errores)).toEqual([]);
    const a = m.aplicarPlantillaEnCaja(caja, r.filas);
    expect(a).toMatchObject({ nuevos: 0, actualizados: 3, errores: [] });
    a.productos.forEach((p, i) => expect(p).toMatchObject(caja[i]));
  });

  it('por libra: muestra el precio de la libra y guarda el del kilo; el peso también', async () => {
    const r = await armar((f) => {
      expect(fila(f, 'Pernil').slice(4, 7)).toEqual(['Libra', 5000, 3000]);
      expect(fila(f, 'Pernil')[9]).toBe(8);
      expect(fila(f, 'Queso COSTEÑO')[4]).toBe('Kilo');
      fila(f, 'Queso COSTEÑO')[4] = 'lb'; fila(f, 'Queso COSTEÑO')[7] = 15;
    });
    const p = m.aplicarPlantillaEnCaja(caja, r.filas).productos[0];
    expect(p).toMatchObject({ precio: 24000, costo: 18000, stock: 7.5, pesable: true, tipoProducto: 'granel', unidad: 'libra' });
  });

  it('un ID que ya no existe no crea un repetido y un valor raro se avisa', async () => {
    const r = await armar((f) => { fila(f, 'Arroz')[0] = 'otro'; fila(f, 'Pernil')[4] = 'bulto'; });
    expect(r.filas.find((f) => f.datos.nombre === 'Pernil')!.errores[0]).toMatch(/Unidad, Libra o Kilo/);
    const a = m.aplicarPlantillaEnCaja(caja, r.filas);
    expect(a).toMatchObject({ nuevos: 0, actualizados: 1 });
    expect(a.errores[0]).toMatch(/ya no existe/);
  });

  it('sugiere por el nombre sin confundir los paquetes ya pesados', () => {
    const s = (n: string, c: string) => m.sugerirVentaPorPeso(n, c);
    expect(s('Pechuga Fresca', 'Pollo').venta).toBe('Kilo');
    expect(s('Queso CUAJADA. Plato (0,240g)(Andrea)', 'Quesos').venta).toBe('Kilo');
    expect(s('Jamon AHUMADO TAJADO x Kilo', 'Refrigerados y cárnicos').venta).toBe('Kilo');
    expect(s('Queso PERA FONQUILAC 480g', 'Quesos')).toEqual({ venta: 'Unidad', confirmar: false });
    expect(s('Queso MOZARELLA COLANTA Tajado1 Kg', 'Quesos').venta).toBe('Unidad');
    expect(s('Papa Libra', 'Congelados')).toEqual({ venta: 'Unidad', confirmar: true });
    expect(s('Arroz DIANA Kilo Paca x 15', 'Víveres')).toEqual({ venta: 'Unidad', confirmar: false });
  });
});
