/**
 * Inventario › Reporte de entradas: qué producto entró, qué día, a qué hora,
 * cuánto y quién lo ingresó, para un día o un rango de fechas. Se descarga en
 * Excel o PDF. La misma pantalla en la caja, la web y el celular.
 */
import { useEffect, useMemo, useState } from 'react';
import { ClipboardList, FileSpreadsheet, FileText, Loader2, RefreshCw, Search } from 'lucide-react';
import { toast } from 'sonner';
import { extremosEntradas, listarEntradas, NOMBRE_ORIGEN, type EntradaInventario, type OrigenEntrada } from '../../lib/entradasInventario';

interface Props {
  oscuro: boolean;
  clienteId?: string | null;
  /** Vacío = todas las sedes. */
  tiendaId?: string | null;
  nombreTienda?: (id: string) => string;
}

const dia = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const haceDias = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return dia(d); };
const fechaCorta = (iso: string) => new Date(iso).toLocaleDateString('es-CO', { day: '2-digit', month: '2-digit', year: 'numeric' });
const hora = (iso: string) => new Date(iso).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', hour12: true });
const diaCorto = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const num = (n: number) => n.toLocaleString('es-CO', { maximumFractionDigits: 3 });
const pesos = (n: number) => `$${Math.round(n).toLocaleString('es-CO')}`;
const normalizar = (t: string) => t.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
const MAXIMO_EN_PANTALLA = 500;

export function ReporteEntradas({ oscuro, clienteId, tiendaId, nombreTienda = (id) => id }: Props) {
  const [desde, setDesde] = useState(dia(new Date()));
  const [hasta, setHasta] = useState(dia(new Date()));
  const [texto, setTexto] = useState('');
  const [origen, setOrigen] = useState<OrigenEntrada | ''>('');
  const [filas, setFilas] = useState<EntradaInventario[]>([]);
  const [soloEsteEquipo, setSoloEsteEquipo] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [recarga, setRecarga] = useState(0);
  const [extremos, setExtremos] = useState<{ primera: string; ultima: string } | null>(null);

  useEffect(() => {
    let vigente = true;
    extremosEntradas({ clienteId, tiendaId }).then((r) => { if (vigente) setExtremos(r); }, () => undefined);
    return () => { vigente = false; };
  }, [clienteId, tiendaId, recarga]);

  useEffect(() => {
    if (!desde || !hasta || desde > hasta) { setFilas([]); return; }
    let vigente = true;
    setCargando(true);
    listarEntradas({ desde, hasta, clienteId, tiendaId })
      .then((r) => { if (vigente) { setFilas(r.filas); setSoloEsteEquipo(r.soloEsteEquipo); } })
      .catch((e) => { if (vigente) toast.error('No se pudo cargar el reporte', { description: (e as Error).message }); })
      .finally(() => { if (vigente) setCargando(false); });
    return () => { vigente = false; };
  }, [desde, hasta, clienteId, tiendaId, recarga]);

  const visibles = useMemo(() => {
    const q = normalizar(texto.trim());
    return filas.filter((f) => (!origen || f.origen === origen)
      && (!q || [f.producto, f.codigo, f.proveedor, f.factura, f.usuario].some((v) => v && normalizar(v).includes(q))));
  }, [filas, texto, origen]);

  const variasSedes = new Set(visibles.map((f) => f.tiendaId)).size > 1;
  const productos = new Set(visibles.map((f) => f.producto)).size;
  const unidades = visibles.filter((f) => f.unidad !== 'kg').reduce((s, f) => s + f.cantidad, 0);
  const kilos = visibles.filter((f) => f.unidad === 'kg').reduce((s, f) => s + f.cantidad, 0);
  const valor = visibles.reduce((s, f) => s + f.cantidad * (f.costo || 0), 0);
  const rango = desde === hasta ? diaCorto(desde) : `${diaCorto(desde)} al ${diaCorto(hasta)}`;
  const archivo = `entradas-inventario-${desde}${desde === hasta ? '' : `-a-${hasta}`}`;
  const generado = () => { const a = new Date().toISOString(); return `Generado: ${fechaCorta(a)} ${hora(a)}`; };

  const exportarExcel = async () => {
    try {
      const XLSX = await import('xlsx');
      const hoja = XLSX.utils.aoa_to_sheet([
        ['Reporte de entradas de inventario'],
        [`Período: ${rango}`],
        [generado()],
        [],
        ['Fecha', 'Hora', 'Código', 'Producto', 'Cantidad', 'Unidad', 'Costo c/u', 'Costo total', 'Tipo', 'Proveedor', 'Factura', 'Ingresó', ...(variasSedes ? ['Sede'] : [])],
        ...visibles.map((f) => [
          fechaCorta(f.ingresadoEn), hora(f.ingresadoEn), f.codigo || '', f.producto, f.cantidad, f.unidad || 'unidad', f.costo ?? '', f.costo ? f.cantidad * f.costo : '',
          NOMBRE_ORIGEN[f.origen], f.proveedor || '', f.factura || '', f.usuario || '', ...(variasSedes ? [nombreTienda(f.tiendaId)] : []),
        ]),
      ]);
      hoja['!cols'] = [12, 11, 16, 38, 10, 9, 12, 13, 22, 24, 14, 24, 18].map((wch) => ({ wch }));
      const libro = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(libro, hoja, 'Entradas');
      XLSX.writeFile(libro, `${archivo}.xlsx`);
    } catch (e) {
      toast.error('No se pudo generar el Excel', { description: (e as Error).message });
    }
  };

  const exportarPdf = async () => {
    try {
      const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
      const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'letter' });
      pdf.setFont('helvetica', 'bold').setFontSize(14).text('Reporte de entradas de inventario', 12, 14);
      pdf.setFont('helvetica', 'normal').setFontSize(9);
      pdf.text(`Período: ${rango} · ${generado()}`, 12, 20);
      pdf.text(`${visibles.length} registros · ${productos} productos · ${num(unidades)} unidades${kilos ? ` · ${num(kilos)} kg` : ''}${valor ? ` · Costo ${pesos(valor)}` : ''}`, 12, 25);
      autoTable(pdf, {
        startY: 29,
        margin: { left: 12, right: 12 },
        head: [['Fecha', 'Hora', 'Código', 'Producto', 'Cantidad', 'Costo c/u', 'Tipo', 'Proveedor / factura', 'Ingresó', ...(variasSedes ? ['Sede'] : [])]],
        body: visibles.map((f) => [
          fechaCorta(f.ingresadoEn), hora(f.ingresadoEn), f.codigo || '', f.producto, `${num(f.cantidad)}${f.unidad === 'kg' ? ' kg' : ''}`, f.costo ? pesos(f.costo) : '',
          NOMBRE_ORIGEN[f.origen], [f.proveedor, f.factura].filter(Boolean).join(' · '), f.usuario || '', ...(variasSedes ? [nombreTienda(f.tiendaId)] : []),
        ]),
        styles: { fontSize: 8, cellPadding: 1.5 },
        headStyles: { fillColor: [13, 148, 136] },
        columnStyles: { 4: { halign: 'right' }, 5: { halign: 'right' } },
      });
      pdf.save(`${archivo}.pdf`);
    } catch (e) {
      toast.error('No se pudo generar el PDF', { description: (e as Error).message });
    }
  };

  const caja = oscuro ? 'bg-slate-900/70 border-slate-700' : 'bg-white border-gray-200';
  const campo = `h-11 px-3 rounded-xl border text-sm ${oscuro ? 'bg-slate-950 border-slate-700 text-white [color-scheme:dark]' : 'bg-white border-gray-300 text-gray-900'}`;
  const suave = oscuro ? 'text-slate-400' : 'text-gray-500';
  const fuerte = oscuro ? 'text-white' : 'text-gray-900';
  const hoy = dia(new Date());
  const atajos: Array<[string, string, string]> = [
    ['Hoy', hoy, hoy],
    ['Ayer', haceDias(1), haceDias(1)],
    ['Últimos 7 días', haceDias(6), hoy],
    ['Este mes', `${hoy.slice(0, 8)}01`, hoy],
    ...(extremos ? [['Todo', dia(new Date(extremos.primera)), hoy] as [string, string, string]] : []),
  ];
  const verTodo = () => { if (extremos) { setDesde(dia(new Date(extremos.primera))); setHasta(hoy); } setOrigen(''); setTexto(''); };
  const otrosTipos = filas.length - visibles.length;
  const boton = 'h-11 px-4 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-40';

  return (
    <div className="space-y-4">
      <div className={`rounded-2xl border p-4 space-y-3 ${caja}`}>
        <div className="flex flex-wrap gap-2">
          {atajos.map(([nombre, d, h]) => (
            <button key={nombre} type="button" onClick={() => { setDesde(d); setHasta(h); }}
              className={`h-9 px-3 rounded-full text-xs font-bold ${desde === d && hasta === h ? 'bg-teal-600 text-[#fff]' : oscuro ? 'bg-slate-800 text-slate-300' : 'bg-gray-100 text-gray-700'}`}>
              {nombre}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="space-y-1"><span className={`block text-xs ${suave}`}>Desde</span>
            <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className={campo} /></label>
          <label className="space-y-1"><span className={`block text-xs ${suave}`}>Hasta</span>
            <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className={campo} /></label>
          <label className="space-y-1"><span className={`block text-xs ${suave}`}>Tipo</span>
            <select value={origen} onChange={(e) => setOrigen(e.target.value as OrigenEntrada | '')} className={campo}>
              <option value="">Todos</option>
              {Object.entries(NOMBRE_ORIGEN).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select></label>
          <label className="space-y-1 flex-1 min-w-[200px]"><span className={`block text-xs ${suave}`}>Producto, código, proveedor o quién ingresó</span>
            <span className="relative block">
              <Search className={`w-4 h-4 absolute left-3 top-3.5 ${suave}`} />
              <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar..." className={`${campo} w-full pl-9`} />
            </span></label>
          <button type="button" onClick={() => setRecarga((n) => n + 1)} className={`${boton} ${oscuro ? 'bg-slate-800 text-slate-200' : 'bg-gray-100 text-gray-700'}`} aria-label="Actualizar">
            <RefreshCw className={`w-4 h-4 ${cargando ? 'animate-spin' : ''}`} />
          </button>
          <button type="button" onClick={() => void exportarExcel()} disabled={cargando || visibles.length === 0} className={`${boton} bg-emerald-600 text-[#fff]`}><FileSpreadsheet className="w-4 h-4" /> Excel</button>
          <button type="button" onClick={() => void exportarPdf()} disabled={cargando || visibles.length === 0} className={`${boton} bg-rose-600 text-[#fff]`}><FileText className="w-4 h-4" /> PDF</button>
        </div>
        {desde > hasta && <p className="text-xs text-red-500 font-semibold">La fecha inicial es posterior a la final.</p>}
        {soloEsteEquipo && !cargando && <p className="text-xs text-amber-500 font-semibold">Sin conexión con la nube: solo se ve lo ingresado en este equipo.</p>}
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          ['Registros', num(visibles.length)],
          ['Productos distintos', num(productos)],
          ['Cantidad', `${num(unidades)} und${kilos ? ` · ${num(kilos)} kg` : ''}`],
          ['Costo de lo ingresado', valor ? pesos(valor) : 'Sin costo'],
        ].map(([t, v]) => (
          <div key={t} className={`rounded-2xl border p-3 ${caja}`}>
            <p className={`text-xs ${suave}`}>{t}</p>
            <p className={`text-lg font-black ${fuerte}`}>{v}</p>
          </div>
        ))}
      </div>

      <div className={`rounded-2xl border overflow-x-auto ${caja}`}>
        {cargando && filas.length === 0 ? (
          <div className="py-14 flex justify-center"><Loader2 className={`w-6 h-6 animate-spin ${suave}`} /></div>
        ) : visibles.length === 0 ? (
          <div className="py-14 text-center">
            <ClipboardList className={`w-9 h-9 mx-auto mb-2 ${suave}`} />
            <p className={`text-sm font-semibold ${suave}`}>No hay entradas de inventario {filas.length > 0 ? 'con este tipo o búsqueda' : 'en estas fechas'}</p>
            {filas.length > 0 && otrosTipos > 0 ? (
              <p className={`text-xs mt-1 ${suave}`}>En estas fechas hay {num(otrosTipos)} {otrosTipos === 1 ? 'entrada' : 'entradas'} de otro tipo.</p>
            ) : extremos && (
              <p className={`text-xs mt-1 ${suave}`}>Hay entradas desde el {fechaCorta(extremos.primera)}; la última fue el {fechaCorta(extremos.ultima)}.</p>
            )}
            {(filas.length > 0 || extremos) && (
              <button type="button" onClick={verTodo} className="mt-3 h-10 px-4 rounded-xl text-sm font-bold bg-teal-600 text-[#fff]">Ver todo el historial</button>
            )}
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className={`text-left text-xs ${suave}`}>
                {['Fecha', 'Hora', 'Producto', 'Cantidad', 'Costo c/u', 'Tipo', 'Proveedor', 'Ingresó', ...(variasSedes ? ['Sede'] : [])].map((t) => (
                  <th key={t} className={`px-3 py-2.5 font-semibold whitespace-nowrap ${suave} ${t === 'Cantidad' || t === 'Costo c/u' ? 'text-right' : ''}`}>{t}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibles.slice(0, MAXIMO_EN_PANTALLA).map((f) => (
                <tr key={f.id} className={`border-t ${oscuro ? 'border-slate-800' : 'border-gray-100'}`}>
                  <td className={`px-3 py-2 whitespace-nowrap ${fuerte}`}>{fechaCorta(f.ingresadoEn)}</td>
                  <td className={`px-3 py-2 whitespace-nowrap ${suave}`}>{hora(f.ingresadoEn)}</td>
                  <td className={`px-3 py-2 min-w-[180px] font-semibold ${fuerte}`}>{f.producto}{f.codigo && <span className={`block text-xs font-normal ${suave}`}>{f.codigo}</span>}</td>
                  <td className="px-3 py-2 text-right font-black text-emerald-500 whitespace-nowrap">+{num(f.cantidad)}{f.unidad === 'kg' ? ' kg' : ''}</td>
                  <td className={`px-3 py-2 text-right whitespace-nowrap ${suave}`}>{f.costo ? pesos(f.costo) : ''}</td>
                  <td className={`px-3 py-2 whitespace-nowrap ${suave}`}>{NOMBRE_ORIGEN[f.origen]}</td>
                  <td className={`px-3 py-2 ${suave}`}>{[f.proveedor, f.factura && `Fact. ${f.factura}`].filter(Boolean).join(' · ')}</td>
                  <td className={`px-3 py-2 whitespace-nowrap ${fuerte}`}>{f.usuario || 'Sin registrar'}</td>
                  {variasSedes && <td className={`px-3 py-2 whitespace-nowrap ${suave}`}>{nombreTienda(f.tiendaId)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {visibles.length > MAXIMO_EN_PANTALLA && (
          <p className={`px-3 py-3 text-xs ${suave}`}>Se muestran {num(MAXIMO_EN_PANTALLA)} de {num(visibles.length)}. El Excel y el PDF traen todas.</p>
        )}
      </div>
    </div>
  );
}
