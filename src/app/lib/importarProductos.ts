/**
 * Carga masiva de productos desde una plantilla de Excel (o CSV) a la nube.
 * La usa la web (Inventario › Importar). Plantilla descargable con
 * instrucciones, lectura flexible de encabezados (también archivos exportados
 * de otros sistemas), validación fila por fila antes de cargar, y carga por
 * lotes que actualiza por código los productos que ya existen en vez de
 * duplicarlos. Pensada para catálogos grandes (20.000 referencias).
 */
import { registrarEntradas } from './entradasInventario';
import * as XLSX from 'xlsx';
import { getSupabaseClient } from './supabase/config';
import { KILOS_POR_LIBRA } from './promoPrecioCantidad';

export type Campo =
  | 'codigo_barras' | 'nombre' | 'categoria' | 'precio_venta' | 'costo' | 'stock' | 'stock_minimo'
  | 'id_codec' | 'se_vende_por' | 'iva' | 'unidad' | 'marca' | 'proveedor' | 'fecha_vencimiento' | 'descripcion' | 'talla' | 'color';

interface Columna {
  campo: Campo;
  encabezado: string;
  ayuda: string;
  ejemplo: [string | number, string | number, string | number];
  obligatoria?: boolean;
  /** Otros nombres con que suele venir la columna en archivos de otros sistemas. */
  sinonimos: string[];
}

export const COLUMNAS: Columna[] = [
  { campo: 'codigo_barras', encabezado: 'Código', ayuda: 'Código de barras o referencia. Si ya existe, el producto se actualiza en vez de duplicarse.', ejemplo: ['7702001001', '7702004004', 'REF-1050'], sinonimos: ['codigo', 'codigo de barras', 'cod', 'ean', 'sku', 'referencia', 'ref', 'barcode', 'code', 'plu'] },
  { campo: 'nombre', encabezado: 'Nombre', ayuda: 'Nombre como se verá en la caja y en la factura. Obligatorio.', ejemplo: ['Arroz Diana x 500 g', 'Café Águila Roja x 250 g', 'Vaso cristal 12 oz'], obligatoria: true, sinonimos: ['producto', 'nombre del producto', 'articulo', 'descripcion corta', 'item', 'name'] },
  { campo: 'categoria', encabezado: 'Categoría', ayuda: 'Grupo o línea del producto.', ejemplo: ['Granos', 'Bebidas', 'Cristalería'], sinonimos: ['categoria', 'linea', 'grupo', 'familia', 'departamento', 'category'] },
  { campo: 'precio_venta', encabezado: 'Precio de venta', ayuda: 'Precio al público en pesos, sin puntos ni signo $ (se aceptan igual). Obligatorio.', ejemplo: [3500, 13500, 8900], obligatoria: true, sinonimos: ['precio', 'precio venta', 'pvp', 'valor', 'precio publico', 'precio al publico', 'price'] },
  { campo: 'costo', encabezado: 'Costo', ayuda: 'Lo que te cuesta el producto (para calcular ganancias).', ejemplo: [2500, 9500, 5200], sinonimos: ['precio compra', 'precio de compra', 'costo unitario', 'cost'] },
  { campo: 'stock', encabezado: 'Stock', ayuda: 'Cantidad que tienes hoy. Se carga en la sede principal.', ejemplo: [150, 60, 240], sinonimos: ['cantidad', 'existencias', 'existencia', 'inventario', 'unidades', 'qty'] },
  { campo: 'stock_minimo', encabezado: 'Stock mínimo', ayuda: 'Cuando queden estas unidades o menos, el sistema avisa.', ejemplo: [30, 15, 24], sinonimos: ['minimo', 'stock minimo', 'min stock', 'minstock', 'punto de reorden'] },
  { campo: 'iva', encabezado: 'IVA %', ayuda: '0, 5 o 19.', ejemplo: [0, 5, 19], sinonimos: ['iva', 'impuesto', 'tarifa iva', 'iva porcentaje'] },
  { campo: 'unidad', encabezado: 'Unidad', ayuda: 'unidad, kg, g, litro, caja, paquete...', ejemplo: ['unidad', 'unidad', 'caja'], sinonimos: ['unidad de medida', 'um', 'medida'] },
  { campo: 'marca', encabezado: 'Marca', ayuda: 'Opcional.', ejemplo: ['Diana', 'Águila Roja', 'Cristar'], sinonimos: ['fabricante', 'brand'] },
  { campo: 'proveedor', encabezado: 'Proveedor', ayuda: 'Opcional.', ejemplo: ['Distribuidora Norte', '', 'Cristar SAS'], sinonimos: ['provedor', 'supplier'] },
  { campo: 'fecha_vencimiento', encabezado: 'Fecha de vencimiento', ayuda: 'Opcional, formato día/mes/año.', ejemplo: ['31/12/2027', '', ''], sinonimos: ['vencimiento', 'fecha vencimiento', 'vence', 'caducidad', 'fechavencimiento'] },
  { campo: 'descripcion', encabezado: 'Descripción', ayuda: 'Opcional, detalle más largo del producto.', ejemplo: ['', 'Tostado y molido', 'Caja x 6 unidades'], sinonimos: ['detalle', 'observaciones', 'description'] },
  { campo: 'talla', encabezado: 'Talla', ayuda: 'Solo para ropa y calzado.', ejemplo: ['', '', ''], sinonimos: ['size'] },
  { campo: 'color', encabezado: 'Color', ayuda: 'Solo si aplica.', ejemplo: ['', '', 'Transparente'], sinonimos: [] },
];

/** Solo en la plantilla de inventario (el menú de Alimentos usa COLUMNAS tal cual). */
const COLUMNA_ID: Columna = { campo: 'id_codec', encabezado: 'ID CODEC POS (no cambiar)', ayuda: 'Identifica el producto para actualizarlo sin repetirlo. Déjalo vacío en los productos nuevos.', ejemplo: ['', '', ''], sinonimos: [] };
const COLUMNA_VENTA: Columna = { campo: 'se_vende_por', encabezado: 'Se vende por', ayuda: 'Unidad, Libra o Kilo. Con Libra o Kilo el producto se pesa en la báscula, y el precio, el costo y el stock de esa fila van en esa medida.', ejemplo: ['Unidad', 'Unidad', 'Unidad'], sinonimos: [] };
export const TODAS_LAS_COLUMNAS: Columna[] = [COLUMNA_ID, COLUMNA_VENTA, ...COLUMNAS];

const normalizar = (t: unknown) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[%_.\-]/g, ' ').replace(/\s+/g, ' ').trim();

// ── Plantilla ──────────────────────────────────────────────────────────────

export function descargarPlantilla(nombreNegocio?: string, conPeso = false): void {
  const columnas = conPeso ? [...COLUMNAS, COLUMNA_VENTA] : COLUMNAS;
  const libro = XLSX.utils.book_new();
  const filas = [
    columnas.map((c) => c.encabezado + (c.obligatoria ? ' *' : '')),
    ...[0, 1, 2].map((i) => columnas.map((c) => c.ejemplo[i])),
  ];
  const hoja = XLSX.utils.aoa_to_sheet(filas);
  hoja['!cols'] = columnas.map((c) => ({ wch: Math.max(12, c.encabezado.length + 4, c.campo === 'nombre' ? 34 : 0) }));
  hoja['!freeze'] = { xSplit: 0, ySplit: 1 };
  XLSX.utils.book_append_sheet(libro, hoja, 'Productos');

  const instrucciones = XLSX.utils.aoa_to_sheet([
    ['Cómo llenar la plantilla de productos de CODEC POS'],
    [''],
    ['1. Escribe un producto por fila en la hoja "Productos", desde la fila 2. Borra las 3 filas de ejemplo.'],
    ['2. Las columnas con * son obligatorias: Nombre y Precio de venta. Las demás se pueden dejar vacías.'],
    ['3. Si el Código ya existe en tu inventario, ese producto se actualiza con los datos del archivo (no se duplica).'],
    ['4. Los precios van en pesos, sin decimales. Se aceptan con o sin puntos y con o sin el signo $.'],
    ['5. No cambies los nombres de las columnas. Puedes borrar las columnas que no uses.'],
    ['6. Guarda el archivo y súbelo en Inventario › Importar. Antes de cargar verás cada fila revisada.'],
    [''],
    ['Columna', 'Para qué sirve'],
    ...columnas.map((c) => [c.encabezado + (c.obligatoria ? ' (obligatoria)' : ''), c.ayuda]),
  ]);
  instrucciones['!cols'] = [{ wch: 26 }, { wch: 100 }];
  XLSX.utils.book_append_sheet(libro, instrucciones, 'Instrucciones');

  const nombre = `Plantilla productos${nombreNegocio ? ` ${nombreNegocio}` : ''}.xlsx`.replace(/[\\/:*?"<>|]+/g, '');
  XLSX.writeFile(libro, nombre);
}

// ── Plantilla con los productos que ya están cargados ──────────────────────

export type SeVendePor = 'Unidad' | 'Libra' | 'Kilo';

/** "kg", "por libra", "LB", "und"... null si no se entiende. */
export function leerSeVendePor(v: unknown): SeVendePor | null {
  const t = normalizar(v).replace(/^por /, '').replace(/^el |^la /, '');
  if (/^(libras?|lbs?)$/.test(t)) return 'Libra';
  if (/^(kilos?|kgs?|kilogramos?|granel|peso)$/.test(t)) return 'Kilo';
  if (/^(unidad(es)?|und|uds?|un|u)$/.test(t)) return 'Unidad';
  return null;
}

/**
 * En una salsamentaria, cómo se vende un producto según su nombre. Es solo
 * una sugerencia que el negocio confirma en el Excel. `confirmar` marca los
 * que dicen kilo o libra pero pueden ser un paquete ya pesado (Papa Libra).
 */
export function sugerirVentaPorPeso(nombre: string, categoria?: string | null): { venta: SeVendePor; confirmar: boolean } {
  const cat = normalizar(categoria);
  // Lo que va entre paréntesis suele ser la tara del plato o el rango de peso: "Plato (0,240g)".
  const n = normalizar(nombre.replace(/\([^)]*\)/g, ' ').replace(/,/g, '.'));
  const empacado = /\d\s*(g|gr|grs|kg|k|ml|lt?|lb|libras?|kilos?|uds?|und)\b/.test(n) || /unidad/.test(normalizar(nombre));
  if (empacado) return { venta: 'Unidad', confirmar: false };
  const fresco = /^(pollo|cerdo|carnes?|quesos?|pescados?)$/.test(cat);
  const carnico = fresco || /carnic|carnes frias|embutid/.test(cat);
  if (carnico && /\b(x|precio) kilo\b|\bal detal\b/.test(n)) return { venta: 'Kilo', confirmar: false };
  if (carnico && /\b(x|precio) libra\b/.test(n)) return { venta: 'Libra', confirmar: false };
  if (fresco && !/menudencia|moli(pollo|pechuga|express)|quesadill|pulpa|bbq|oferta/.test(n)) return { venta: /\blibra\b/.test(n) ? 'Libra' : 'Kilo', confirmar: false };
  const comestible = fresco || /congelad|carnic|refrigerad|verdura|fruta|frutos/.test(cat);
  if (comestible && /\b(kilo|libra|detal|granel)\b/.test(n)) return { venta: 'Unidad', confirmar: true };
  if (fresco) return { venta: 'Unidad', confirmar: true };
  return { venta: 'Unidad', confirmar: false };
}

/** Producto tal como está guardado: si se vende por peso, precio, costo y stock van por kilo. */
export interface ProductoParaPlantilla {
  id: string; codigo?: string | null; nombre: string; categoria?: string | null;
  precio: number; costo?: number | null; stock?: number | null; stockMinimo?: number | null;
  porPeso: boolean; unidad?: string | null;
}

const ENCABEZADOS_INVENTARIO = [
  COLUMNA_ID.encabezado, 'Código', 'Nombre *', 'Categoría', COLUMNA_VENTA.encabezado, 'Precio de venta *', 'Costo',
  'Stock', 'Stock mínimo', 'Tienes hoy (solo para ver)', 'Revisar',
];
const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** Filas de la plantilla: primero lo que va por peso, luego lo que hay que confirmar y al final el resto. */
export function filasPlantillaInventario(productos: ProductoParaPlantilla[], tipoNegocio?: string): (string | number)[][] {
  const filas = productos.map((p) => {
    const sugerencia = !p.porPeso && tipoNegocio === 'salsamentaria' ? sugerirVentaPorPeso(p.nombre, p.categoria) : null;
    const venta: SeVendePor = p.porPeso ? (p.unidad === 'libra' ? 'Libra' : 'Kilo') : sugerencia?.venta || 'Unidad';
    // Lo ya marcado está guardado por kilo; lo sugerido todavía tiene el precio de la lista, tal cual.
    const f = p.porPeso && venta === 'Libra' ? KILOS_POR_LIBRA : 1;
    const nota = p.porPeso ? '' : venta !== 'Unidad' ? `Sugerido por ${venta.toLowerCase()}: confirma que el precio es el de ${venta === 'Libra' ? 'una libra' : 'un kilo'}`
      : sugerencia?.confirmar ? '¿Se pesa en la báscula? Si sí, cambia Unidad por Libra o Kilo' : '';
    const orden = p.porPeso ? 0 : venta !== 'Unidad' ? 1 : sugerencia?.confirmar ? 2 : 3;
    return {
      orden, categoria: p.categoria || '', nombre: p.nombre,
      fila: [p.id, p.codigo || '', p.nombre, p.categoria || '', venta, r3((Number(p.precio) || 0) * f), r3((Number(p.costo) || 0) * f),
        '', p.stockMinimo ? r3(Number(p.stockMinimo) / f) : '', r3((Number(p.stock) || 0) / f), nota] as (string | number)[],
    };
  });
  filas.sort((a, b) => a.orden - b.orden || a.categoria.localeCompare(b.categoria, 'es') || a.nombre.localeCompare(b.nombre, 'es'));
  return [ENCABEZADOS_INVENTARIO, ...filas.map((x) => x.fila)];
}

/** Los productos activos del negocio en la nube, para la plantilla. */
export async function productosDeLaNube(clienteId: string): Promise<{ productos: ProductoParaPlantilla[]; tipoNegocio?: string }> {
  const client = getSupabaseClient();
  if (!client) throw new Error('No hay conexión con la nube');
  const { data: negocio } = await client.from('clientes_pos').select('tipo_negocio').eq('id', clienteId).maybeSingle();
  const productos: ProductoParaPlantilla[] = [];
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await client.from('productos')
      .select('id, codigo_barras, nombre, categoria, precio_venta, costo, stock, stock_minimo, tipo_producto, unidad')
      .eq('cliente_id', clienteId).neq('activo', false).order('id').range(desde, desde + 999);
    if (error) throw new Error(error.message);
    for (const p of (data || []) as any[]) {
      productos.push({
        id: p.id, codigo: p.codigo_barras, nombre: p.nombre, categoria: p.categoria, precio: p.precio_venta, costo: p.costo,
        stock: p.stock, stockMinimo: p.stock_minimo, porPeso: p.tipo_producto === 'granel', unidad: p.unidad,
      });
    }
    if (!data || data.length < 1000) break;
  }
  return { productos, tipoNegocio: (negocio as any)?.tipo_negocio || undefined };
}

/** Los productos guardados en la caja (pos-productos), para la plantilla. */
export function productosDeLaCaja(lista: any[]): ProductoParaPlantilla[] {
  return (Array.isArray(lista) ? lista : []).filter((p) => p?.id && p.activo !== false).map((p) => ({
    id: p.supabaseId || idLimpio(p.id), codigo: p.codigo, nombre: String(p.nombre || ''), categoria: p.categoria, precio: p.precio, costo: p.costo,
    stock: p.stock, stockMinimo: p.minStock ?? p.stockMinimo, porPeso: !!p.pesable || p.tipoProducto === 'granel', unidad: p.unidad,
  }));
}

export function descargarPlantillaConProductos(productos: ProductoParaPlantilla[], tipoNegocio?: string): void {
  const libro = XLSX.utils.book_new();
  const filas = filasPlantillaInventario(productos, tipoNegocio);
  const hoja = XLSX.utils.aoa_to_sheet(filas);
  hoja['!cols'] = [12, 16, 44, 22, 14, 16, 12, 12, 14, 16, 62].map((wch) => ({ wch }));
  hoja['!autofilter'] = { ref: `A1:K${filas.length}` };
  XLSX.utils.book_append_sheet(libro, hoja, 'Productos');
  const ayuda = XLSX.utils.aoa_to_sheet([
    ['Cómo actualizar tus productos'], [''],
    ['1. En "Se vende por" escribe Unidad, Libra o Kilo. Con Libra o Kilo el producto se pesa en la báscula.'],
    ['2. El precio, el costo y el stock de cada fila van en esa medida: si escribes Libra, el precio es el de una libra (500 g).'],
    ['3. En "Stock" escribe el peso o las unidades que tienes hoy. Si lo dejas vacío, el stock no cambia.'],
    ['4. "Revisar" trae sugerencias por el nombre del producto: confírmalas antes de subir el archivo.'],
    ['5. No cambies la columna ID: con ella se actualiza el producto en vez de repetirse. En un producto nuevo déjala vacía.'],
    ['6. Guarda el archivo y súbelo en el mismo lugar donde lo descargaste (Importar).'],
  ]);
  ayuda['!cols'] = [{ wch: 120 }];
  XLSX.utils.book_append_sheet(libro, ayuda, 'Instrucciones');
  XLSX.writeFile(libro, 'Mis productos.xlsx');
}

/**
 * Lo escrito en el archivo, como se guarda: lo que va por peso queda por
 * kilo (la caja cobra por kilo), aunque el negocio lo escriba por libra.
 */
export function datosParaGuardar(datos: FilaImportada['datos'], eraPorPeso = false): Record<string, unknown> {
  const { id_codec: _id, se_vende_por, ...resto } = datos;
  const limpio: Record<string, unknown> = Object.fromEntries(Object.entries(resto).filter(([, v]) => v !== undefined && v !== ''));
  if (se_vende_por === 'Libra' || se_vende_por === 'Kilo') {
    const f = se_vende_por === 'Libra' ? KILOS_POR_LIBRA : 1;
    for (const c of ['precio_venta', 'costo']) if (typeof limpio[c] === 'number') limpio[c] = r3((limpio[c] as number) / f);
    for (const c of ['stock', 'stock_minimo']) if (typeof limpio[c] === 'number') limpio[c] = r3((limpio[c] as number) * f);
    limpio.tipo_producto = 'granel';
    limpio.unidad = se_vende_por === 'Libra' ? 'libra' : 'kilo';
  } else if (se_vende_por === 'Unidad' && eraPorPeso) {
    limpio.tipo_producto = 'fisico';
    limpio.unidad = 'unidad';
  }
  return limpio;
}

/** Sin el "remote-" que le pone la caja a lo que baja de la nube. */
const idLimpio = (v: unknown) => String(v ?? '').replace(/^remote-/, '');
const ID_PERDIDO = 'el producto de ese ID ya no existe; para crearlo de nuevo borra el ID de esa fila';

/**
 * Aplica el archivo a los productos guardados en la caja (pos-productos).
 * La nube los recibe en la siguiente sincronización.
 */
export function aplicarPlantillaEnCaja(productos: any[], filas: FilaImportada[], tipoNegocio?: string): { productos: any[]; nuevos: number; actualizados: number; errores: string[] } {
  const lista = [...productos];
  const porId = new Map<string, number>();
  const porCodigo = new Map<string, number>();
  lista.forEach((p, i) => {
    porId.set(idLimpio(p.id), i);
    if (p.supabaseId) porId.set(String(p.supabaseId), i);
    if (p.codigo && !porCodigo.has(String(p.codigo))) porCodigo.set(String(p.codigo), i);
  });
  const errores: string[] = [];
  let nuevos = 0; let actualizados = 0;
  for (const f of filas) {
    if (f.errores.length > 0) continue;
    const id = idLimpio(f.datos.id_codec);
    const codigo = String(f.datos.codigo_barras || '');
    const i = (id ? porId.get(id) : undefined) ?? (codigo ? porCodigo.get(codigo) : undefined);
    if (i === undefined && id) { errores.push(`Fila ${f.fila}: ${ID_PERDIDO}`); continue; }
    const previo = i === undefined ? null : lista[i];
    const otro = codigo ? porCodigo.get(codigo) : undefined;
    if (previo && otro !== undefined && otro !== i) { errores.push(`Fila ${f.fila}: el código ${codigo} ya lo tiene «${lista[otro].nombre}»`); continue; }
    const d = datosParaGuardar(f.datos, !!previo?.pesable || previo?.tipoProducto === 'granel') as any;
    const cambios: any = {
      ...(d.codigo_barras !== undefined && { codigo: d.codigo_barras }),
      ...(d.nombre !== undefined && { nombre: d.nombre }),
      ...(d.categoria !== undefined && { categoria: d.categoria }),
      ...(d.precio_venta !== undefined && { precio: d.precio_venta }),
      ...(d.costo !== undefined && { costo: d.costo }),
      ...(d.stock !== undefined && { stock: d.stock }),
      ...(d.stock_minimo !== undefined && { minStock: d.stock_minimo, stockMinimo: d.stock_minimo }),
      ...(d.iva !== undefined && { aplicaIVA: Number(d.iva) > 0 }),
      ...(d.unidad !== undefined && { unidad: d.unidad }),
      ...(d.marca !== undefined && { marca: d.marca }),
      ...(d.fecha_vencimiento !== undefined && { fechaVencimiento: d.fecha_vencimiento }),
      ...(d.talla !== undefined && { talla: d.talla }),
      ...(d.color !== undefined && { color: d.color }),
      ...(d.tipo_producto !== undefined && { tipoProducto: d.tipo_producto, pesable: d.tipo_producto === 'granel' }),
    };
    if (previo) { lista[i!] = { ...previo, ...cambios }; if (codigo) porCodigo.set(codigo, i!); actualizados++; }
    else {
      lista.push({
        id: `${Date.now()}-${f.fila}-${Math.random().toString(36).slice(2, 9)}`, codigo: '', categoria: 'General', costo: 0, stock: 0,
        minStock: 0, aplicaIVA: false, tipoNegocio, ...cambios,
      });
      if (codigo) porCodigo.set(codigo, lista.length - 1);
      nuevos++;
    }
  }
  return { productos: lista, nuevos, actualizados, errores };
}

// ── Lectura y validación ───────────────────────────────────────────────────

export interface FilaImportada {
  fila: number;                       // número de fila en el archivo (para el usuario)
  datos: Partial<Record<Campo, string | number | null>>;
  errores: string[];
  avisos: string[];
}

export interface ArchivoLeido {
  filas: FilaImportada[];
  columnasReconocidas: Campo[];
  columnasIgnoradas: string[];
}

/** Número en formato colombiano o de Excel: "$ 12.500", "12.500,50", "12,500.50", 12500. */
export function leerNumero(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let t = String(v).replace(/[^\d.,-]/g, '');
  if (!t || t === '-') return null;
  const ultimaComa = t.lastIndexOf(',');
  const ultimoPunto = t.lastIndexOf('.');
  if (ultimaComa > -1 && ultimoPunto > -1) {
    t = ultimaComa > ultimoPunto ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  } else if (ultimaComa > -1) {
    t = /,\d{1,2}$/.test(t) ? t.replace(',', '.') : t.replace(/,/g, '');
  } else if (ultimoPunto > -1 && !/\.\d{1,2}$/.test(t)) {
    t = t.replace(/\./g, ''); // 12.500 es doce mil quinientos
  }
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

function leerFecha(v: unknown): string | null {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  if (typeof v === 'number') {
    const d = XLSX.SSF.parse_date_code(v);
    return d ? `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}` : null;
  }
  const t = String(v).trim();
  let m = t.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = t.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (m) return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
}

function reconocerColumna(encabezado: unknown): Campo | null {
  const t = normalizar(encabezado).replace(/\*/g, '').trim();
  if (!t) return null;
  for (const c of TODAS_LAS_COLUMNAS) {
    if (normalizar(c.encabezado).replace(/\*/g, '').trim() === t || c.sinonimos.some((s) => normalizar(s) === t)) return c.campo;
  }
  // Coincidencias parciales comunes ("Precio venta unidad", "Código de barras EAN13"...)
  if (t.includes('precio') && (t.includes('venta') || t.includes('public'))) return 'precio_venta';
  if (t.includes('costo') || (t.includes('precio') && t.includes('compra'))) return 'costo';
  if (t.includes('codigo') || t.includes('barra')) return 'codigo_barras';
  if (t.includes('minim')) return 'stock_minimo';
  if (t.includes('vencim')) return 'fecha_vencimiento';
  return null;
}

/** Lee un .xlsx, .xls o .csv (con ; o ,) y revisa cada fila. */
export async function leerArchivoProductos(archivo: File): Promise<ArchivoLeido> {
  const esTexto = /\.(csv|txt)$/i.test(archivo.name);
  let libro: XLSX.WorkBook;
  if (esTexto) {
    const texto = (await archivo.text()).replace(/^﻿/, '');
    const primera = texto.split(/\r?\n/, 1)[0] || '';
    const separador = (primera.match(/;/g) || []).length >= (primera.match(/,/g) || []).length ? ';' : ',';
    libro = XLSX.read(texto, { type: 'string', FS: separador, raw: true });
  } else {
    libro = XLSX.read(await archivo.arrayBuffer(), { type: 'array', cellDates: true });
  }
  const hoja = libro.Sheets['Productos'] || libro.Sheets[libro.SheetNames[0]];
  const matriz = XLSX.utils.sheet_to_json<unknown[]>(hoja, { header: 1, blankrows: false, defval: '' });
  if (matriz.length === 0) throw new Error('El archivo está vacío');

  // El encabezado es la primera fila que reconoce al menos el nombre.
  let filaEncabezado = matriz.findIndex((f) => (f as unknown[]).some((c) => reconocerColumna(c) === 'nombre'));
  if (filaEncabezado < 0) throw new Error('No se encontró la columna "Nombre". Usa la plantilla o pon los nombres de las columnas en la primera fila.');
  const encabezados = matriz[filaEncabezado] as unknown[];
  const mapa = new Map<number, Campo>();
  const ignoradas: string[] = [];
  encabezados.forEach((e, i) => {
    const campo = reconocerColumna(e);
    if (campo && ![...mapa.values()].includes(campo)) mapa.set(i, campo);
    else if (String(e ?? '').trim()) ignoradas.push(String(e).trim());
  });
  if (![...mapa.values()].includes('precio_venta')) throw new Error('No se encontró la columna "Precio de venta".');

  const filas: FilaImportada[] = [];
  const codigosVistos = new Map<string, number>();
  const idsVistos = new Map<string, number>();
  for (let i = filaEncabezado + 1; i < matriz.length; i++) {
    const celdas = matriz[i] as unknown[];
    if (!celdas.some((c) => String(c ?? '').trim() !== '')) continue;
    const datos: FilaImportada['datos'] = {};
    const errores: string[] = [];
    const avisos: string[] = [];
    mapa.forEach((campo, col) => {
      const v = celdas[col];
      const vacio = v === null || v === undefined || String(v).trim() === '';
      if (vacio) return;
      if (['precio_venta', 'costo', 'stock', 'stock_minimo', 'iva'].includes(campo)) {
        const n = leerNumero(v);
        if (n === null) errores.push(`"${v}" no es un número válido en ${COLUMNAS.find((c) => c.campo === campo)!.encabezado}`);
        else datos[campo] = n;
      } else if (campo === 'se_vende_por') {
        const venta = leerSeVendePor(v);
        if (!venta) errores.push(`"${v}" no sirve en Se vende por: escribe Unidad, Libra o Kilo`);
        else datos.se_vende_por = venta;
      } else if (campo === 'fecha_vencimiento') {
        const f = leerFecha(v);
        if (!f) avisos.push(`Fecha "${v}" no reconocida: se deja vacía`);
        else datos[campo] = f;
      } else {
        datos[campo] = String(v).trim();
      }
    });
    if (!datos.nombre) errores.push('Falta el nombre');
    if (datos.precio_venta === undefined) errores.push('Falta el precio de venta');
    else if (Number(datos.precio_venta) < 0) errores.push('El precio no puede ser negativo');
    if (datos.iva !== undefined && ![0, 5, 19].includes(Number(datos.iva))) avisos.push(`IVA ${datos.iva}% poco común (normalmente 0, 5 o 19)`);
    if (datos.costo !== undefined && datos.precio_venta !== undefined && Number(datos.costo) > Number(datos.precio_venta)) avisos.push('El costo es mayor que el precio de venta');
    const codigo = datos.codigo_barras ? String(datos.codigo_barras) : '';
    if (codigo) {
      const repetida = codigosVistos.get(codigo);
      if (repetida) errores.push(`Código repetido en el archivo (también en la fila ${repetida})`);
      else codigosVistos.set(codigo, i + 1);
    } else if (!datos.id_codec) {
      avisos.push('Sin código: se crea como producto nuevo');
    }
    if (datos.id_codec) {
      const repetida = idsVistos.get(String(datos.id_codec));
      if (repetida) errores.push(`ID repetido en el archivo (también en la fila ${repetida})`);
      else idsVistos.set(String(datos.id_codec), i + 1);
    }
    filas.push({ fila: i + 1, datos, errores, avisos });
  }
  return { filas, columnasReconocidas: [...mapa.values()], columnasIgnoradas: ignoradas };
}

// ── Carga a la nube ────────────────────────────────────────────────────────

export interface ResultadoImportacion { nuevos: number; actualizados: number; omitidos: number; errores: string[] }

/**
 * Carga las filas sin errores. Los códigos que ya existen se actualizan (solo
 * con las columnas que traiga el archivo; una celda vacía no borra el dato) o
 * se omiten, según `actualizarExistentes`. Lotes de 500.
 */
export async function importarProductos(
  clienteId: string,
  empleadoId: string | null,
  filas: FilaImportada[],
  opciones: { actualizarExistentes: boolean; usuario?: string },
  progreso?: (hechas: number, total: number) => void,
): Promise<ResultadoImportacion> {
  const client = getSupabaseClient();
  if (!client) throw new Error('No hay conexión con la nube');
  const validas = filas.filter((f) => f.errores.length === 0);
  const resultado: ResultadoImportacion = { nuevos: 0, actualizados: 0, omitidos: 0, errores: [] };
  const LOTE = 500;
  const ahora = new Date().toISOString();
  // Con inventario por sedes en la nube el stock de los existentes se carga por conteo (ver abajo).
  const { data: cfgSedes } = await client.rpc('obtener_config_multitienda');
  const stockPorConteo = !!(cfgSedes as any)?.nube;

  // Constancia para Inventario › Reporte de entradas: solo lo que aumentó.
  const anotarEntradas = (guardadas: Record<string, unknown>[], stockPrevio: (f: Record<string, unknown>) => number) =>
    registrarEntradas(guardadas.filter((f) => f.tipo_producto !== 'servicio').map((f) => ({
      productoRef: f.id ? String(f.id) : undefined, codigo: f.codigo_barras ? String(f.codigo_barras) : undefined, producto: String(f.nombre || ''),
      cantidad: (Number(f.stock) || 0) - stockPrevio(f), costo: Number(f.costo) || undefined,
      unidad: f.tipo_producto === 'granel' ? 'kg' : f.unidad ? String(f.unidad) : undefined,
    })), { origen: 'importacion', clienteId, usuario: opciones.usuario });

  for (let i = 0; i < validas.length; i += LOTE) {
    const lote = validas.slice(i, i + LOTE);
    const codigos = lote.map((f) => String(f.datos.codigo_barras || '')).filter(Boolean);
    const existentes = new Map<string, Record<string, unknown>>();
    if (codigos.length > 0) {
      const { data, error } = await client.from('productos').select('*').eq('cliente_id', clienteId).in('codigo_barras', codigos);
      if (error) throw new Error(error.message);
      // Si un código está repetido (un producto activo y otro viejo eliminado que se conserva
      // por las ventas), se actualiza el activo; revivir el viejo dejaba el producto duplicado.
      (data || []).forEach((p: any) => {
        if (!p.codigo_barras) return;
        const ya = existentes.get(p.codigo_barras) as any;
        if (!ya || (ya.activo === false && p.activo !== false)) existentes.set(p.codigo_barras, p);
      });
    }

    // Plantilla con los productos cargados: cada fila trae su ID (de la nube o el de la caja).
    const porIdArchivo = new Map<string, Record<string, unknown>>();
    const ids = lote.map((f) => idLimpio(f.datos.id_codec)).filter(Boolean);
    const esUuid = (x: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
    for (const [columna, valores] of [['id', ids.filter(esUuid)], ['local_id', ids]] as const) {
      for (let k = 0; k < valores.length; k += 100) {
        const { data, error } = await client.from('productos').select('*').eq('cliente_id', clienteId).in(columna, valores.slice(k, k + 100));
        if (error) throw new Error(error.message);
        (data || []).forEach((p: any) => { if (!porIdArchivo.has(String(p[columna]))) porIdArchivo.set(String(p[columna]), p); });
      }
    }

    const existentesPorId = new Map([...existentes.values(), ...porIdArchivo.values()].map((p: any) => [String(p.id), p]));
    const nuevos: Record<string, unknown>[] = [];
    const cambios: Record<string, unknown>[] = [];
    for (const f of lote) {
      const id = idLimpio(f.datos.id_codec);
      const porCodigo = f.datos.codigo_barras ? existentes.get(String(f.datos.codigo_barras)) : undefined;
      const previo = (id ? porIdArchivo.get(id) : undefined) ?? porCodigo;
      if (id && !previo) { resultado.omitidos++; resultado.errores.push(`Fila ${f.fila}: ${ID_PERDIDO}`); continue; }
      if (previo && porCodigo && porCodigo.id !== previo.id && porCodigo.activo !== false) {
        resultado.omitidos++; resultado.errores.push(`Fila ${f.fila}: el código ${f.datos.codigo_barras} ya lo tiene «${porCodigo.nombre}»`); continue;
      }
      if (previo && cambios.some((c) => c.id === previo.id)) {
        resultado.omitidos++; resultado.errores.push(`Fila ${f.fila}: ese producto ya está en otra fila del archivo`); continue;
      }
      const datos = datosParaGuardar(f.datos, (previo as any)?.tipo_producto === 'granel');
      if (previo) {
        if (!opciones.actualizarExistentes) { resultado.omitidos++; continue; }
        // Fila completa (lo que había más lo que trae el archivo) para que el lote tenga las mismas columnas.
        const { id, cliente_id, ...resto } = previo as any;
        cambios.push({ ...resto, ...datos, id, cliente_id, activo: true, updated_at: ahora, updated_by: empleadoId });
      } else {
        nuevos.push({
          cliente_id: clienteId, nombre: '', codigo_barras: null, categoria: null, precio_venta: 0, costo: 0, stock: 0,
          stock_minimo: null, iva: 0, unidad: 'unidad', marca: null, proveedor: null, fecha_vencimiento: null,
          descripcion: null, talla: null, color: null, tipo_producto: null, activo: true, updated_by: empleadoId,
          ...datos,
        });
      }
    }

    if (nuevos.length > 0) {
      const { error } = await client.from('productos').insert(nuevos);
      if (error) resultado.errores.push(`Filas ${lote[0].fila} a ${lote[lote.length - 1].fila}: ${error.message}`);
      else {
        resultado.nuevos += nuevos.length;
        anotarEntradas(nuevos, () => 0);
      }
    }
    if (cambios.length > 0) {
      // El stock de los que ya existen va aparte, como conteo («lo que tienes hoy») y con
      // constancia en el kardex. Escrito directo, la nube lo ignora en los negocios con
      // inventario por sedes para que una caja vieja no pueda pisarlo.
      const conteos = cambios
        .filter((c) => typeof c.stock === 'number' && c.stock !== (existentesPorId.get(String(c.id)) as any)?.stock)
        .map((c) => ({ producto_id: c.id, cantidad: c.stock }));
      const { error } = await client.from('productos').upsert(cambios, { onConflict: 'id' });
      if (error) resultado.errores.push(`Actualizando filas ${lote[0].fila} a ${lote[lote.length - 1].fila}: ${error.message}`);
      else {
        resultado.actualizados += cambios.length;
        anotarEntradas(cambios, (c) => Number((existentesPorId.get(String(c.id)) as any)?.stock) || 0);
        if (stockPorConteo && conteos.length > 0) {
          const { error: e } = await client.rpc('cargar_stock_sede', { p_tienda: 'tienda_principal', p_items: conteos, p_modo: 'fijar' });
          if (e) resultado.errores.push(`Stock de las filas ${lote[0].fila} a ${lote[lote.length - 1].fila}: ${e.message}`);
        }
      }
    }
    progreso?.(Math.min(i + LOTE, validas.length), validas.length);
  }
  return resultado;
}
