/**
 * Botón flotante «+» del celular y la app Android para el dueño (quien tiene
 * Mis finanzas). Un toque abre lo de todos los días: un gasto, un ingreso,
 * plata que envié, facturar, o un atajo (tinto, postre, regalo...). El valor
 * se marca con un teclado grande al alcance del pulgar y queda en Mis finanzas
 * del mes en curso.
 */
import { useEffect, useRef, useState, type PointerEvent as EventoPuntero } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router';
import { Plus, X, Delete, Loader2, Receipt, ArrowDownRight, ArrowUpRight, Send, PiggyBank, ChevronLeft, Inbox } from 'lucide-react';
import { toast } from 'sonner';
import { usePwaAuth } from '../contexts/PwaAuthContext';
import { IconoFinanzas } from './IconoFinanzas';
import { useAccesoFinanzas } from '../hooks/useAccesoFinanzas';
import { money } from '../lib/nubeConsultas';
import { getSupabaseClient } from '../../app/lib/supabase/config';
import {
  ATAJOS, CATEGORIAS, ultimaCuenta, recordarCuenta, avisarCambioFinanzas, EVENTO_FINANZAS,
  libroParaRegistrar, cuentasDelLibro, anotar, borrar, mesActual,
  type Ambito, type Atajo, type CuentaFinanzas, type LibroFinanzas, type IconoFinanzas as NombreIcono,
} from '../lib/finanzasPersonales';

/** Pantallas con su propia barra de cobro abajo: ahí el botón estorba. */
const OCULTO_EN = ['/login'];

/** Dónde dejó el dueño el botón (se arrastra a cualquier parte y se recuerda en este equipo). */
const CLAVE_POSICION = 'codecpos_boton_mas_posicion';
const TAMANO = 56;
const MARGEN = 8;
type Posicion = { x: number; y: number };
const ajustar = (p: Posicion): Posicion => ({
  x: Math.min(Math.max(MARGEN, p.x), window.innerWidth - TAMANO - MARGEN),
  y: Math.min(Math.max(MARGEN, p.y), window.innerHeight - TAMANO - MARGEN),
});
function posicionGuardada(): Posicion | null {
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE_POSICION) || 'null');
    return v && typeof v.x === 'number' && typeof v.y === 'number' ? ajustar(v) : null;
  } catch { return null; }
}

/** Arrastrar con el dedo o el mouse; un toque sin mover sigue siendo un clic. */
function useArrastre() {
  const [pos, setPos] = useState<Posicion | null>(() => (typeof window === 'undefined' ? null : posicionGuardada()));
  const inicio = useRef<{ px: number; py: number; x: number; y: number; movio: boolean } | null>(null);
  const acabaDeArrastrar = useRef(false);

  useEffect(() => {
    const alCambiar = () => setPos((p) => (p ? ajustar(p) : p));
    window.addEventListener('resize', alCambiar);
    return () => window.removeEventListener('resize', alCambiar);
  }, []);

  const onPointerDown = (e: EventoPuntero<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    inicio.current = { px: e.clientX, py: e.clientY, x: r.left, y: r.top, movio: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: EventoPuntero<HTMLButtonElement>) => {
    const i = inicio.current;
    if (!i) return;
    const dx = e.clientX - i.px;
    const dy = e.clientY - i.py;
    if (!i.movio && Math.hypot(dx, dy) < 8) return;
    i.movio = true;
    setPos(ajustar({ x: i.x + dx, y: i.y + dy }));
  };
  const onPointerUp = (e: EventoPuntero<HTMLButtonElement>) => {
    const i = inicio.current;
    inicio.current = null;
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ya se soltó */ }
    if (!i?.movio) return;
    acabaDeArrastrar.current = true;
    setTimeout(() => { acabaDeArrastrar.current = false; }, 0);
    setPos((p) => {
      if (p) try { localStorage.setItem(CLAVE_POSICION, JSON.stringify(p)); } catch { /* sin almacenamiento */ }
      return p;
    });
  };
  return { pos, acabaDeArrastrar, manejadores: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp } };
}

interface Borrador {
  tipo: 'gasto' | 'ingreso';
  titulo: string;
  icono: NombreIcono;
  categoria: string;
  descripcion: string;
  atajo?: string;
  /** «Envié plata»: pide a quién. */
  pideQuien?: boolean;
}

const hoyISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function RegistroRapidoFlotante({ sobreNavInferior }: { sobreNavInferior: boolean }) {
  const { empleado } = usePwaAuth();
  const acceso = useAccesoFinanzas();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [abierto, setAbierto] = useState(false);
  const [libro, setLibro] = useState<LibroFinanzas | null>(null);
  const [cuentas, setCuentas] = useState<CuentaFinanzas[]>([]);
  const [porRevisar, setPorRevisar] = useState(0);
  const [borrador, setBorrador] = useState<Borrador | null>(null);
  const { pos, acabaDeArrastrar, manejadores } = useArrastre();

  useEffect(() => {
    if (!acceso || !empleado) return;
    libroParaRegistrar(empleado.id).then(setLibro, () => setLibro(null));
  }, [acceso, empleado?.id]);

  const [sinAnotarHoy, setSinAnotarHoy] = useState(false);

  // Cuántos avisos de billeteras faltan por revisar y si hoy no se ha anotado nada (punto rojo del botón).
  useEffect(() => {
    if (!libro) return;
    const revisar = () => {
      const c = getSupabaseClient()!;
      c.from('finanzas_movimientos').select('id', { count: 'exact', head: true })
        .eq('libro_id', libro.id).eq('por_revisar', true).gte('fecha', `${mesActual()}-01`)
        .then(({ count }) => setPorRevisar(count || 0), () => {});
      if (new Date().getHours() >= 19) {
        c.from('finanzas_movimientos').select('id', { count: 'exact', head: true }).eq('libro_id', libro.id).eq('fecha', hoyISO())
          .then(({ count }) => setSinAnotarHoy((count || 0) === 0), () => {});
      } else setSinAnotarHoy(false);
    };
    revisar();
    window.addEventListener(EVENTO_FINANZAS, revisar);
    window.addEventListener('focus', revisar);
    return () => { window.removeEventListener(EVENTO_FINANZAS, revisar); window.removeEventListener('focus', revisar); };
  }, [libro]);

  // Al abrir: las cuentas para elegir de dónde sale.
  useEffect(() => {
    if (!abierto || !libro) return;
    cuentasDelLibro(libro.id).then(setCuentas, () => {});
  }, [abierto, libro]);

  if (!acceso || !libro || libro.rol === 'lector' || OCULTO_EN.some((p) => pathname.startsWith(p))) return null;

  const cerrar = () => { setAbierto(false); setBorrador(null); };

  const deAtajo = (a: Atajo): Borrador => ({ tipo: a.tipo, titulo: a.nombre, icono: a.icono, categoria: a.categoria, descripcion: a.nombre, atajo: a.id });

  return (
    <>
      <button
        {...manejadores}
        onClick={() => { if (!acabaDeArrastrar.current) setAbierto(true); }}
        aria-label="Anotar gasto, ingreso o facturar (arrástralo para moverlo)"
        title="Arrástralo para ponerlo donde quieras"
        style={pos ? { left: pos.x, top: pos.y } : undefined}
        className={`fixed z-30 h-14 w-14 rounded-full bg-gradient-to-br from-emerald-500 to-teal-600 shadow-xl shadow-emerald-500/30 border-4 border-slate-950 flex items-center justify-center active:scale-95 touch-none select-none ${
          pos ? '' : `right-4 ${sobreNavInferior ? 'bottom-[calc(5.75rem+env(safe-area-inset-bottom))]' : 'bottom-[calc(1rem+env(safe-area-inset-bottom))]'}`
        }`}
      >
        <Plus className="w-7 h-7 text-white" strokeWidth={3} />
        {(porRevisar > 0 || sinAnotarHoy) && <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-rose-500 border-2 border-slate-950" aria-label="Tienes algo pendiente" />}
      </button>

      {abierto && createPortal(
        <div className="fixed inset-0 z-[70] bg-black/60 flex items-end justify-center" onClick={cerrar}>
          <div
            className="w-full max-w-md bg-slate-950 border-t border-slate-800 rounded-t-3xl px-4 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))] max-h-[92vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {borrador ? (
              <Teclado
                borrador={borrador}
                libroId={libro.id}
                empleadoId={empleado!.id}
                cuentas={cuentas}
                onVolver={() => setBorrador(null)}
                onListo={cerrar}
              />
            ) : (
              <>
                <div className="flex items-center justify-between mb-3">
                  <p className="text-white text-lg font-black">¿Qué quieres anotar?</p>
                  <button onClick={cerrar} className="text-slate-400 p-1" aria-label="Cerrar"><X className="w-5 h-5" /></button>
                </div>

                <div className="grid grid-cols-4 gap-2">
                  <Accion icono={ArrowDownRight} texto="Gasto" color="from-rose-500 to-red-600"
                    onClick={() => setBorrador({ tipo: 'gasto', titulo: 'Gasto', icono: 'enviar', categoria: 'otros', descripcion: '' })} />
                  <Accion icono={ArrowUpRight} texto="Ingreso" color="from-emerald-500 to-teal-600"
                    onClick={() => setBorrador({ tipo: 'ingreso', titulo: 'Ingreso', icono: 'billete', categoria: 'otros', descripcion: '' })} />
                  <Accion icono={Send} texto="Envié plata" color="from-sky-500 to-blue-600"
                    onClick={() => setBorrador({ tipo: 'gasto', titulo: 'Envié plata', icono: 'enviar', categoria: 'envios', descripcion: '', pideQuien: true })} />
                  <Accion icono={Receipt} texto="Facturar" color="from-amber-500 to-orange-600"
                    onClick={() => { cerrar(); navigate('/vender'); }} />
                </div>

                {sinAnotarHoy && (
                  <p className="mt-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-white">Hoy no has anotado nada. ¿Un tinto, un almuerzo, un pago que te llegó?</p>
                )}

                {porRevisar > 0 && (
                  <button onClick={() => { cerrar(); navigate('/finanzas'); }}
                    className="mt-3 w-full flex items-center gap-3 p-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 text-left">
                    <Inbox className="w-5 h-5 text-amber-400 shrink-0" />
                    <span className="text-sm text-white flex-1">{porRevisar === 1 ? '1 movimiento de tus billeteras' : `${porRevisar} movimientos de tus billeteras`} por revisar</span>
                    <span className="text-amber-400 text-xs font-bold">Ver</span>
                  </button>
                )}

                <p className="text-slate-400 text-xs font-bold uppercase tracking-wide mt-4 mb-2">Lo de todos los días</p>
                <div className="grid grid-cols-4 gap-2">
                  {ATAJOS.map((a) => (
                    <button key={a.id} onClick={() => setBorrador(deAtajo(a))}
                      className="rounded-2xl bg-slate-900 border border-slate-800 py-3 px-1 flex flex-col items-center gap-0.5 active:bg-slate-800">
                      <IconoFinanzas icono={a.icono} tono={a.tipo === 'gasto' ? 'gasto' : 'ingreso'} />
                      <span className="text-white text-[11px] font-semibold mt-1.5">{a.nombre}</span>
                    </button>
                  ))}
                </div>

                <button onClick={() => { cerrar(); navigate('/finanzas'); }}
                  className="mt-4 w-full h-12 rounded-2xl bg-slate-900 border border-slate-800 text-slate-200 text-sm font-bold flex items-center justify-center gap-2">
                  <PiggyBank className="w-4 h-4 text-emerald-400" /> Ver mis finanzas del mes
                </button>
              </>
            )}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

function Accion({ icono: Icono, texto, color, onClick }: { icono: typeof Plus; texto: string; color: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex flex-col items-center gap-1.5 active:scale-95 transition-transform">
      <span className={`w-14 h-14 rounded-2xl bg-gradient-to-br ${color} flex items-center justify-center shadow-lg`}>
        <Icono className="w-6 h-6 text-white" />
      </span>
      <span className="text-slate-200 text-[11px] font-semibold text-center leading-tight">{texto}</span>
    </button>
  );
}

const TECLAS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0', 'borrar'];

function Teclado({ borrador, libroId, empleadoId, cuentas, onVolver, onListo }: {
  borrador: Borrador; libroId: string; empleadoId: string; cuentas: CuentaFinanzas[]; onVolver: () => void; onListo: () => void;
}) {
  // Sin valor sugerido: siempre se escribe lo que de verdad costó.
  const [valor, setValor] = useState(0);
  const [tocado, setTocado] = useState(false);
  const [categoria, setCategoria] = useState(borrador.categoria);
  const [ambito, setAmbito] = useState<Ambito>('personal');
  const [nota, setNota] = useState(borrador.descripcion);
  const [cuenta, setCuenta] = useState(() => {
    const u = ultimaCuenta();
    return cuentas.some((c) => c.id === u) ? u : '';
  });
  const [guardando, setGuardando] = useState(false);

  // Si las cuentas llegan después de abrir, se elige la última usada.
  useEffect(() => {
    if (cuenta || cuentas.length === 0) return;
    const u = ultimaCuenta();
    if (cuentas.some((c) => c.id === u)) setCuenta(u);
  }, [cuentas]); // eslint-disable-line react-hooks/exhaustive-deps

  const teclear = (t: string) => {
    // Se escribe desde cero.
    const base = tocado ? valor : 0;
    setTocado(true);
    if (t === 'borrar') { setValor(Math.floor(base / 10)); return; }
    const nuevo = Number(`${base || ''}${t}`);
    if (nuevo <= 999_999_999) setValor(nuevo);
  };

  const categorias = CATEGORIAS[ambito][borrador.tipo];
  const mostrarCategorias = !borrador.atajo && !borrador.pideQuien;

  const guardar = async () => {
    if (valor <= 0) { toast.error('Marca el valor'); return; }
    if (borrador.pideQuien && !nota.trim()) { toast.error('¿A quién le enviaste?'); return; }
    setGuardando(true);
    try {
      const categoriaFinal = categorias.some((c) => c.id === categoria) ? categoria : (borrador.pideQuien && ambito === 'empresa' ? 'nomina' : 'otros');
      const descripcion = borrador.pideQuien ? `Envié a ${nota.trim()}` : nota.trim() || null;
      const id = await anotar(libroId, {
        tipo: borrador.tipo, ambito, categoria: categoriaFinal, monto: valor, fecha: hoyISO(),
        cuenta_id: cuenta || null, descripcion, origen: 'rapido', creado_por: empleadoId,
      });
      if (cuenta) recordarCuenta(cuenta);
      avisarCambioFinanzas();
      toast.success(`${descripcion || borrador.titulo} · ${money(valor)}`, {
        description: borrador.tipo === 'gasto' ? 'Gasto anotado en el mes' : 'Ingreso anotado en el mes',
        action: { label: 'Deshacer', onClick: () => { borrar('finanzas_movimientos', libroId, id).then(() => { avisarCambioFinanzas(); toast.success('Se quitó'); }, () => toast.error('No se pudo deshacer')); } },
      });
      onListo();
    } catch (e: any) {
      toast.error('No se pudo anotar', { description: e?.message });
      setGuardando(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <button onClick={onVolver} className="text-slate-400 p-1 -ml-1" aria-label="Volver"><ChevronLeft className="w-5 h-5" /></button>
        <IconoFinanzas icono={borrador.icono} tono={borrador.tipo === 'gasto' ? 'gasto' : 'ingreso'} tamano="sm" />
        <p className="text-white text-lg font-black flex-1">{borrador.titulo}</p>
        <div className="flex rounded-full bg-slate-900 border border-slate-800 p-0.5">
          {(['personal', 'empresa'] as Ambito[]).map((a) => (
            <button key={a} onClick={() => setAmbito(a)}
              className={`h-7 px-3 rounded-full text-[11px] font-bold ${ambito === a ? 'bg-emerald-500 text-white' : 'text-slate-400'}`}>
              {a === 'personal' ? 'Personal' : 'Empresa'}
            </button>
          ))}
        </div>
      </div>

      <p className={`text-center text-4xl font-black py-2 ${borrador.tipo === 'gasto' ? 'text-rose-400' : 'text-emerald-400'} `}>
        {money(valor)}
      </p>

      <input
        value={nota}
        onChange={(e) => setNota(e.target.value)}
        placeholder={borrador.pideQuien ? '¿A quién? Ej: mi esposa, Juan' : 'Nota (opcional). Ej: regalo para mi esposa'}
        className="w-full h-11 rounded-xl px-3 text-sm bg-slate-900 border border-slate-800 text-white outline-none focus:border-emerald-500"
      />

      {mostrarCategorias && (
        <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4">
          {categorias.map((c) => (
            <button key={c.id} onClick={() => setCategoria(c.id)}
              className={`shrink-0 h-9 px-3 rounded-full text-xs font-semibold ${categoria === c.id ? 'bg-emerald-500 text-white' : 'bg-slate-900 border border-slate-800 text-slate-300'}`}>
              {c.nombre}
            </button>
          ))}
        </div>
      )}

      {cuentas.length > 0 && (
        <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4">
          <button onClick={() => setCuenta('')}
            className={`shrink-0 h-9 px-3 rounded-full text-xs font-semibold ${cuenta === '' ? 'bg-slate-200 text-slate-900' : 'bg-slate-900 border border-slate-800 text-slate-400'}`}>
            Sin cuenta
          </button>
          {cuentas.map((c) => (
            <button key={c.id} onClick={() => setCuenta(c.id)}
              className={`shrink-0 h-9 px-3 rounded-full text-xs font-semibold ${cuenta === c.id ? 'bg-slate-200 text-slate-900' : 'bg-slate-900 border border-slate-800 text-slate-300'}`}>
              {c.nombre}
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-3 gap-2">
        {TECLAS.map((t) => (
          <button key={t} onClick={() => teclear(t)}
            className="h-14 rounded-2xl bg-slate-900 border border-slate-800 text-white text-xl font-bold flex items-center justify-center active:bg-slate-800">
            {t === 'borrar' ? <Delete className="w-6 h-6 text-slate-400" /> : t}
          </button>
        ))}
      </div>

      <button onClick={guardar} disabled={guardando}
        className={`w-full h-14 rounded-2xl text-white text-base font-black flex items-center justify-center gap-2 disabled:opacity-60 bg-gradient-to-r ${
          borrador.tipo === 'gasto' ? 'from-rose-500 to-red-600' : 'from-emerald-500 to-teal-600'
        }`}>
        {guardando && <Loader2 className="w-5 h-5 animate-spin" />}
        Anotar {money(valor)}
      </button>
    </div>
  );
}
