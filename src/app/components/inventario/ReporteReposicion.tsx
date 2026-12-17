/**
 * Inventario › Qué reponer: lo agotado y lo que se está acabando según lo que
 * de verdad se vende, con el pedido sugerido y su costo. Se descarga en Excel
 * para mandárselo al proveedor. La misma pantalla en la caja y la web.
 */
import { useEffect, useMemo, useState } from 'react';
import { FileSpreadsheet, Loader2, PackageCheck, Search } from 'lucide-react';
import { toast } from 'sonner';
import {
  calcularReposicion, NOMBRE_ESTADO_REPOSICION, type EstadoReposicion, type ProductoReposicion,
} from '../../lib/reposicionInventario';

export interface DatosReposicion {
  productos: ProductoReposicion[];
  ventas: Array<{ productoId?: string | null; nombre?: string; cantidad: number }>;
}

interface Props {
  oscuro: boolean;
  /** Productos con su stock y lo vendido desde esa fecha. */
  cargar: (desde: Date) => Promise<DatosReposicion>;
}

const num = (n: number) => n.toLocaleString('es-CO', { maximumFractionDigits: 1 });
const pesos = (n: number) => `$${Math.round(n).toLocaleString('es-CO')}`;
const normalizar = (t: string) => t.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').trim();
const COLOR: Record<EstadoReposicion, string> = {
  agotado: 'bg-red-600 text-[#fff]', por_agotarse: 'bg-amber-500 text-slate-950',
  suficiente: 'bg-emerald-600 text-[#fff]', sin_movimiento: 'bg-slate-500 text-[#fff]',
};
const MAXIMO_EN_PANTALLA = 300;

export function ReporteReposicion({ oscuro, cargar }: Props) {
  const [diasVentas, setDiasVentas] = useState(30);
  const [diasCubrir, setDiasCubrir] = useState(15);
  const [estado, setEstado] = useState<EstadoReposicion | 'pedir' | ''>('pedir');
  const [texto, setTexto] = useState('');
  const [datos, setDatos] = useState<DatosReposicion | null>(null);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    let vigente = true;
    setCargando(true);
    const desde = new Date();
    desde.setDate(desde.getDate() - diasVentas);
    cargar(desde)
      .then((d) => { if (vigente) setDatos(d); })
      .catch((e) => { if (vigente) toast.error('No se pudo calcular qué reponer', { description: (e as Error).message }); })
      .finally(() => { if (vigente) setCargando(false); });
    return () => { vigente = false; };
  }, [cargar, diasVentas]);

  const filas = useMemo(() => {
    if (!datos) return [];
    // Ventas viejas sin el id del producto: se reconocen por el nombre.
    const conocidos = new Set(datos.productos.map((p) => p.id));
    const porNombre = new Map(datos.productos.map((p) => [normalizar(p.nombre), p.id]));
    const vendido = new Map<string, number>();
    for (const v of datos.ventas) {
      const id = v.productoId && conocidos.has(v.productoId) ? v.productoId : porNombre.get(normalizar(v.nombre || ''));
      if (id) vendido.set(id, (vendido.get(id) || 0) + (Number(v.cantidad) || 0));
    }
    return calcularReposicion(datos.productos, vendido, { diasVentas, diasCubrir });
  }, [datos, diasVentas, diasCubrir]);

  const visibles = useMemo(() => {
    const q = normalizar(texto);
    return filas.filter((f) => (estado === '' || (estado === 'pedir' ? f.sugerido > 0 : f.estado === estado))
      && (!q || [f.nombre, f.codigo, f.categoria].some((v) => v && normalizar(v).includes(q))));
  }, [filas, estado, texto]);

  const cuenta = (e: EstadoReposicion) => filas.filter((f) => f.estado === e).length;
  const costoPedido = visibles.reduce((s, f) => s + f.costoPedido, 0);
  const quieto = filas.filter((f) => f.estado === 'sin_movimiento').reduce((s, f) => s + f.stock * (f.costo || 0), 0);

  const exportar = async () => {
    try {
      const XLSX = await import('xlsx');
      const hoja = XLSX.utils.aoa_to_sheet([
        ['Qué reponer'],
        [`Ventas de los últimos ${diasVentas} días, pedido para cubrir ${diasCubrir} días`],
        [],
        ['Código', 'Producto', 'Categoría', 'Estado', 'Vendido', 'Stock', 'Alcanza (días)', 'Pedir', 'Costo c/u', 'Costo del pedido'],
        ...visibles.map((f) => [f.codigo || '', f.nombre, f.categoria || '', NOMBRE_ESTADO_REPOSICION[f.estado], f.vendido, f.stock,
          f.diasRestantes === null ? '' : Math.floor(f.diasRestantes), f.sugerido, f.costo || '', f.costoPedido || '']),
      ]);
      hoja['!cols'] = [16, 38, 20, 13, 10, 10, 13, 10, 12, 16].map((wch) => ({ wch }));
      const libro = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(libro, hoja, 'Pedido');
      XLSX.writeFile(libro, 'que-reponer.xlsx');
    } catch (e) {
      toast.error('No se pudo generar el Excel', { description: (e as Error).message });
    }
  };

  const caja = oscuro ? 'bg-slate-900/70 border-slate-700' : 'bg-white border-gray-200';
  const campo = `h-11 px-3 rounded-xl border text-sm ${oscuro ? 'bg-slate-950 border-slate-700 text-white' : 'bg-white border-gray-300 text-gray-900'}`;
  const suave = oscuro ? 'text-slate-400' : 'text-gray-500';
  const fuerte = oscuro ? 'text-white' : 'text-gray-900';

  return (
    <div className="space-y-4">
      <div className={`rounded-2xl border p-4 flex flex-wrap items-end gap-3 ${caja}`}>
        <label className="space-y-1"><span className={`block text-xs ${suave}`}>Según las ventas de</span>
          <select value={diasVentas} onChange={(e) => setDiasVentas(Number(e.target.value))} className={campo}>
            {[7, 15, 30, 60].map((d) => <option key={d} value={d}>Últimos {d} días</option>)}
          </select></label>
        <label className="space-y-1"><span className={`block text-xs ${suave}`}>Pedir para cubrir</span>
          <select value={diasCubrir} onChange={(e) => setDiasCubrir(Number(e.target.value))} className={campo}>
            {[7, 15, 30].map((d) => <option key={d} value={d}>{d} días</option>)}
          </select></label>
        <label className="space-y-1"><span className={`block text-xs ${suave}`}>Mostrar</span>
          <select value={estado} onChange={(e) => setEstado(e.target.value as typeof estado)} className={campo}>
            <option value="pedir">Solo lo que hay que pedir</option>
            <option value="">Todos</option>
            {Object.entries(NOMBRE_ESTADO_REPOSICION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select></label>
        <label className="space-y-1 flex-1 min-w-[180px]"><span className={`block text-xs ${suave}`}>Producto, código o categoría</span>
          <span className="relative block">
            <Search className={`w-4 h-4 absolute left-3 top-3.5 ${suave}`} />
            <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar..." className={`${campo} w-full pl-9`} />
          </span></label>
        <button type="button" onClick={() => void exportar()} disabled={cargando || visibles.length === 0}
          className="h-11 px-4 rounded-xl text-sm font-bold inline-flex items-center gap-2 disabled:opacity-40 bg-emerald-600 text-[#fff]">
          <FileSpreadsheet className="w-4 h-4" /> Excel del pedido
        </button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          ['Agotados que se venden', num(cuenta('agotado'))],
          ['Por agotarse en 7 días', num(cuenta('por_agotarse'))],
          ['Costo del pedido sugerido', pesos(costoPedido)],
          ['Dinero quieto sin ventas', pesos(quieto)],
        ].map(([t, v]) => (
          <div key={t} className={`rounded-2xl border p-3 ${caja}`}>
            <p className={`text-xs ${suave}`}>{t}</p>
            <p className={`text-lg font-black ${fuerte}`}>{v}</p>
          </div>
        ))}
      </div>

      <div className={`rounded-2xl border overflow-x-auto ${caja}`}>
        {cargando ? (
          <div className="py-14 flex justify-center"><Loader2 className={`w-6 h-6 animate-spin ${suave}`} /></div>
        ) : visibles.length === 0 ? (
          <div className="py-14 text-center">
            <PackageCheck className={`w-9 h-9 mx-auto mb-2 ${suave}`} />
            <p className={`text-sm font-semibold ${suave}`}>No hay productos para mostrar aquí</p>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs">
                {['Producto', 'Estado', 'Vendido', 'Stock', 'Alcanza', 'Pedir', 'Costo'].map((t, i) => (
                  <th key={t} className={`px-3 py-2.5 font-semibold whitespace-nowrap ${suave} ${i > 1 ? 'text-right' : ''}`}>{t}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibles.slice(0, MAXIMO_EN_PANTALLA).map((f) => (
                <tr key={f.id} className={`border-t ${oscuro ? 'border-slate-800' : 'border-gray-100'}`}>
                  <td className={`px-3 py-2 min-w-[180px] font-semibold ${fuerte}`}>{f.nombre}{f.codigo && <span className={`block text-xs font-normal ${suave}`}>{f.codigo}</span>}</td>
                  <td className="px-3 py-2"><span className={`px-2 py-0.5 rounded-full text-xs font-bold whitespace-nowrap ${COLOR[f.estado]}`}>{NOMBRE_ESTADO_REPOSICION[f.estado]}</span></td>
                  <td className={`px-3 py-2 text-right ${fuerte}`}>{num(f.vendido)}</td>
                  <td className={`px-3 py-2 text-right ${fuerte}`}>{num(f.stock)}</td>
                  <td className={`px-3 py-2 text-right whitespace-nowrap ${suave}`}>{f.diasRestantes === null ? '' : `${Math.floor(f.diasRestantes)} días`}</td>
                  <td className="px-3 py-2 text-right font-black text-emerald-500">{f.sugerido ? num(f.sugerido) : ''}{f.sugerido && f.porPeso ? ' kg' : ''}</td>
                  <td className={`px-3 py-2 text-right whitespace-nowrap ${suave}`}>{f.costoPedido ? pesos(f.costoPedido) : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {visibles.length > MAXIMO_EN_PANTALLA && (
          <p className={`px-3 py-3 text-xs ${suave}`}>Se muestran {MAXIMO_EN_PANTALLA} de {num(visibles.length)}. El Excel los trae todos.</p>
        )}
      </div>
    </div>
  );
}
