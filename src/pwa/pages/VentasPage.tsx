import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Search, Share2, Loader2, Receipt, Eye, RotateCcw, Trash2 } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { Input } from '../../app/components/ui/input';
import { getSupabaseClient } from '../../app/lib/supabase/config';
import { usePwaAuth } from '../contexts/PwaAuthContext';
import { soloAgregar } from '../lib/restriccionesEmpleado';
import { compartirRecibo, obtenerDatosFactura } from '../lib/compartirFactura';
import { ModalVistaFactura } from '../../app/components/factura/ModalVistaFactura';
import { precargarVisorPdf } from '../../app/lib/pdfVista';
import { SucursalFiltro } from '../components/SucursalFiltro';
import { PagosSinVenta } from '../components/PagosSinVenta';
import { EVENTO_PAGOS_SIN_VENTA, guardarPagoPorRegistrar, limpiarPagosSinVenta, type PagoSinVenta } from '../../app/lib/supabase/pagosSinVenta';
import { nombreMedioPago } from '../../app/lib/voz';
import { getSucursalActiva, suscribirSucursalActiva } from '../lib/sucursalActiva';
import { numeroVisibleVenta } from '../../app/lib/numeracionCaja';
import { traerTodo } from '../lib/nubeConsultas';
import { ventaSinPropina } from '../../app/lib/propinas';
import { etiquetaOrigenVenta } from '../../app/lib/origenVenta';
import { agruparDevoluciones, marcaDevolucion, textoMarcaDevolucion, type DevolucionesPorVenta } from '../../app/lib/devolucionesVenta';
import { EmpleadoSelector, ResumenEmpleados, useEmpleadosNube } from '../components/EmpleadoFiltro';
import { FILTRO_TIENDA_PRINCIPAL, claveEmpleado, completarConEmpleados, empleadoEnTienda, filtrarPorEmpleado, resumirPorEmpleado } from '../lib/ventasPorEmpleado';

interface VentaFila {
  id: string;
  numero: number | null;
  local_id: string | null;
  terminal_id: string | null;
  origen: string | null;
  total: number;
  metodo_pago: string | null;
  cajero_nombre: string | null;
  propina: number | null;
  created_at: string;
}

type Periodo = 'hoy' | '7d' | '30d';
const PERIODOS: { id: Periodo; label: string; dias: number }[] = [
  { id: 'hoy', label: 'Hoy', dias: 1 },
  { id: '7d', label: '7 días', dias: 7 },
  { id: '30d', label: '30 días', dias: 30 },
];
const MOSTRAR = 150;

function desdePeriodo(p: Periodo): Date {
  const hoy = new Date();
  const dias = (PERIODOS.find((x) => x.id === p) ?? PERIODOS[0]).dias;
  return new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - (dias - 1));
}

const BADGE_METODO: Record<string, string> = {
  efectivo: 'bg-emerald-500/15 text-emerald-400',
  nequi: 'bg-purple-500/15 text-purple-400',
  daviplata: 'bg-red-500/15 text-red-400',
  tarjeta: 'bg-sky-500/15 text-sky-400',
  transferencia: 'bg-amber-500/15 text-amber-400',
};

const fadeUp = {
  hidden: { opacity: 0, y: 10 },
  show: (i: number) => ({ opacity: 1, y: 0, transition: { delay: Math.min(i, 10) * 0.03, duration: 0.3 } }),
};

export default function VentasPage() {
  const { empleado } = usePwaAuth();
  const esAdmin = !!empleado && ['admin', 'super_usuario'].includes(empleado.rol);
  const [sucursalActiva, setSucursalActivaLocal] = useState(getSucursalActiva());
  useEffect(() => suscribirSucursalActiva(() => setSucursalActivaLocal(getSucursalActiva())), []);
  const tiendaEfectiva = esAdmin ? (sucursalActiva?.id ?? undefined) : (empleado?.tienda_id ?? null);
  const [ventas, setVentas] = useState<VentaFila[]>([]);
  const [busqueda, setBusqueda] = useState('');
  const [pagosSinVenta, setPagosSinVenta] = useState<PagoSinVenta[]>([]);
  const [eliminandoPago, setEliminandoPago] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [devoluciones, setDevoluciones] = useState<DevolucionesPorVenta>(() => agruparDevoluciones([]));
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [compartiendoId, setCompartiendoId] = useState<string | null>(null);
  const [viendo, setViendo] = useState<VentaFila | null>(null);
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [periodo, setPeriodo] = useState<Periodo>(() => {
    const p = params.get('periodo');
    return p === '7d' || p === '30d' ? p : 'hoy';
  });
  const [empleadoSel, setEmpleadoSelState] = useState<string | null>(() => {
    const c = params.get('cajero');
    return c ? claveEmpleado(c) : null;
  });
  const setEmpleadoSel = (clave: string | null) => {
    setEmpleadoSelState(clave);
    const p = new URLSearchParams(params);
    if (clave) p.set('cajero', clave); else p.delete('cajero');
    setParams(p, { replace: true });
  };

  useEffect(() => {
    if (!empleado) return;
    const client = getSupabaseClient();
    if (!client) return;
    setCargando(true);
    setErrorCarga(null);
    let cancelado = false;
    const desde = desdePeriodo(periodo).toISOString();
    // Todo el periodo, no solo las últimas 100: los totales por empleado deben cuadrar.
    traerTodo<VentaFila>((a, b) => {
      let query = client
        .from('ventas')
        .select('id, numero, local_id, terminal_id, origen, total, propina, metodo_pago, cajero_nombre, created_at')
        .eq('cliente_id', empleado.cliente_id)
        .eq('estado', 'completada')
        .gte('created_at', desde);
      if (tiendaEfectiva !== undefined) {
        query = (!tiendaEfectiva || tiendaEfectiva === 'tienda_principal')
          ? query.or(FILTRO_TIENDA_PRINCIPAL)
          // Solo esa sede: las ventas sin tienda son de la principal y metían a sus empleados aquí.
          : query.eq('tienda_id', tiendaEfectiva);
      }
      return query.order('created_at', { ascending: false }).order('id').range(a, b);
    }).then((data) => {
      if (cancelado) return;
      setVentas(data);
      setCargando(false);
    }, (error) => {
      if (cancelado) return;
      console.error('[ventas] Error cargando ventas:', error);
      setVentas([]);
      setErrorCarga('No se pudieron cargar las ventas. Cierra sesión y vuelve a entrar.');
      setCargando(false);
    });
    // Devoluciones del periodo, para marcar en rojo las ventas devueltas. Si falla, la lista sale igual.
    traerTodo<{ venta_id: string | null; numero_factura: string | null; total_devolucion: number }>((a, b) => client
      .from('devoluciones')
      .select('venta_id, numero_factura, total_devolucion')
      .eq('cliente_id', empleado.cliente_id)
      .gte('created_at', desde)
      .order('created_at')
      .range(a, b)).then((data) => {
      if (cancelado) return;
      setDevoluciones(agruparDevoluciones(data.map((d) => ({ ventaId: d.venta_id, numeroFactura: d.numero_factura, total: Number(d.total_devolucion) || 0 }))));
    }, (error) => console.warn('[ventas] Sin devoluciones para marcar:', error));
    return () => { cancelado = true; };
  }, [empleado?.cliente_id, tiendaEfectiva, periodo]);

  const empleadosNube = useEmpleadosNube(empleado?.cliente_id, esAdmin);
  // Tienda primero, empleado después: la lista solo trae a los de la tienda elegida.
  const resumen = useMemo(() => completarConEmpleados(
    resumirPorEmpleado(ventas),
    empleadosNube.filter((e) => empleadoEnTienda(e.tienda_id, tiendaEfectiva)).map((e) => e.nombre),
  ), [ventas, empleadosNube, tiendaEfectiva]);
  const tiendaAnterior = useRef(tiendaEfectiva);
  useEffect(() => {
    if (tiendaAnterior.current === tiendaEfectiva) return;
    tiendaAnterior.current = tiendaEfectiva;
    setEmpleadoSel(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tiendaEfectiva]);
  const delEmpleado = useMemo(() => filtrarPorEmpleado(ventas, empleadoSel), [ventas, empleadoSel]);

  const filtradas = useMemo(() => delEmpleado.filter((v) => {
    if (!busqueda.trim()) return true;
    const q = busqueda.toLowerCase();
    return numeroVisibleVenta(v).toLowerCase().includes(q) || (v.cajero_nombre || '').toLowerCase().includes(q);
  }), [delEmpleado, busqueda]);

  const stats = useMemo(() => {
    const total = filtradas.reduce((a, v) => a + ventaSinPropina(v), 0);
    const propinas = filtradas.reduce((a, v) => a + Math.max(0, Number(v.propina) || 0), 0);
    return { total, propinas, promedio: filtradas.length ? total / filtradas.length : 0, cantidad: filtradas.length };
  }, [filtradas]);

  const handleCompartir = async (v: VentaFila) => {
    if (!empleado || compartiendoId) return;
    setCompartiendoId(v.id);
    const r = await compartirRecibo(empleado.cliente_id, v);
    if (!r.ok) toast.error(r.error || 'No se pudo compartir la factura');
    setCompartiendoId(null);
  };

  const quitarPago = async (p: PagoSinVenta) => {
    if (!window.confirm(`¿Eliminar el pago de $${Math.round(p.monto).toLocaleString('es-CO')} de Ventas?`)) return;
    setEliminandoPago(p.id);
    const n = await limpiarPagosSinVenta([p.id], empleado?.nombre_completo || 'Administrador');
    setEliminandoPago(null);
    if (n > 0) {
      setPagosSinVenta((xs) => xs.filter((x) => x.id !== p.id));
      window.dispatchEvent(new Event(EVENTO_PAGOS_SIN_VENTA));
      toast.success('Pago eliminado de Ventas');
    } else {
      toast.error('No se pudo eliminar. Revisa la conexión.');
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 pb-24">
      <div className="px-5 pt-8 pb-4">
        <h1 className="text-white text-xl font-black">Ventas</h1>
        <p className="text-slate-400 text-sm">{stats.cantidad} {stats.cantidad === 1 ? 'venta' : 'ventas'} en el periodo</p>
      </div>

      <SucursalFiltro />

      <div className="px-5 mb-3 flex items-center gap-1.5">
        {PERIODOS.map((op) => (
          <button
            key={op.id}
            onClick={() => setPeriodo(op.id)}
            className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold transition-all ${
              periodo === op.id
                ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/30'
                : 'bg-slate-800/80 text-slate-400 border border-slate-700'
            }`}
          >
            {op.label}
          </button>
        ))}
      </div>

      {esAdmin && (
        <div className="px-5 mb-4">
          <EmpleadoSelector resumen={resumen} seleccionado={empleadoSel} onSeleccionar={setEmpleadoSel} />
        </div>
      )}

      <div className="px-5 mb-4 grid grid-cols-3 gap-2">
        <div className="bg-slate-900/70 backdrop-blur border border-slate-800 rounded-xl p-3">
          <p className="text-slate-500 text-[10px] uppercase tracking-wide font-bold">Total</p>
          <p className="text-white text-base font-black">${stats.total.toLocaleString('es-CO')}</p>
        </div>
        <div className="bg-slate-900/70 backdrop-blur border border-slate-800 rounded-xl p-3">
          <p className="text-slate-500 text-[10px] uppercase tracking-wide font-bold">{stats.propinas > 0 ? 'Propinas' : 'Promedio'}</p>
          <p className="text-white text-base font-black">${Math.round(stats.propinas > 0 ? stats.propinas : stats.promedio).toLocaleString('es-CO')}</p>
        </div>
        <div className="bg-slate-900/70 backdrop-blur border border-slate-800 rounded-xl p-3">
          <p className="text-slate-500 text-[10px] uppercase tracking-wide font-bold">Ventas</p>
          <p className="text-white text-base font-black">{stats.cantidad}</p>
        </div>
      </div>

      <PagosSinVenta
        className="mx-5 mb-4"
        clienteId={empleado?.cliente_id}
        desde={desdePeriodo(periodo)}
        puedeMarcar={esAdmin}
        quien={empleado?.nombre_completo || 'Administrador'}
        onRegistrar={(p) => { guardarPagoPorRegistrar(p); navigate('/vender'); }}
        onPagos={setPagosSinVenta}
      />

      {esAdmin && !empleadoSel && resumen.length > 1 && !busqueda.trim() && (
        <div className="px-5 mb-5">
          <h2 className="text-slate-400 text-xs font-bold uppercase tracking-wide mb-2">Por empleado</h2>
          <ResumenEmpleados resumen={resumen} onSeleccionar={setEmpleadoSel} />
        </div>
      )}

      <div className="px-5 mb-4 relative">
        <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
        <Input
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar por número o cajero..."
          className="h-11 pl-9 bg-slate-900 border-slate-700 text-white"
        />
      </div>

      <div className="px-5 space-y-2">
        {cargando && <p className="text-slate-500 text-sm text-center py-8">Cargando...</p>}
        {!cargando && errorCarga && <p className="text-red-400 text-sm text-center py-8">{errorCarga}</p>}
        {!busqueda.trim() && pagosSinVenta.map((p) => (
          <div key={`pago-${p.id}`} className="bg-amber-500/10 border border-amber-500/40 rounded-xl p-3">
            <div className="flex items-center justify-between mb-1">
              <button
                onClick={() => { guardarPagoPorRegistrar(p); navigate('/vender'); }}
                className="text-[11px] font-black uppercase px-2.5 py-1 rounded-md bg-amber-500 text-slate-900"
              >
                Sin registro
              </button>
              <span className="text-white font-black text-sm">${Math.round(p.monto).toLocaleString('es-CO')}</span>
            </div>
            <p className="text-slate-500 text-xs mb-2">
              {new Date(p.created_at).toLocaleString('es-CO', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })} · pagó por {nombreMedioPago(p.entidad) || 'transferencia'}, sin registrar
            </p>
            <div className="flex items-center justify-end gap-1.5">
              {esAdmin && (
                <button
                  disabled={eliminandoPago === p.id}
                  onClick={() => void quitarPago(p)}
                  className="h-8 w-8 rounded-full bg-slate-800 flex items-center justify-center text-red-400 disabled:opacity-50"
                  aria-label="Eliminar pago"
                  title="Eliminar este pago de Ventas (queda tu nombre)"
                >
                  {eliminandoPago === p.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                </button>
              )}
              <button
                onClick={() => { guardarPagoPorRegistrar(p); navigate('/vender'); }}
                className="h-8 px-3 rounded-full bg-blue-600 text-[#fff] text-xs font-bold flex items-center gap-1"
              >
                <Receipt className="w-3.5 h-3.5" /> Añadir
              </button>
            </div>
          </div>
        ))}
        {!cargando && !errorCarga && filtradas.length === 0 && pagosSinVenta.length === 0 && (
          <p className="text-slate-500 text-sm text-center py-8">Sin ventas registradas</p>
        )}
        {filtradas.slice(0, MOSTRAR).map((v, i) => { const marca = marcaDevolucion(devoluciones, { ids: [v.id], numero: numeroVisibleVenta(v), total: Number(v.total) || 0 }); return (
          <motion.div
            key={v.id}
            custom={i}
            initial="hidden"
            animate="show"
            variants={fadeUp}
            className={`backdrop-blur rounded-xl p-3 ${marca ? 'bg-red-500/10 border border-red-500/50 border-l-4 border-l-red-500' : 'bg-slate-900/70 border border-slate-800'}`}
          >
            <div className="flex items-center justify-between mb-1">
              <p className="text-white font-bold text-sm">{numeroVisibleVenta(v)}</p>
              <span className={`font-black text-sm ${marca ? 'text-red-400' : 'text-white'} ${marca?.tipo === 'total' ? 'line-through' : ''}`}>${Number(v.total).toLocaleString('es-CO')}</span>
            </div>
            {marca && (
              <p className="inline-flex items-center gap-1 mb-1 text-[11px] font-bold uppercase px-2 py-0.5 rounded-full bg-red-500/20 text-red-400">
                <RotateCcw className="w-3 h-3" /> {textoMarcaDevolucion(marca)}
              </p>
            )}
            <p className="text-slate-500 text-xs mb-2">
              {new Date(v.created_at).toLocaleString('es-CO', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
            </p>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${BADGE_METODO[v.metodo_pago || ''] || 'bg-slate-700/50 text-slate-300'}`}>
                  {v.metodo_pago || 'N/A'}
                </span>
                {v.cajero_nombre && <span className="text-slate-500 text-xs">{v.cajero_nombre}</span>}
                {etiquetaOrigenVenta(v.terminal_id, v.origen) && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-400">📱 {etiquetaOrigenVenta(v.terminal_id, v.origen)}</span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setViendo(v)}
                  onPointerEnter={precargarVisorPdf}
                  onTouchStart={precargarVisorPdf}
                  className="h-8 w-8 rounded-full bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-amber-400"
                  aria-label="Ver factura"
                  title="Ver factura"
                >
                  <Eye className="w-4 h-4" />
                </button>
                {!soloAgregar(empleado) && <button
                  onClick={() => navigate(`/devoluciones?venta=${encodeURIComponent(numeroVisibleVenta(v))}`)}
                  className="h-8 w-8 rounded-full bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-300"
                  aria-label="Devolver o anular"
                  title="Devolver o anular"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>}
                <button
                  onClick={() => handleCompartir(v)}
                  disabled={compartiendoId === v.id}
                  className="h-8 w-8 rounded-full bg-slate-800 flex items-center justify-center text-slate-300 disabled:opacity-50"
                  aria-label="Compartir factura"
                  title="Compartir factura"
                >
                  {compartiendoId === v.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Share2 className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </motion.div>
        ); })}
        {filtradas.length > MOSTRAR && (
          <p className="text-slate-500 text-xs text-center py-3">
            Se muestran las {MOSTRAR} más recientes de {filtradas.length}. Los totales de arriba incluyen todas.
          </p>
        )}
      </div>

      {!cargando && filtradas.length === 0 && ventas.length === 0 && (
        <div className="px-5 mt-4 flex items-center justify-center gap-2 text-slate-600 text-xs">
          <Receipt className="w-4 h-4" /> Las ventas hechas desde Vender aparecen aquí al instante
        </div>
      )}

      {empleado && viendo && (
        <ModalVistaFactura
          abierta
          onCerrar={() => setViendo(null)}
          titulo={numeroVisibleVenta(viendo)}
          obtenerDatos={() => obtenerDatosFactura(empleado.cliente_id, viendo)}
        />
      )}
    </div>
  );
}
