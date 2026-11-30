/**
 * Mis finanzas, web y celular (migraciones 0171, 0173, 0174 y 0175).
 *
 * Libro privado del dueño con sus finanzas personales y las de la empresa.
 * Cada mes es un libro aparte que arranca en $0; el plan del mes pone lo
 * esperado (arriendo, servicios, cuotas de clientes) contra lo real, la
 * proyección dice con cuánto cierras el mes y el asesor (reglas, sin IA)
 * da consejos y recuerda lo que falta anotar. Diezmo sobre lo que te queda
 * a ti y regla 50/50 para la utilidad de la empresa.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Navigate } from 'react-router';
import { toast } from 'sonner';
import {
  ChevronLeft, ChevronRight, Plus, X, Loader2, Trash2, PiggyBank, Building2, User, Target, HandCoins, CalendarClock, Users,
  Landmark, ArrowDownRight, ArrowUpRight, Smartphone, Inbox, Check, TriangleAlert, BellRing, Lightbulb, CircleCheck, Church,
  Scale, TrendingUp, Wallet, Pencil, ArrowLeftRight, BellDot, CreditCard, LayoutDashboard, ArrowLeft,
} from 'lucide-react';
import { usePwaAuth } from '../contexts/PwaAuthContext';
import { money } from '../lib/nubeConsultas';
import { cargarMovimientos, calcularTotales, cargarRentabilidad } from '../lib/contabilidadNube';
import { estadoLecturaFinanzas, activarLecturaFinanzas, desactivarLecturaFinanzas } from '../lib/androidBridge';
import { IconoFinanzas } from '../components/IconoFinanzas';
import { useIsDesktop } from '../hooks/useIsDesktop';
import {
  CATEGORIAS, CATEGORIA_RETIRO, CATEGORIA_DIEZMO, categoriaDe, mesActual, moverMes, nombreMes, rangoMes, claveMes,
  saldosPorCuenta, resumenDelMes, mesCompleto, estadoDeuda, utilidadEmpresa, cuotaMensualMeta,
  planDelMes, diezmoDelMes, reparto5050, proyeccionCierre, asesor, EVENTO_FINANZAS, tokenAvisos,
  misLibros, cargarDatos, guardar, borrar, personas, invitar, quitarAcceso, estadoTarjeta, esTarjeta, USO_SANO_TARJETA,
  ATAJOS, valorAtajo, recordarValorAtajo, ultimaCuenta, recordarCuenta, type Atajo, type PlanDelMes,
  type Ambito, type TipoMovimiento, type LibroFinanzas, type DatosFinanzas, type MovimientoFinanzas, type CuentaFinanzas,
  type DeudaFinanzas, type FijoFinanzas, type MetaFinanzas, type PersonaFinanzas, type RolFinanzas, type Consejo, type LineaPlan,
  type PropositoCuenta,
} from '../lib/finanzasPersonales';

type Pestana = 'mes' | 'plan' | 'movimientos' | 'empresa' | 'metas' | 'cuentas' | 'acceso';

const PESTANAS: Array<[Pestana, string]> = [
  ['mes', 'Resumen'], ['plan', 'Plan del mes'], ['movimientos', 'Movimientos'], ['empresa', 'Empresa'],
  ['metas', 'Metas y deudas'], ['cuentas', 'Cuentas'], ['acceso', 'Acceso'],
];

/** De dónde salen los datos. La vista de prueba pone datos de ejemplo; la app usa la nube. */
export interface FuenteFinanzas {
  misLibros: typeof misLibros;
  cargarDatos: typeof cargarDatos;
  guardar: typeof guardar;
  borrar: typeof borrar;
  personas: typeof personas;
  invitar: typeof invitar;
  quitarAcceso: typeof quitarAcceso;
  cargarCaja: (clienteId: string, desde: string, hasta: string) => Promise<{ ingresos: number; gastos: number; costo: number; ventas: number }>;
  empleado?: { id: string; cliente_id: string } | null;
}

const fuenteNube: FuenteFinanzas = {
  misLibros, cargarDatos, guardar, borrar, personas, invitar, quitarAcceso,
  cargarCaja: async (clienteId, desde, hasta) => {
    const [m, r] = await Promise.all([cargarMovimientos(clienteId, desde, hasta), cargarRentabilidad(clienteId, desde, hasta)]);
    const t = calcularTotales(m);
    return { ingresos: t.ingresos, gastos: t.gastos, costo: r.productos.reduce((a, p) => a + p.costo, 0), ventas: t.transacciones };
  },
};

export const FuenteFinanzasCtx = createContext<FuenteFinanzas>(fuenteNube);

/** Fuente actual fuera de React: la fija la página al montarse. */
let fuenteActual: FuenteFinanzas = fuenteNube;
const fuente = () => fuenteActual;

const VACIO: DatosFinanzas = { cuentas: [], movimientos: [], presupuestos: [], metas: [], deudas: [], fijos: [] };

const hoyISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const soloNumero = (t: string) => Number(t.replace(/[^\d]/g, '')) || 0;
const conPuntos = (n: number) => (n ? n.toLocaleString('es-CO') : '');
const fechaCorta = (f: string) => new Date(`${f}T12:00:00`).toLocaleDateString('es-CO', { day: '2-digit', month: 'short' });
const fechaDelMes = (mes: string, dia: number) => (claveMes(hoyISO()) === mes ? hoyISO() : `${mes}-${String(Math.min(dia, 28)).padStart(2, '0')}`);

const PROPOSITOS: Array<[PropositoCuenta, string]> = [['diario', 'Diario'], ['recibir', 'Para recibir'], ['ahorro', 'Ahorro'], ['cerrar', 'Por cerrar']];
const nombreProposito = (p?: string | null) => PROPOSITOS.find(([id]) => id === p)?.[1];

// ── Piezas ────────────────────────────────────────────────────────────────

function Hoja({ titulo, onCerrar, children }: { titulo: string; onCerrar: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 bg-black/70 z-50 flex items-end sm:items-center sm:justify-center" onClick={onCerrar}>
      <div className="w-full sm:max-w-md bg-slate-950 rounded-t-3xl sm:rounded-3xl border-t sm:border border-slate-800 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 pt-5 pb-3 sticky top-0 bg-slate-950 z-10">
          <h2 className="text-white font-bold text-lg">{titulo}</h2>
          <button onClick={onCerrar} className="text-slate-400" aria-label="Cerrar"><X className="w-5 h-5" /></button>
        </div>
        <div className="px-5 pb-8 space-y-4">{children}</div>
      </div>
    </div>
  );
}

function Campo({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block space-y-1.5"><span className="text-slate-400 text-xs font-semibold">{label}</span>{children}</label>;
}

const claseInput = 'w-full h-12 rounded-xl px-3 text-sm bg-slate-900 border border-slate-700 text-white outline-none focus:border-emerald-500';

function InputDinero({ valor, onCambio, autoFocus }: { valor: number; onCambio: (n: number) => void; autoFocus?: boolean }) {
  return (
    <div className="relative">
      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 text-xl font-bold">$</span>
      <input
        inputMode="numeric" autoFocus={autoFocus} value={conPuntos(valor)} placeholder="0"
        onChange={(e) => onCambio(soloNumero(e.target.value))}
        className="w-full h-14 rounded-xl pl-8 pr-3 text-2xl font-black bg-slate-900 border border-slate-700 text-white outline-none focus:border-emerald-500"
      />
    </div>
  );
}

function Segmento<T extends string>({ opciones, valor, onCambio }: { opciones: Array<[string, string]>; valor: T; onCambio: (v: any) => void }) {
  return (
    <div className="grid gap-1 p-1 rounded-xl bg-slate-900 border border-slate-800" style={{ gridTemplateColumns: `repeat(${opciones.length}, 1fr)` }}>
      {opciones.map(([id, txt]) => (
        <button key={id} type="button" onClick={() => onCambio(id as T)}
          className={`h-10 rounded-lg text-sm font-bold transition-colors ${valor === id ? 'bg-emerald-500 text-white' : 'text-slate-400'}`}>
          {txt}
        </button>
      ))}
    </div>
  );
}

function Tarjeta({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`bg-slate-900/70 border border-slate-800 rounded-2xl p-4 ${className}`}>{children}</div>;
}

function Titulo({ icono: Icono, children, extra }: { icono: typeof Plus; children: ReactNode; extra?: ReactNode }) {
  return (
    <div className="flex items-center justify-between mb-3 gap-2">
      <p className="text-white font-bold text-sm flex items-center gap-2 min-w-0"><Icono className="w-4 h-4 text-emerald-400 shrink-0" /> <span className="truncate">{children}</span></p>
      {extra}
    </div>
  );
}

function Barra({ porcentaje, color }: { porcentaje: number; color: string }) {
  return (
    <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
      <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.min(100, Math.max(0, porcentaje))}%` }} />
    </div>
  );
}

function BotonBorrar({ onBorrar, texto = 'Borrar' }: { onBorrar: () => void; texto?: string }) {
  const [seguro, setSeguro] = useState(false);
  useEffect(() => { if (!seguro) return; const t = setTimeout(() => setSeguro(false), 3000); return () => clearTimeout(t); }, [seguro]);
  return (
    <button type="button" onClick={() => (seguro ? onBorrar() : setSeguro(true))}
      className={`h-12 px-4 rounded-xl text-sm font-bold flex items-center gap-2 ${seguro ? 'bg-red-600 text-white' : 'bg-slate-900 border border-slate-700 text-red-400'}`}>
      <Trash2 className="w-4 h-4" /> {seguro ? '¿Seguro?' : texto}
    </button>
  );
}

function BotonGuardar({ onClick, texto = 'Guardar' }: { onClick: () => void | Promise<void>; texto?: string }) {
  const [g, setG] = useState(false);
  return (
    <button onClick={async () => { setG(true); try { await onClick(); } finally { setG(false); } }} disabled={g}
      className="flex-1 h-12 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 text-white font-bold flex items-center justify-center gap-2 disabled:opacity-60">
      {g && <Loader2 className="w-4 h-4 animate-spin" />} {texto}
    </button>
  );
}

function BotonAgregar({ texto, onClick }: { texto: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="w-full h-11 rounded-xl border border-dashed border-slate-700 text-emerald-400 text-sm font-bold flex items-center justify-center gap-2">
      <Plus className="w-4 h-4" /> {texto}
    </button>
  );
}

function Vacio({ texto }: { texto: string }) {
  return <p className="text-slate-500 text-sm text-center py-6">{texto}</p>;
}

function Fila({ t, v, fuerte }: { t: ReactNode; v: number; fuerte?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <span className={fuerte ? 'text-white font-bold' : 'text-slate-400'}>{t}</span>
      <span className={`${fuerte ? 'font-black' : 'font-semibold'} ${v < 0 ? 'text-rose-400' : fuerte ? 'text-emerald-400' : 'text-white'}`}>{v < 0 ? `− ${money(-v)}` : money(v)}</span>
    </div>
  );
}

const tonoDe = (t: TipoMovimiento) => (t === 'ingreso' ? 'ingreso' : t === 'gasto' ? 'gasto' : 'transferencia') as 'ingreso' | 'gasto' | 'transferencia';

function FilaMovimiento({ m, cuentas, onClick }: { m: MovimientoFinanzas; cuentas: Map<string, string>; onClick?: () => void }) {
  const cat = categoriaDe(m.ambito, m.tipo, m.categoria);
  const signo = m.tipo === 'ingreso' ? '+' : m.tipo === 'gasto' ? '−' : '';
  const color = m.tipo === 'ingreso' ? 'text-emerald-400' : m.tipo === 'gasto' ? 'text-rose-400' : 'text-sky-400';
  const cuenta = m.cuenta_id ? cuentas.get(m.cuenta_id) : null;
  return (
    <button onClick={onClick} className="w-full text-left flex items-center gap-3 py-2">
      <IconoFinanzas icono={cat.icono} tono={tonoDe(m.tipo)} />
      <div className="min-w-0 flex-1">
        <p className="text-slate-100 text-sm font-semibold truncate">{m.descripcion || cat.nombre}</p>
        <p className="text-slate-500 text-[11px] truncate flex items-center gap-1">
          {m.por_revisar && <span className="text-amber-400 font-bold">Por revisar ·</span>}
          {m.origen === 'aviso' && !m.por_revisar && <Smartphone className="w-3 h-3 shrink-0" />}
          {fechaCorta(m.fecha)} · {cat.nombre}{m.ambito === 'empresa' ? ' · Empresa' : ''}
          {cuenta ? ` · ${cuenta}${m.tipo === 'transferencia' && m.cuenta_destino_id ? ` a ${cuentas.get(m.cuenta_destino_id) || ''}` : ''}` : ''}
        </p>
      </div>
      <p className={`font-bold text-sm whitespace-nowrap ${color}`}>{signo}{money(m.monto)}</p>
    </button>
  );
}

// ── Inicio: anotar en la misma pantalla y lo que toca ─────────────────────

const ayerISO = () => {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const COLOR_TIPO = {
  gasto: { activo: 'bg-rose-500 text-white border-rose-500', boton: 'from-rose-500 to-red-600', texto: 'text-rose-300' },
  ingreso: { activo: 'bg-emerald-500 text-white border-emerald-500', boton: 'from-emerald-500 to-teal-600', texto: 'text-emerald-300' },
  transferencia: { activo: 'bg-sky-500 text-white border-sky-500', boton: 'from-sky-500 to-blue-600', texto: 'text-sky-300' },
} as const;

/** Botones de cuenta en fila, con el saldo debajo del nombre. */
function ChipsCuenta({ cuentas, saldos, valor, onCambio, excluir }: {
  cuentas: CuentaFinanzas[]; saldos: Map<string, number>; valor: string; onCambio: (id: string) => void; excluir?: string;
}) {
  return (
    <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-1 px-1 pb-1">
      {cuentas.filter((c) => c.id !== excluir).map((c) => (
        <button key={c.id} type="button" onClick={() => onCambio(c.id)}
          className={`shrink-0 min-w-[96px] h-14 px-3 rounded-2xl border text-left ${valor === c.id ? 'bg-white text-slate-950 border-white' : 'bg-slate-900 border-slate-800 text-slate-200'}`}>
          <span className={`block text-sm font-bold truncate ${valor === c.id ? 'text-slate-950' : 'text-white'}`}>{c.nombre}</span>
          <span className={`block text-[11px] ${valor === c.id ? 'text-slate-600' : (saldos.get(c.id) || 0) < 0 ? 'text-rose-400' : 'text-slate-500'}`}>{money(saldos.get(c.id) || 0)}</span>
        </button>
      ))}
    </div>
  );
}

/** Anotar sin abrir nada: tipo, valor, categoría, cuenta y guardar, todo a la vista. */
function Anotar({ libroId, datos, saldos, empleadoId, onGuardado }: {
  libroId: string; datos: DatosFinanzas; saldos: Map<string, number>; empleadoId: string; onGuardado: () => Promise<void>;
}) {
  const cuentas = datos.cuentas.filter((c) => c.activa);
  const inicialCuenta = () => {
    const u = ultimaCuenta();
    return cuentas.some((c) => c.id === u) ? u : cuentas.find((c) => c.proposito === 'diario')?.id ?? cuentas[0]?.id ?? '';
  };
  const [tipo, setTipo] = useState<TipoMovimiento>('gasto');
  const [ambito, setAmbito] = useState<Ambito>('personal');
  const [monto, setMonto] = useState(0);
  const [categoria, setCategoria] = useState('mercado');
  const [cuenta, setCuenta] = useState(inicialCuenta);
  const [destino, setDestino] = useState('');
  const [fecha, setFecha] = useState(hoyISO());
  const [nota, setNota] = useState('');
  const [atajo, setAtajo] = useState<string | null>(null);
  const [todas, setTodas] = useState(false);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => { if (!cuenta && cuentas.length) setCuenta(inicialCuenta()); }, [cuentas.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // Las categorías que más usas van primero.
  const categorias = useMemo(() => {
    if (tipo === 'transferencia') return [];
    const lista = CATEGORIAS[ambito][tipo];
    const usos = new Map<string, number>();
    for (const m of datos.movimientos) if (m.tipo === tipo && m.ambito === ambito) usos.set(m.categoria, (usos.get(m.categoria) || 0) + 1);
    return [...lista].sort((a, b) => (usos.get(b.id) || 0) - (usos.get(a.id) || 0));
  }, [datos.movimientos, tipo, ambito]);
  useEffect(() => {
    if (tipo !== 'transferencia' && !categorias.some((c) => c.id === categoria)) setCategoria(categorias[0]?.id ?? 'otros');
  }, [tipo, ambito]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (tipo === 'transferencia' && (!destino || destino === cuenta)) setDestino(cuentas.find((c) => c.id !== cuenta)?.id ?? '');
  }, [tipo, cuenta]); // eslint-disable-line react-hooks/exhaustive-deps

  const visibles = todas ? categorias : categorias.slice(0, 7);
  const atajos = tipo === 'gasto' && ambito === 'personal' ? ATAJOS : [];
  const c = COLOR_TIPO[tipo];
  const etiqueta = tipo === 'gasto' ? 'gasto' : tipo === 'ingreso' ? 'ingreso' : 'paso entre cuentas';

  const usarAtajo = (a: Atajo) => {
    setCategoria(a.categoria);
    setMonto(valorAtajo(a));
    setNota(a.nombre);
    setAtajo(a.id);
  };

  const guardarAhora = async () => {
    if (monto <= 0) { toast.error('Escribe el valor'); return; }
    if (tipo === 'transferencia' && (!cuenta || !destino || cuenta === destino)) { toast.error('Elige de dónde sale y a dónde entra'); return; }
    setGuardando(true);
    try {
      await fuente().guardar('finanzas_movimientos', libroId, {
        creado_por: empleadoId, tipo, ambito: tipo === 'transferencia' ? 'personal' : ambito, monto, fecha,
        categoria: tipo === 'transferencia' ? 'transferencia' : categoria,
        cuenta_id: cuenta || null, cuenta_destino_id: tipo === 'transferencia' ? destino || null : null,
        descripcion: nota.trim() || null,
      });
      if (cuenta) recordarCuenta(cuenta);
      if (atajo) recordarValorAtajo(atajo, monto);
      toast.success(`${tipo === 'gasto' ? 'Gasto' : tipo === 'ingreso' ? 'Ingreso' : 'Paso entre cuentas'} de ${money(monto)} anotado`);
      setMonto(0); setNota(''); setAtajo(null); setFecha(hoyISO());
      await onGuardado();
    } catch (e: any) {
      toast.error('No se pudo guardar', { description: e?.message });
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Tarjeta className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        {([['gasto', 'Gasto', ArrowDownRight], ['ingreso', 'Me entró', ArrowUpRight], ['transferencia', 'Entre cuentas', ArrowLeftRight]] as const).map(([id, txt, Icono]) => (
          <button key={id} type="button" onClick={() => { setTipo(id); setAtajo(null); }}
            className={`h-14 rounded-2xl border text-sm font-bold flex flex-col items-center justify-center gap-0.5 ${tipo === id ? COLOR_TIPO[id].activo : 'bg-slate-900 border-slate-800 text-slate-400'}`}>
            <Icono className="w-4 h-4" /> {txt}
          </button>
        ))}
      </div>

      <div>
        <div className="relative">
          <span className={`absolute left-4 top-1/2 -translate-y-1/2 text-3xl font-black ${c.texto}`}>$</span>
          <input
            inputMode="numeric" value={conPuntos(monto)} placeholder="0" aria-label="Valor"
            onChange={(e) => { setMonto(soloNumero(e.target.value)); setAtajo(null); }}
            className="w-full h-20 rounded-2xl pl-12 pr-12 text-4xl font-black bg-slate-950 border border-slate-700 text-white outline-none focus:border-emerald-500"
          />
          {monto > 0 && <button type="button" onClick={() => setMonto(0)} aria-label="Borrar valor" className="absolute right-3 top-1/2 -translate-y-1/2 h-9 w-9 rounded-full bg-slate-800 text-slate-300 flex items-center justify-center"><X className="w-4 h-4" /></button>}
        </div>
        <div className="grid grid-cols-4 gap-2 mt-2">
          {[1000, 5000, 10000, 50000].map((v) => (
            <button key={v} type="button" onClick={() => setMonto((m) => m + v)} className="h-10 rounded-xl bg-slate-900 border border-slate-800 text-slate-200 text-sm font-bold">+{v >= 1000 ? `${v / 1000} mil` : v}</button>
          ))}
        </div>
      </div>

      {atajos.length > 0 && (
        <div>
          <p className="text-slate-500 text-[11px] font-bold uppercase tracking-wide mb-1.5">Lo de siempre</p>
          <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-1 px-1 pb-1">
            {atajos.map((a) => (
              <button key={a.id} type="button" onClick={() => usarAtajo(a)}
                className={`shrink-0 h-16 w-[72px] rounded-2xl border flex flex-col items-center justify-center gap-1 ${atajo === a.id ? 'bg-rose-500/15 border-rose-500' : 'bg-slate-900 border-slate-800'}`}>
                <IconoFinanzas icono={a.icono} tamano="sm" tono={atajo === a.id ? 'gasto' : 'neutro'} />
                <span className="text-[10px] text-slate-300 font-semibold leading-none">{a.nombre}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {tipo !== 'transferencia' && (
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <p className="text-slate-500 text-[11px] font-bold uppercase tracking-wide">¿En qué?</p>
            <div className="flex gap-1 p-0.5 rounded-lg bg-slate-900 border border-slate-800">
              {([['personal', 'Personal'], ['empresa', 'Empresa']] as const).map(([id, txt]) => (
                <button key={id} type="button" onClick={() => setAmbito(id)} className={`h-7 px-2.5 rounded-md text-[11px] font-bold ${ambito === id ? 'bg-slate-700 text-white' : 'text-slate-500'}`}>{txt}</button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {visibles.map((x) => (
              <button key={x.id} type="button" onClick={() => { setCategoria(x.id); setAtajo(null); }}
                className={`min-h-[68px] rounded-2xl p-1.5 text-[10px] font-semibold leading-tight flex flex-col items-center justify-center gap-1 border ${categoria === x.id ? 'bg-white/10 border-white text-white' : 'bg-slate-900 border-slate-800 text-slate-400'}`}>
                <IconoFinanzas icono={x.icono} tamano="sm" tono={categoria === x.id ? tonoDe(tipo) : 'neutro'} />
                <span className={`line-clamp-2 text-center ${categoria === x.id ? 'text-white' : 'text-slate-300'}`}>{x.nombre}</span>
              </button>
            ))}
            {categorias.length > 7 && (
              <button type="button" onClick={() => setTodas((v) => !v)} className="min-h-[68px] rounded-2xl border border-dashed border-slate-700 text-slate-400 text-[11px] font-bold flex flex-col items-center justify-center gap-1">
                {todas ? <ChevronLeft className="w-4 h-4" /> : <Plus className="w-4 h-4" />}{todas ? 'Menos' : 'Más'}
              </button>
            )}
          </div>
        </div>
      )}

      <div>
        <p className="text-slate-500 text-[11px] font-bold uppercase tracking-wide mb-1.5">{tipo === 'ingreso' ? 'Entró a' : tipo === 'transferencia' ? 'Sale de' : 'Pagué con'}</p>
        <ChipsCuenta cuentas={cuentas} saldos={saldos} valor={cuenta} onCambio={setCuenta} />
        {tipo === 'transferencia' && (
          <>
            <p className="text-slate-500 text-[11px] font-bold uppercase tracking-wide mb-1.5 mt-3">Entra a</p>
            <ChipsCuenta cuentas={cuentas} saldos={saldos} valor={destino} onCambio={setDestino} excluir={cuenta} />
          </>
        )}
      </div>

      <div className="grid grid-cols-[auto_1fr] gap-2 items-center">
        <div className="flex gap-1 p-0.5 rounded-xl bg-slate-900 border border-slate-800">
          {([[hoyISO(), 'Hoy'], [ayerISO(), 'Ayer']] as const).map(([f, txt]) => (
            <button key={txt} type="button" onClick={() => setFecha(f)} className={`h-10 px-3 rounded-lg text-xs font-bold ${fecha === f ? 'bg-slate-700 text-white' : 'text-slate-500'}`}>{txt}</button>
          ))}
          <input type="date" value={fecha} onChange={(e) => e.target.value && setFecha(e.target.value)} aria-label="Otra fecha"
            className={`h-10 w-10 rounded-lg bg-transparent text-transparent [color-scheme:dark] ${fecha !== hoyISO() && fecha !== ayerISO() ? 'w-[120px] text-white text-xs px-1' : ''}`} />
        </div>
        <input value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Nota (opcional)" className="h-11 rounded-xl px-3 text-sm bg-slate-900 border border-slate-800 text-white outline-none focus:border-emerald-500 min-w-0" />
      </div>

      <button onClick={guardarAhora} disabled={guardando}
        className={`w-full h-14 rounded-2xl bg-gradient-to-r ${c.boton} text-white text-base font-black flex items-center justify-center gap-2 disabled:opacity-60 active:scale-[0.99]`}>
        {guardando ? <Loader2 className="w-5 h-5 animate-spin" /> : <Check className="w-5 h-5" />}
        {monto > 0 ? `Anotar ${etiqueta} de ${money(monto)}` : `Anotar ${etiqueta}`}
      </button>
    </Tarjeta>
  );
}

/** Lo que vence o llega pronto: un toque para pagarlo o marcarlo como recibido. */
function LoQueToca({ plan, puedeEditar, onRegistrar, onVerPlan }: { plan: PlanDelMes; puedeEditar: boolean; onRegistrar: (l: LineaPlan) => void; onVerPlan: () => void }) {
  const lineas = [...plan.gastos, ...plan.ingresos]
    .filter((l) => !l.hecho && (l.vencido || l.enRango || l.faltan <= 7))
    .sort((a, b) => Number(b.vencido) - Number(a.vencido) || a.faltan - b.faltan);
  const pendientes = [...plan.gastos, ...plan.ingresos].filter((l) => !l.hecho).length;
  return (
    <Tarjeta>
      <Titulo icono={CalendarClock} extra={<button onClick={onVerPlan} className="text-emerald-400 text-xs font-bold shrink-0">Ver plan</button>}>Lo que toca</Titulo>
      {lineas.length === 0 ? (
        <p className="text-slate-500 text-sm">{pendientes === 0 ? 'Todo el plan del mes está al día.' : `Nada en los próximos 7 días. Quedan ${pendientes} por más adelante.`}</p>
      ) : (
        <div className="divide-y divide-slate-800">
          {lineas.slice(0, 6).map((l) => {
            const ingreso = l.fijo.tipo === 'ingreso';
            const cuando = l.vencido ? `Venció el ${l.dia}` : l.enRango && l.desde < l.dia ? `Del ${l.desde} al ${l.dia}` : l.faltan === 0 ? 'Hoy' : `En ${l.faltan} días (día ${l.dia})`;
            return (
              <div key={l.fijo.id} className="flex items-center gap-3 py-2.5">
                <IconoFinanzas icono={categoriaDe(l.fijo.ambito, ingreso ? 'ingreso' : 'gasto', l.fijo.categoria).icono} tono={l.vencido ? 'gasto' : ingreso ? 'ingreso' : 'neutro'} tamano="sm" />
                <div className="flex-1 min-w-0">
                  <p className="text-white text-sm font-semibold truncate">{l.fijo.nombre}</p>
                  <p className={`text-[11px] ${l.vencido ? 'text-rose-400' : 'text-slate-500'}`}>{cuando} · {money(l.esperado)}</p>
                </div>
                {puedeEditar && (
                  <button onClick={() => onRegistrar(l)} className={`h-10 px-3.5 rounded-xl text-xs font-bold shrink-0 ${ingreso ? 'bg-emerald-500/15 text-emerald-300' : l.vencido ? 'bg-rose-500 text-white' : 'bg-slate-800 text-white'}`}>
                    {ingreso ? 'Ya llegó' : 'Pagué'}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Tarjeta>
  );
}

const ICONO_PESTANA: Record<Pestana, typeof Plus> = {
  mes: Wallet, plan: CalendarClock, movimientos: ArrowLeftRight, empresa: Building2, metas: Target, cuentas: Landmark, acceso: Users,
};

// ── Página ────────────────────────────────────────────────────────────────

type HojaAbierta =
  | { tipo: 'movimiento'; mov?: Partial<MovimientoFinanzas> }
  | { tipo: 'presupuesto' }
  | { tipo: 'meta'; meta?: MetaFinanzas; sugerida?: Partial<MetaFinanzas> }
  | { tipo: 'abonarMeta'; meta: MetaFinanzas }
  | { tipo: 'deuda'; deuda?: DeudaFinanzas }
  | { tipo: 'fijo'; fijo?: FijoFinanzas; tipoFijo?: 'gasto' | 'ingreso' }
  | { tipo: 'cuenta'; cuenta?: CuentaFinanzas };

export default function FinanzasPage() {
  const f = useContext(FuenteFinanzasCtx);
  fuenteActual = f;
  const empleado = useEmpleado(f);
  const [libro, setLibro] = useState<LibroFinanzas | null>(null);
  const [sinAcceso, setSinAcceso] = useState(false);
  const [datos, setDatos] = useState<DatosFinanzas>(VACIO);
  const [cargando, setCargando] = useState(true);
  const [mes, setMes] = useState(mesActual());
  const [pestana, setPestana] = useState<Pestana>('mes');
  const [hoja, setHoja] = useState<HojaAbierta | null>(null);
  const esPC = useIsDesktop();
  const [resumenAbierto, setResumenAbierto] = useState(false);
  /** Abre una sección del resumen (en el celular se abre encima). */
  const irA = (p: Pestana) => { setPestana(p); setResumenAbierto(true); };

  const puedeEditar = !!libro && libro.rol !== 'lector';

  const recargar = useCallback(async (l: LibroFinanzas) => {
    try {
      setDatos(await f.cargarDatos(l.id));
    } catch (e: any) {
      toast.error('No se pudieron cargar tus finanzas', { description: e?.message });
    }
  }, [f]);

  useEffect(() => {
    if (!empleado) return;
    let vivo = true;
    (async () => {
      try {
        const libros = await f.misLibros();
        if (!vivo) return;
        if (libros.length === 0) { setSinAcceso(true); return; }
        setLibro(libros[0]);
        await recargar(libros[0]);
      } catch (e: any) {
        toast.error('No se pudieron cargar tus finanzas', { description: e?.message });
      } finally {
        if (vivo) setCargando(false);
      }
    })();
    return () => { vivo = false; };
  }, [empleado?.id, recargar]);

  // El botón flotante anotó algo: se ve al instante.
  useEffect(() => {
    if (!libro) return;
    const alCambiar = () => { recargar(libro); };
    window.addEventListener(EVENTO_FINANZAS, alCambiar);
    return () => window.removeEventListener(EVENTO_FINANZAS, alCambiar);
  }, [libro, recargar]);

  // Caja del negocio para la pestaña Empresa (solo si el libro es de este negocio).
  const [caja, setCaja] = useState<null | { ingresos: number; gastos: number; costo: number; ventas: number }>(null);
  const [cargandoCaja, setCargandoCaja] = useState(false);
  const cajaDisponible = !!libro?.cliente_id && libro.cliente_id === empleado?.cliente_id;
  useEffect(() => {
    if (!cajaDisponible || !libro?.cliente_id) { setCaja(null); return; }
    let vivo = true;
    setCargandoCaja(true);
    const { desde, hasta } = rangoMes(mes);
    f.cargarCaja(libro.cliente_id, desde, hasta)
      .then((c) => { if (vivo) setCaja(c); })
      .catch(() => vivo && setCaja(null))
      .finally(() => vivo && setCargandoCaja(false));
    return () => { vivo = false; };
  }, [cajaDisponible, libro?.cliente_id, mes, f]);

  const saldos = useMemo(() => saldosPorCuenta(datos.cuentas, datos.movimientos), [datos]);
  const nombresCuentas = useMemo(() => new Map(datos.cuentas.map((c) => [c.id, c.nombre])), [datos.cuentas]);
  const personal = useMemo(() => resumenDelMes(datos.movimientos, mes, 'personal'), [datos, mes]);
  const delMes = useMemo(() => mesCompleto(datos.movimientos, mes), [datos, mes]);
  const plan = useMemo(() => planDelMes(datos, mes), [datos, mes]);
  const planHoy = useMemo(() => planDelMes(datos, mesActual()), [datos]);
  const diezmo = useMemo(() => diezmoDelMes(datos.movimientos, mes), [datos, mes]);
  const empresaManual = useMemo(() => resumenDelMes(datos.movimientos, mes, 'empresa'), [datos, mes]);
  const empresa = useMemo(() => utilidadEmpresa(caja ?? { ingresos: 0, gastos: 0, costo: 0 }, datos.movimientos, mes), [caja, datos, mes]);
  const reparto = useMemo(() => reparto5050(empresa.utilidad, empresa.retiros), [empresa]);
  const deudas = useMemo(() => datos.deudas.map((d) => ({ deuda: d, ...estadoDeuda(d, datos.movimientos) })), [datos]);
  const totalCuentas = datos.cuentas.filter((c) => c.activa).reduce((a, c) => a + (saldos.get(c.id) || 0), 0);
  const proyeccion = useMemo(() => proyeccionCierre(totalCuentas, plan, diezmo), [totalCuentas, plan, diezmo]);
  const consejos = useMemo(() => asesor(datos, mes, { saldos, plan, diezmo, proyeccion, reparto }), [datos, mes, saldos, plan, diezmo, proyeccion, reparto]);
  const esEsteMes = mes === mesActual();
  const mesPasado = mes < mesActual();
  const meDeben = deudas.filter((d) => d.deuda.tipo === 'me_deben' && !d.deuda.saldada).reduce((a, d) => a + d.saldo, 0);
  const debo = deudas.filter((d) => d.deuda.tipo === 'debo' && !d.deuda.saldada).reduce((a, d) => a + d.saldo, 0);
  const ahorro = datos.cuentas.find((c) => c.activa && (c.proposito === 'ahorro' || c.tipo === 'ahorro'));

  if (!empleado) return null;
  if (sinAcceso) return <Navigate to="/" replace />;

  const ejecutar = async (accion: () => Promise<void>, ok: string) => {
    if (!libro) return;
    try {
      await accion();
      toast.success(ok);
      setHoja(null);
      await recargar(libro);
    } catch (e: any) {
      toast.error('No se pudo guardar', { description: e?.message });
    }
  };

  /** Ingreso o gasto de una línea del plan, con el valor esperado listo para cambiarlo por el real. */
  const registrarLinea = (l: LineaPlan) => setHoja({
    tipo: 'movimiento',
    mov: {
      tipo: l.fijo.tipo === 'ingreso' ? 'ingreso' : 'gasto', ambito: l.fijo.ambito, categoria: l.fijo.categoria, monto: l.esperado,
      cuenta_id: l.fijo.cuenta_id, descripcion: l.fijo.nombre, fijo_id: l.fijo.id, fecha: fechaDelMes(mes, l.dia),
    },
  });

  const alAccion = (c: Consejo) => {
    const a = c.accion;
    if (!a) return;
    const linea = a.fijoId ? [...plan.ingresos, ...plan.gastos].find((l) => l.fijo.id === a.fijoId) : undefined;
    if ((a.tipo === 'cobrar' || a.tipo === 'pagar') && linea) return registrarLinea(linea);
    if (a.tipo === 'anotar') return setHoja({ tipo: 'movimiento' });
    if (a.tipo === 'revisar') return irA('movimientos');
    if (a.tipo === 'cuentas') return irA('cuentas');
    if (a.tipo === 'diezmo') return setHoja({ tipo: 'movimiento', mov: { tipo: 'gasto', ambito: 'personal', categoria: CATEGORIA_DIEZMO, monto: diezmo.pendiente, descripcion: 'Diezmo del mes' } });
    if (a.tipo === 'ahorrar') return setHoja({ tipo: 'movimiento', mov: { tipo: 'transferencia', cuenta_destino_id: ahorro?.id ?? null, descripcion: 'Ahorro del mes' } });
    if (a.tipo === 'meta') return setHoja({ tipo: 'meta', sugerida: { nombre: 'Fondo de emergencia', objetivo: Math.round((plan.gastoFijoEsperado + plan.variableEsperado) * 3) } });
  };

  const entregarDiezmo = () => alAccion({ id: 'diezmo', nivel: 'idea', titulo: '', texto: '', accion: { tipo: 'diezmo', etiqueta: '' } });
  const alertas = consejos.filter((c) => c.nivel === 'alerta').length;

  const alertasArriba = consejos.filter((c) => c.nivel === 'alerta' || c.nivel === 'aviso').slice(0, 3);

  const selectorMes = (
    <div className="flex items-center justify-between gap-2">
      <button onClick={() => setMes(moverMes(mes, -1))} className="h-10 w-10 rounded-full bg-slate-900 border border-slate-800 flex items-center justify-center text-slate-300" aria-label="Mes anterior"><ChevronLeft className="w-4 h-4" /></button>
      <button onClick={() => setMes(mesActual())} className="text-white font-bold">{nombreMes(mes)}{!esEsteMes && <span className="block text-emerald-400 text-[11px]">Volver a este mes</span>}</button>
      <button onClick={() => setMes(moverMes(mes, 1))} className="h-10 w-10 rounded-full bg-slate-900 border border-slate-800 flex items-center justify-center text-slate-300" aria-label="Mes siguiente"><ChevronRight className="w-4 h-4" /></button>
    </div>
  );

  const botonesPestana = (
    <div className="grid grid-cols-4 lg:grid-cols-7 gap-2">
      {PESTANAS.filter(([id]) => id !== 'acceso' || libro?.rol === 'dueno').map(([id, txt]) => {
        const Icono = ICONO_PESTANA[id];
        return (
          <button key={id} onClick={() => setPestana(id)}
            className={`relative h-16 rounded-2xl border text-[11px] font-bold flex flex-col items-center justify-center gap-1 ${pestana === id ? 'bg-emerald-500 border-emerald-500 text-white' : 'bg-slate-900 border-slate-800 text-slate-400'}`}>
            <Icono className="w-5 h-5" />{txt}
            {id === 'mes' && alertas > 0 && <span className="absolute top-1.5 right-1.5 min-w-5 h-5 px-1 rounded-full bg-rose-500 text-white text-[10px] flex items-center justify-center">{alertas}</span>}
          </button>
        );
      })}
    </div>
  );

  const contenidoResumen = (
    <div className="space-y-3">
          {pestana === 'mes' && (
            <>
              {/* Cada mes es un libro aparte: del día 1 al último arranca en $0. */}
              <div className="rounded-3xl p-5 bg-gradient-to-br from-emerald-600 to-teal-800 shadow-xl shadow-emerald-500/10">
                <p className="text-white/80 text-xs font-bold uppercase tracking-wide">
                  {mesPasado ? `Así cerraste ${nombreMes(mes).toLowerCase()}` : esEsteMes ? `Tu ${nombreMes(mes).toLowerCase()} · arrancó en $0` : nombreMes(mes)}
                </p>
                <p className="text-white/80 text-sm mt-2">{delMes.queda >= 0 ? 'Te queda' : 'Gastaste de más'}</p>
                <p className="text-white text-4xl font-black leading-tight">{money(Math.abs(delMes.queda))}</p>
                <div className="grid grid-cols-2 gap-2 mt-4">
                  <div className="rounded-2xl bg-black/15 p-3">
                    <p className="text-white/75 text-[11px] font-semibold flex items-center gap-1"><ArrowUpRight className="w-3.5 h-3.5" /> Entró</p>
                    <p className="text-white text-lg font-black">{money(delMes.entro)}</p>
                  </div>
                  <div className="rounded-2xl bg-black/15 p-3">
                    <p className="text-white/75 text-[11px] font-semibold flex items-center gap-1"><ArrowDownRight className="w-3.5 h-3.5" /> Salió</p>
                    <p className="text-white text-lg font-black">{money(delMes.salio)}</p>
                  </div>
                </div>
                {delMes.salio > 0 && <p className="text-white/75 text-xs mt-3">Gastas en promedio {money(delMes.promedioDiario)} al día</p>}
              </div>

              {!mesPasado && (
                <Tarjeta>
                  <Titulo icono={TrendingUp}>Así cerrarías {nombreMes(mes).toLowerCase()}</Titulo>
                  <p className={`text-3xl font-black ${proyeccion.alCierre >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>{money(proyeccion.alCierre)}</p>
                  <p className="text-slate-500 text-xs mb-3">en tus cuentas el último día, si todo sale como está en el plan</p>
                  <div className="space-y-1.5 text-sm">
                    <Fila t="Hoy en tus cuentas" v={proyeccion.saldoHoy} />
                    <Fila t="Por cobrar este mes" v={proyeccion.porCobrar} />
                    <Fila t="Gastos fijos por pagar" v={-proyeccion.fijosPorPagar} />
                    <Fila t="Lo que queda de tus topes" v={-proyeccion.variablesPorGastar} />
                    {proyeccion.diezmoPendiente > 0 && <Fila t="Diezmo por entregar" v={-proyeccion.diezmoPendiente} />}
                  </div>
                  {datos.fijos.length === 0 && <p className="text-slate-500 text-xs mt-3">Arma tu plan en la pestaña «Plan del mes» para que esta cuenta sea exacta.</p>}
                </Tarjeta>
              )}

              {consejos.length > 0 && (
                <Tarjeta>
                  <Titulo icono={Lightbulb}>Tu asesor del mes</Titulo>
                  <div className="space-y-2">
                    {consejos.slice(0, 8).map((c) => <TarjetaConsejo key={c.id} c={c} onAccion={puedeEditar ? () => alAccion(c) : undefined} />)}
                  </div>
                </Tarjeta>
              )}

              {delMes.porRevisar.length > 0 && (
                <Tarjeta className="border-amber-500/40">
                  <Titulo icono={Inbox}>De tus billeteras, por revisar ({delMes.porRevisar.length})</Titulo>
                  <p className="text-slate-500 text-xs -mt-2 mb-2">Llegaron solos. Tócalos para cambiar la categoría, o «Listo» si está bien.</p>
                  <div className="divide-y divide-slate-800">
                    {delMes.porRevisar.slice(0, 6).map((m) => (
                      <div key={m.id} className="flex items-center gap-2">
                        <div className="flex-1 min-w-0"><FilaMovimiento m={m} cuentas={nombresCuentas} onClick={() => puedeEditar && setHoja({ tipo: 'movimiento', mov: m })} /></div>
                        {puedeEditar && (
                          <button aria-label="Está bien así" onClick={() => ejecutar(() => fuente().guardar('finanzas_movimientos', libro!.id, { id: m.id, por_revisar: false }), 'Revisado')}
                            className="h-9 px-3 rounded-xl bg-emerald-500/15 text-emerald-400 text-xs font-bold flex items-center gap-1"><Check className="w-3.5 h-3.5" /> Listo</button>
                        )}
                      </div>
                    ))}
                  </div>
                </Tarjeta>
              )}

              {libro && puedeEditar && esEsteMes && <LecturaBilleteras libroId={libro.id} />}

              <div className="grid sm:grid-cols-2 gap-3">
                <Tarjeta>
                  <Titulo icono={Church}>Diezmo</Titulo>
                  <p className="text-2xl font-black text-white">{money(diezmo.diezmo)}</p>
                  <p className="text-slate-500 text-xs">10 % de lo que te entró a ti ({money(diezmo.base)})</p>
                  <div className="mt-3"><Barra porcentaje={diezmo.diezmo ? (diezmo.entregado / diezmo.diezmo) * 100 : 0} color="bg-amber-400" /></div>
                  <p className="text-slate-400 text-xs mt-1.5">{diezmo.pendiente > 0 ? `Por entregar ${money(diezmo.pendiente)}` : diezmo.diezmo > 0 ? 'Al día' : 'Aún no hay ingresos personales este mes'}</p>
                  {puedeEditar && diezmo.pendiente > 0 && (
                    <button onClick={entregarDiezmo} className="mt-3 h-9 px-3 rounded-xl bg-amber-400/15 text-amber-300 text-xs font-bold">Entregar diezmo</button>
                  )}
                </Tarjeta>
                <Tarjeta>
                  <Titulo icono={Scale}>Regla 50/50 de la empresa</Titulo>
                  {cargandoCaja ? <Loader2 className="w-4 h-4 text-slate-500 animate-spin" /> : (
                    <>
                      <p className={`text-2xl font-black ${empresa.utilidad >= 0 ? 'text-white' : 'text-rose-400'}`}>{money(empresa.utilidad)}</p>
                      <p className="text-slate-500 text-xs">utilidad de la empresa este mes</p>
                      <div className="mt-3"><Barra porcentaje={reparto.porcentajeRetirado * 2} color={reparto.puedesRetirar < 0 ? 'bg-rose-500' : 'bg-emerald-500'} /></div>
                      <p className="text-slate-400 text-xs mt-1.5">
                        Retiraste {money(reparto.retirado)} · {reparto.utilidad > 0 ? (reparto.puedesRetirar >= 0 ? `puedes llevarte ${money(reparto.puedesRetirar)} más` : `te pasaste ${money(-reparto.puedesRetirar)}`) : 'sin utilidad aún'}
                      </p>
                    </>
                  )}
                </Tarjeta>
              </div>

              <Tarjeta>
                <Titulo icono={Wallet}>¿En qué se fue tu plata?</Titulo>
                {personal.porCategoria.length === 0 ? <p className="text-slate-500 text-sm">{esEsteMes ? 'Aún no anotas gastos personales este mes.' : 'Sin gastos personales ese mes.'}</p> : (
                  <div className="space-y-3">
                    {personal.porCategoria.slice(0, 7).map(({ categoria, total }) => (
                      <div key={categoria.id} className="flex items-center gap-3">
                        <IconoFinanzas icono={categoria.icono} tamano="sm" />
                        <div className="flex-1 min-w-0">
                          <div className="flex justify-between text-sm mb-1"><span className="text-slate-300 truncate">{categoria.nombre}</span><span className="text-white font-semibold">{money(total)}</span></div>
                          <Barra porcentaje={(total / personal.gastos) * 100} color="bg-emerald-500" />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Tarjeta>

              <Tarjeta>
                <Titulo icono={CalendarClock} extra={delMes.movimientos.length > 6 ? <button onClick={() => setPestana('movimientos')} className="text-emerald-400 text-xs font-bold shrink-0">Ver todo</button> : undefined}>
                  Lo último del mes
                </Titulo>
                {delMes.movimientos.length === 0 ? <p className="text-slate-500 text-sm">Nada todavía. Usa el botón + para anotar.</p> : (
                  <div className="divide-y divide-slate-800">
                    {delMes.movimientos.slice(0, 6).map((m) => <FilaMovimiento key={m.id} m={m} cuentas={nombresCuentas} onClick={() => puedeEditar && setHoja({ tipo: 'movimiento', mov: m })} />)}
                  </div>
                )}
              </Tarjeta>
            </>
          )}

          {pestana === 'plan' && (
            <>
              <div className="grid grid-cols-3 gap-2">
                <Resumen titulo="Te entra" esperado={plan.ingresoEsperado} real={plan.ingresoRecibido} color="text-emerald-400" />
                <Resumen titulo="Fijos" esperado={plan.gastoFijoEsperado} real={plan.gastoFijoPagado} color="text-rose-400" />
                <Resumen titulo="Variables" esperado={plan.variableEsperado} real={plan.variableGastado} color="text-amber-400" />
              </div>
              <p className="text-slate-500 text-xs px-1">Arriba, el promedio que esperas; abajo, lo real que ya llegó o pagaste. Toca una línea para cambiarla.</p>

              <Tarjeta>
                <Titulo icono={ArrowUpRight} extra={puedeEditar ? <button onClick={() => setHoja({ tipo: 'fijo', tipoFijo: 'ingreso' })} className="text-emerald-400 text-xs font-bold flex items-center gap-1 shrink-0"><Plus className="w-3.5 h-3.5" /> Agregar</button> : undefined}>
                  Lo que te entra
                </Titulo>
                {plan.ingresos.length === 0 ? <Vacio texto="Agrega las cuotas de tus clientes y lo que esperas recibir." /> : (
                  <div className="divide-y divide-slate-800">{plan.ingresos.map((l) => <LineaDelPlan key={l.fijo.id} l={l} puedeEditar={puedeEditar} onEditar={() => setHoja({ tipo: 'fijo', fijo: l.fijo })} onRegistrar={() => registrarLinea(l)} />)}</div>
                )}
              </Tarjeta>

              <Tarjeta>
                <Titulo icono={CalendarClock} extra={puedeEditar ? <button onClick={() => setHoja({ tipo: 'fijo', tipoFijo: 'gasto' })} className="text-emerald-400 text-xs font-bold flex items-center gap-1 shrink-0"><Plus className="w-3.5 h-3.5" /> Agregar</button> : undefined}>
                  Gastos fijos
                </Titulo>
                {plan.gastos.length === 0 ? <Vacio texto="Arriendo, servicios, internet, cuotas: lo que pagas cada mes." /> : (
                  <div className="divide-y divide-slate-800">{plan.gastos.map((l) => <LineaDelPlan key={l.fijo.id} l={l} puedeEditar={puedeEditar} onEditar={() => setHoja({ tipo: 'fijo', fijo: l.fijo })} onRegistrar={() => registrarLinea(l)} />)}</div>
                )}
              </Tarjeta>

              <Tarjeta>
                <Titulo icono={Target} extra={puedeEditar ? <button onClick={() => setHoja({ tipo: 'presupuesto' })} className="text-emerald-400 text-xs font-bold flex items-center gap-1 shrink-0"><Plus className="w-3.5 h-3.5" /> Agregar</button> : undefined}>
                  Gastos variables (topes del mes)
                </Titulo>
                {plan.variables.length === 0 ? <Vacio texto="Mercado, transporte, gastos hormiga: ponles un tope y lo real se suma solo." /> : (
                  <div className="space-y-3">
                    {plan.variables.map((p) => (
                      <div key={p.presupuesto.id} className="flex items-center gap-3">
                        <IconoFinanzas icono={p.categoria.icono} tamano="sm" />
                        <div className="flex-1 min-w-0">
                          <div className="flex justify-between text-sm mb-1 gap-2">
                            <span className="text-slate-300 truncate">{p.categoria.nombre}</span>
                            <span className="text-white font-semibold whitespace-nowrap">{money(p.gastado)} <span className="text-slate-500 font-normal">de {money(p.presupuesto.monto_mensual)}</span></span>
                          </div>
                          <Barra porcentaje={p.porcentaje} color={p.estado === 'pasado' ? 'bg-rose-500' : p.estado === 'cerca' ? 'bg-amber-500' : 'bg-emerald-500'} />
                        </div>
                        {puedeEditar && <button onClick={() => ejecutar(() => fuente().borrar('finanzas_presupuestos', libro!.id, p.presupuesto.id), 'Tope quitado')} className="text-slate-600" aria-label="Quitar"><Trash2 className="w-4 h-4" /></button>}
                      </div>
                    ))}
                  </div>
                )}
              </Tarjeta>
            </>
          )}

          {pestana === 'movimientos' && (
            <ListaMovimientos datos={datos} mes={mes} cuentas={nombresCuentas} puedeEditar={puedeEditar} onEditar={(m) => setHoja({ tipo: 'movimiento', mov: m })} />
          )}

          {pestana === 'empresa' && (
            <>
              {!cajaDisponible && <Tarjeta><p className="text-slate-400 text-sm">Las ventas de la caja solo se ven entrando con un usuario del negocio. Aquí salen los movimientos de empresa que registres.</p></Tarjeta>}
              <Tarjeta>
                <Titulo icono={Building2}>Utilidad real de {nombreMes(mes).toLowerCase()}</Titulo>
                {cargandoCaja ? <Loader2 className="w-5 h-5 text-slate-500 animate-spin" /> : (
                  <div className="space-y-1.5 text-sm">
                    <Fila t={`Ventas de la caja${caja ? ` (${caja.ventas})` : ''}`} v={empresa.ventas} />
                    <Fila t="Costo de lo vendido" v={-empresa.costoVentas} />
                    <Fila t="Gastos registrados en la caja" v={-empresa.gastosCaja} />
                    <Fila t="Ingresos anotados aquí" v={empresa.ingresosExtra} />
                    <Fila t="Gastos anotados aquí" v={-empresa.gastosExtra} />
                    <div className="border-t border-slate-800 pt-2 mt-2"><Fila t="Utilidad" v={empresa.utilidad} fuerte /></div>
                    <p className="text-slate-500 text-xs">Margen {Math.round(empresa.margen)} %</p>
                  </div>
                )}
              </Tarjeta>
              <Tarjeta>
                <Titulo icono={Scale}>Regla 50/50</Titulo>
                <div className="space-y-1.5 text-sm">
                  <Fila t="La mitad para ti" v={reparto.paraTi} />
                  <Fila t="La mitad para hacer crecer la empresa" v={reparto.paraEmpresa} />
                  <Fila t="Lo que ya retiraste" v={-reparto.retirado} />
                  <div className="border-t border-slate-800 pt-2 mt-2"><Fila t={reparto.puedesRetirar >= 0 ? 'Aún puedes retirar' : 'Retiraste de más'} v={reparto.puedesRetirar} fuerte /></div>
                </div>
                <p className="text-slate-500 text-xs mt-3">Para pasar plata de la empresa a tu bolsillo, anota un ingreso personal con la categoría «Retiro de la empresa». Si cobras las mensualidades también en la caja, no las anotes aquí: se sumarían dos veces.</p>
              </Tarjeta>
              <Tarjeta>
                <Titulo icono={ArrowDownRight}>Gastos de la empresa anotados aquí</Titulo>
                {empresaManual.porCategoria.length === 0 ? <p className="text-slate-500 text-sm">Nada este mes.</p> : (
                  <div className="space-y-2">
                    {empresaManual.porCategoria.map(({ categoria, total }) => (
                      <div key={categoria.id} className="flex items-center gap-3 text-sm">
                        <IconoFinanzas icono={categoria.icono} tamano="sm" />
                        <span className="flex-1 text-slate-300">{categoria.nombre}</span>
                        <span className="text-white font-semibold">{money(total)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </Tarjeta>
            </>
          )}

          {pestana === 'metas' && (
            <>
              <Tarjeta>
                <Titulo icono={Target} extra={puedeEditar ? <button onClick={() => setHoja({ tipo: 'meta' })} className="text-emerald-400 text-xs font-bold flex items-center gap-1 shrink-0"><Plus className="w-3.5 h-3.5" /> Nueva</button> : undefined}>Metas de ahorro</Titulo>
                {datos.metas.length === 0 && <Vacio texto="Fondo de emergencia, un viaje, un equipo nuevo: crea la meta y ve abonándole." />}
                <div className="space-y-4">
                  {datos.metas.map((m) => {
                    const pct = (m.ahorrado / m.objetivo) * 100;
                    const cuota = cuotaMensualMeta(m);
                    return (
                      <div key={m.id}>
                        <div className="flex justify-between items-start gap-3">
                          <button className="text-left min-w-0" onClick={() => puedeEditar && setHoja({ tipo: 'meta', meta: m })}>
                            <p className="text-white font-semibold text-sm truncate">{m.nombre}</p>
                            <p className="text-slate-500 text-xs">{money(m.ahorrado)} de {money(m.objetivo)}{m.fecha_limite ? ` · para el ${fechaCorta(m.fecha_limite)} de ${m.fecha_limite.slice(0, 4)}` : ''}</p>
                          </button>
                          {puedeEditar && <button onClick={() => setHoja({ tipo: 'abonarMeta', meta: m })} className="h-8 px-3 rounded-full bg-emerald-500/15 text-emerald-400 text-xs font-bold shrink-0">Abonar</button>}
                        </div>
                        <div className="mt-2"><Barra porcentaje={pct} color="bg-emerald-500" /></div>
                        <p className="text-slate-400 text-xs mt-1">{pct >= 100 ? 'Meta cumplida' : `${Math.round(pct)} %${cuota ? ` · ahorra ${money(cuota)} al mes para llegar` : ''}`}</p>
                      </div>
                    );
                  })}
                </div>
              </Tarjeta>

              <Tarjeta>
                <Titulo icono={HandCoins} extra={puedeEditar ? <button onClick={() => setHoja({ tipo: 'deuda' })} className="text-emerald-400 text-xs font-bold flex items-center gap-1 shrink-0"><Plus className="w-3.5 h-3.5" /> Nueva</button> : undefined}>
                  Deudas · te deben {money(meDeben)} · debes {money(debo)}
                </Titulo>
                {deudas.length === 0 && <Vacio texto="Sin deudas anotadas." />}
                <div className="space-y-4">
                  {deudas.map(({ deuda, abonado, saldo }) => (
                    <div key={deuda.id} className={deuda.saldada ? 'opacity-60' : ''}>
                      <div className="flex justify-between items-start gap-3">
                        <button className="text-left min-w-0" onClick={() => puedeEditar && setHoja({ tipo: 'deuda', deuda })}>
                          <p className={`text-[10px] font-bold uppercase ${deuda.tipo === 'debo' ? 'text-rose-400' : 'text-sky-400'}`}>{deuda.tipo === 'debo' ? 'Debo' : 'Me deben'} · {deuda.ambito}</p>
                          <p className="text-white font-semibold text-sm truncate">{deuda.persona}{deuda.concepto ? ` · ${deuda.concepto}` : ''}</p>
                          <p className="text-slate-500 text-xs">Abonado {money(abonado)} de {money(deuda.monto)}{deuda.vence ? ` · vence ${fechaCorta(deuda.vence)}` : ''}</p>
                        </button>
                        <div className="text-right shrink-0">
                          <p className="text-white font-black text-sm">{money(saldo)}</p>
                          {!deuda.saldada && saldo > 0 && puedeEditar && (
                            <button className="mt-1 h-7 px-3 rounded-full bg-emerald-500/15 text-emerald-400 text-xs font-bold"
                              onClick={() => setHoja({ tipo: 'movimiento', mov: { tipo: deuda.tipo === 'debo' ? 'gasto' : 'ingreso', ambito: deuda.ambito, categoria: deuda.tipo === 'debo' ? 'deudas' : 'cobro_deuda', monto: saldo, descripcion: `${deuda.tipo === 'debo' ? 'Abono a' : 'Abono de'} ${deuda.persona}`, deuda_id: deuda.id } })}>
                              Abonar
                            </button>
                          )}
                          {deuda.saldada && <p className="text-emerald-400 text-xs font-bold mt-1">Saldada</p>}
                        </div>
                      </div>
                      <div className="mt-2"><Barra porcentaje={(abonado / deuda.monto) * 100} color={deuda.tipo === 'debo' ? 'bg-rose-500' : 'bg-sky-500'} /></div>
                    </div>
                  ))}
                </div>
              </Tarjeta>
            </>
          )}

          {pestana === 'cuentas' && (
            <>
              <Tarjeta>
                <Titulo icono={Landmark} extra={<span className="text-white font-black shrink-0">{money(totalCuentas)}</span>}>Tus cuentas hoy</Titulo>
                <p className="text-slate-500 text-xs -mt-2 mb-3">Este saldo no se reinicia cada mes: es la plata que tienes. Toca una cuenta para poner su saldo real.</p>
                <div className="divide-y divide-slate-800">
                  {datos.cuentas.filter((c) => c.activa).map((c) => (
                    <button key={c.id} onClick={() => puedeEditar && setHoja({ tipo: 'cuenta', cuenta: c })} className="w-full flex items-center gap-3 py-2.5 text-left">
                      <IconoFinanzas icono={esTarjeta(c) ? 'tarjeta' : c.proposito === 'ahorro' ? 'mano' : c.tipo === 'efectivo' ? 'billete' : c.proposito === 'recibir' ? 'mensualidad' : 'banco'} tono={c.proposito === 'cerrar' ? 'gasto' : 'neutro'} />
                      <span className="flex-1 min-w-0">
                        <span className="block text-white text-sm font-semibold truncate">{c.nombre}</span>
                        <span className={`block text-[11px] ${c.proposito === 'cerrar' ? 'text-rose-400' : 'text-slate-500'}`}>{esTarjeta(c) ? 'Tarjeta de crédito' : nombreProposito(c.proposito) || c.tipo}</span>
                      </span>
                      <span className={`font-black text-sm ${(saldos.get(c.id) || 0) < 0 ? 'text-rose-400' : 'text-white'}`}>{money(saldos.get(c.id) || 0)}</span>
                      {puedeEditar && <Pencil className="w-3.5 h-3.5 text-slate-600" />}
                    </button>
                  ))}
                </div>
              </Tarjeta>
              {datos.cuentas.filter((c) => c.activa && esTarjeta(c)).map((c) => <EstadoTarjetaCard key={c.id} t={estadoTarjeta(c, saldos.get(c.id) || 0, datos.movimientos)} />)}
              {puedeEditar && (
                <div className="grid grid-cols-2 gap-2">
                  <BotonAgregar texto="Nueva cuenta" onClick={() => setHoja({ tipo: 'cuenta' })} />
                  <button onClick={() => setHoja({ tipo: 'movimiento', mov: { tipo: 'transferencia' } })} className="h-11 rounded-xl border border-slate-700 text-sky-300 text-sm font-bold flex items-center justify-center gap-2">
                    <ArrowLeftRight className="w-4 h-4" /> Entre mis cuentas
                  </button>
                </div>
              )}
              {datos.cuentas.some((c) => !c.activa) && (
                <p className="text-slate-600 text-xs px-1">Cerradas: {datos.cuentas.filter((c) => !c.activa).map((c) => c.nombre).join(', ')}</p>
              )}
            </>
          )}

          {pestana === 'acceso' && libro?.rol === 'dueno' && <Acceso libroId={libro.id} miId={empleado.id} />}
    </div>
  );

  // Arriba de todo: cuánto tienes, cuánto te queda del mes y cómo cierras.
  const saldoArriba = (
    <button onClick={() => !esPC && irA('mes')} className="w-full text-left rounded-3xl p-4 bg-gradient-to-br from-emerald-600 to-teal-800 shadow-xl shadow-emerald-500/10">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-white/75 text-xs font-semibold">Tienes hoy</p>
          <p className="text-white text-3xl font-black leading-tight">{money(totalCuentas)}</p>
        </div>
        {!esPC && <span className="text-white/80 text-[11px] font-semibold flex items-center gap-1 shrink-0 mt-1">Toca para ver más <ChevronRight className="w-3.5 h-3.5" /></span>}
      </div>
      <div className="grid grid-cols-3 gap-2 mt-3">
        <div className="rounded-xl bg-black/15 p-2"><p className="text-white/70 text-[10px] font-semibold">Entró</p><p className="text-white text-sm font-black">{money(delMes.entro)}</p></div>
        <div className="rounded-xl bg-black/15 p-2"><p className="text-white/70 text-[10px] font-semibold">Salió</p><p className="text-white text-sm font-black">{money(delMes.salio)}</p></div>
        <div className="rounded-xl bg-black/15 p-2"><p className="text-white/70 text-[10px] font-semibold">Cierras en</p><p className={`text-sm font-black ${proyeccion.alCierre >= 0 ? 'text-white' : 'text-rose-200'}`}>{money(proyeccion.alCierre)}</p></div>
      </div>
    </button>
  );

  const inicio = (
    <div className="space-y-3">
      {saldoArriba}
      {libro && puedeEditar && <Anotar libroId={libro.id} datos={datos} saldos={saldos} empleadoId={empleado.id} onGuardado={() => recargar(libro)} />}
      <LoQueToca plan={planHoy} puedeEditar={puedeEditar} onRegistrar={registrarLinea} onVerPlan={() => irA('plan')} />
      {!esPC && alertasArriba.length > 0 && (
        <div className="space-y-2">
          {alertasArriba.map((c) => <TarjetaConsejo key={c.id} c={c} onAccion={puedeEditar ? () => alAccion(c) : undefined} />)}
          {consejos.length > alertasArriba.length && (
            <button onClick={() => irA('mes')} className="w-full h-10 rounded-xl border border-slate-800 text-slate-300 text-xs font-bold">Ver los {consejos.length} consejos del asesor</button>
          )}
        </div>
      )}
      {delMes.porRevisar.length > 0 && (
        <button onClick={() => irA('mes')} className="w-full h-12 rounded-2xl border border-amber-500/40 bg-amber-500/10 text-amber-200 text-sm font-bold flex items-center justify-center gap-2">
          <Inbox className="w-4 h-4" /> {delMes.porRevisar.length} de tus billeteras por revisar
        </button>
      )}
      <Tarjeta>
        <Titulo icono={CalendarClock} extra={<button onClick={() => irA('movimientos')} className="text-emerald-400 text-xs font-bold shrink-0">Ver todo</button>}>Lo último que anotaste</Titulo>
        {datos.movimientos.length === 0 ? <p className="text-slate-500 text-sm">Nada todavía. Anota arriba tu primer gasto o ingreso.</p> : (
          <div className="divide-y divide-slate-800">
            {datos.movimientos.slice(0, 5).map((m) => <FilaMovimiento key={m.id} m={m} cuentas={nombresCuentas} onClick={() => puedeEditar && setHoja({ tipo: 'movimiento', mov: m })} />)}
          </div>
        )}
      </Tarjeta>
    </div>
  );

  const encabezado = (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-white text-xl font-black flex items-center gap-2"><PiggyBank className="w-5 h-5 text-emerald-400" /> Mis finanzas</h1>
        <p className="text-slate-400 text-xs truncate">Tu plata y la de la empresa, solo para ti{libro?.rol === 'lector' ? ' · solo lectura' : ''}</p>
      </div>
      {!esPC && (
        <button onClick={() => irA(pestana)} className="relative h-11 px-4 rounded-full bg-slate-900 border border-slate-700 text-white text-sm font-bold flex items-center gap-2 shrink-0" aria-label="Abrir el resumen">
          <LayoutDashboard className="w-4 h-4 text-emerald-400" /> Resumen
          {alertas > 0 && <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-rose-500 text-white text-[10px] flex items-center justify-center">{alertas}</span>}
        </button>
      )}
    </div>
  );

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 pb-28">
      {cargando ? (
        <div className="flex justify-center py-24"><Loader2 className="w-6 h-6 text-emerald-400 animate-spin" /></div>
      ) : esPC ? (
        // En el PC todo a la vista: anotar a la izquierda y el resumen a la derecha.
        <div className="px-6 pt-6 max-w-7xl mx-auto space-y-4">
          {encabezado}
          <div className="grid grid-cols-[minmax(360px,420px)_1fr] gap-6 items-start">
            <div className="sticky top-4 max-h-[calc(100vh-2rem)] overflow-y-auto no-scrollbar pb-4">{inicio}</div>
            <div className="space-y-3 min-w-0">
              {selectorMes}
              {botonesPestana}
              {contenidoResumen}
            </div>
          </div>
        </div>
      ) : (
        <div className="px-4 pt-5 space-y-3 max-w-xl mx-auto">
          {encabezado}
          {inicio}
        </div>
      )}

      {/* En el celular el resumen va guardado detrás de un botón y se abre encima. */}
      {!esPC && resumenAbierto && !cargando && (
        <div className="fixed inset-0 z-[45] bg-slate-950 overflow-y-auto">
          <div className="sticky top-0 z-10 bg-slate-950/95 backdrop-blur border-b border-slate-800 px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-3 space-y-3">
            <div className="flex items-center gap-3">
              <button onClick={() => setResumenAbierto(false)} className="h-11 px-4 rounded-full bg-emerald-500 text-white text-sm font-bold flex items-center gap-2" aria-label="Volver a anotar">
                <ArrowLeft className="w-4 h-4" /> Anotar
              </button>
              <p className="text-white font-black text-lg">Resumen</p>
            </div>
            {selectorMes}
          </div>
          <div className="px-4 pt-3 pb-[calc(2rem+env(safe-area-inset-bottom))] space-y-3 max-w-xl mx-auto">
            {botonesPestana}
            {contenidoResumen}
          </div>
        </div>
      )}

      {hoja?.tipo === 'movimiento' && libro && (
        <FormMovimiento libroId={libro.id} datos={datos} inicial={hoja.mov} onCerrar={() => setHoja(null)} ejecutar={ejecutar} empleadoId={empleado.id} />
      )}
      {hoja?.tipo === 'presupuesto' && libro && <FormPresupuesto libroId={libro.id} onCerrar={() => setHoja(null)} ejecutar={ejecutar} />}
      {hoja?.tipo === 'meta' && libro && <FormMeta libroId={libro.id} meta={hoja.meta} sugerida={hoja.sugerida} onCerrar={() => setHoja(null)} ejecutar={ejecutar} />}
      {hoja?.tipo === 'abonarMeta' && libro && <FormAbonoMeta libroId={libro.id} meta={hoja.meta} onCerrar={() => setHoja(null)} ejecutar={ejecutar} />}
      {hoja?.tipo === 'deuda' && libro && <FormDeuda libroId={libro.id} deuda={hoja.deuda} onCerrar={() => setHoja(null)} ejecutar={ejecutar} />}
      {hoja?.tipo === 'fijo' && libro && <FormFijo libroId={libro.id} fijo={hoja.fijo} tipoNuevo={hoja.tipoFijo} datos={datos} mes={mes} onCerrar={() => setHoja(null)} ejecutar={ejecutar} />}
      {hoja?.tipo === 'cuenta' && libro && <FormCuenta libroId={libro.id} cuenta={hoja.cuenta} saldoHoy={hoja.cuenta ? saldos.get(hoja.cuenta.id) || 0 : 0} onCerrar={() => setHoja(null)} ejecutar={ejecutar} />}
    </div>
  );
}

/** La vista de prueba no tiene sesión: usa el empleado de la fuente. */
function useEmpleado(f: FuenteFinanzas): { id: string; cliente_id: string } | null {
  let auth: ReturnType<typeof usePwaAuth> | null = null;
  try { auth = usePwaAuth(); } catch { auth = null; }
  return f.empleado !== undefined ? f.empleado : auth?.empleado ?? null;
}

type Ejecutar = (accion: () => Promise<void>, ok: string) => Promise<void>;

const ESTILO_CONSEJO = {
  alerta: { icono: TriangleAlert, caja: 'border-rose-500/30 bg-rose-500/5', color: 'text-rose-400' },
  aviso: { icono: BellRing, caja: 'border-amber-500/30 bg-amber-500/5', color: 'text-amber-400' },
  idea: { icono: Lightbulb, caja: 'border-sky-500/25 bg-sky-500/5', color: 'text-sky-400' },
  bien: { icono: CircleCheck, caja: 'border-emerald-500/25 bg-emerald-500/5', color: 'text-emerald-400' },
} as const;

function TarjetaConsejo({ c, onAccion }: { c: Consejo; onAccion?: () => void }) {
  const e = ESTILO_CONSEJO[c.nivel];
  const Icono = e.icono;
  return (
    <div className={`rounded-xl border p-3 flex items-start gap-3 ${e.caja}`}>
      <Icono className={`w-4 h-4 mt-0.5 shrink-0 ${e.color}`} />
      <div className="flex-1 min-w-0">
        <p className="text-white text-sm font-semibold">{c.titulo}</p>
        <p className="text-slate-400 text-xs mt-0.5">{c.texto}</p>
      </div>
      {c.accion && onAccion && (
        <button onClick={onAccion} className={`shrink-0 h-8 px-3 rounded-lg bg-slate-950/60 border border-slate-700 text-xs font-bold ${e.color}`}>{c.accion.etiqueta}</button>
      )}
    </div>
  );
}

function Resumen({ titulo, esperado, real, color }: { titulo: string; esperado: number; real: number; color: string }) {
  return (
    <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-3 min-w-0">
      <p className="text-slate-400 text-[11px] font-semibold">{titulo}</p>
      <p className={`text-base font-black truncate ${color}`}>{money(esperado)}</p>
      <p className="text-slate-500 text-[11px] truncate">real {money(real)}</p>
    </div>
  );
}

function EstadoTarjetaCard({ t }: { t: ReturnType<typeof estadoTarjeta> }) {
  const color = t.uso > 70 ? 'bg-rose-500' : t.uso > USO_SANO_TARJETA ? 'bg-amber-500' : 'bg-emerald-500';
  const fecha = (iso: string | null, d: number | null) => (iso ? `${Number(iso.slice(8))} de ${nombreMes(iso.slice(0, 7)).toLowerCase().split(' ')[0]}${d != null ? ` (${d === 0 ? 'hoy' : `en ${d} días`})` : ''}` : 'sin poner');
  return (
    <Tarjeta>
      <Titulo icono={CreditCard} extra={<span className="text-rose-300 font-black shrink-0">{money(t.deuda)}</span>}>{t.cuenta.nombre}</Titulo>
      {t.cupo > 0 && (
        <>
          <div className="relative">
            <Barra porcentaje={t.uso} color={color} />
            <span className="absolute top-0 h-full w-0.5 bg-white/60" style={{ left: `${USO_SANO_TARJETA}%` }} />
          </div>
          <p className="text-slate-400 text-xs mt-1.5">Usas el {Math.round(t.uso)} % de {money(t.cupo)} · disponibles {money(t.disponible)} · lo sano es deber menos de {money(t.topeSano)}</p>
        </>
      )}
      <div className="grid grid-cols-2 gap-2 mt-3 text-xs">
        <div className="rounded-xl bg-slate-950/60 p-2.5"><p className="text-slate-500">Próximo corte</p><p className="text-white font-bold">{fecha(t.corte, t.diasCorte)}</p></div>
        <div className="rounded-xl bg-slate-950/60 p-2.5"><p className="text-slate-500">Pagar hasta</p><p className="text-white font-bold">{fecha(t.pago, t.diasPago)}</p></div>
      </div>
      {t.desdeCorte > 0 && <p className="text-slate-500 text-xs mt-2">Desde el último corte llevas {money(t.desdeCorte)} en compras: van al próximo extracto.</p>}
    </Tarjeta>
  );
}

function LineaDelPlan({ l, puedeEditar, onEditar, onRegistrar }: { l: LineaPlan; puedeEditar: boolean; onEditar: () => void; onRegistrar: () => void }) {
  const esIngreso = l.fijo.tipo === 'ingreso';
  const cat = categoriaDe(l.fijo.ambito, esIngreso ? 'ingreso' : 'gasto', l.fijo.categoria);
  const diferencia = l.hecho ? l.real - l.esperado : 0;
  return (
    <div className="flex items-center gap-3 py-2.5">
      <button onClick={() => puedeEditar && onEditar()} className="flex items-center gap-3 flex-1 min-w-0 text-left">
        <IconoFinanzas icono={cat.icono} tono={l.vencido ? 'gasto' : esIngreso ? 'ingreso' : 'neutro'} tamano="sm" />
        <span className="min-w-0">
          <span className="block text-white text-sm font-semibold truncate">{l.fijo.nombre}</span>
          <span className={`block text-[11px] truncate ${l.vencido ? 'text-rose-400' : 'text-slate-500'}`}>
            {l.desde < l.dia ? `Del ${l.desde} al ${l.dia}` : `Día ${l.dia}`}{(l.fijo.cada_meses ?? 1) > 1 ? ` · cada ${l.fijo.cada_meses} meses` : ''}{l.fijo.hasta_mes ? ` · hasta ${nombreMes(l.fijo.hasta_mes).toLowerCase()}` : ''}
            {l.fijo.avisar_cliente ? ' · le avisamos' : ''}{l.vencido ? ' · ya pasó' : ''}{l.fijo.nota ? ` · ${l.fijo.nota}` : ''}
          </span>
        </span>
      </button>
      <div className="text-right shrink-0">
        <p className="text-white text-sm font-bold">{money(l.hecho ? l.real : l.esperado)}</p>
        {l.hecho ? (
          <p className={`text-[11px] font-semibold flex items-center justify-end gap-1 ${esIngreso ? 'text-emerald-400' : 'text-slate-400'}`}>
            <Check className="w-3 h-3" /> {esIngreso ? 'Llegó' : 'Pagado'}{diferencia !== 0 ? ` (${diferencia > 0 ? '+' : '−'}${money(Math.abs(diferencia))})` : ''}
          </p>
        ) : puedeEditar ? (
          <button onClick={onRegistrar} className={`mt-0.5 h-7 px-2.5 rounded-lg text-[11px] font-bold ${esIngreso ? 'bg-emerald-500/15 text-emerald-400' : l.vencido ? 'bg-rose-500 text-white' : 'bg-slate-800 text-slate-200'}`}>
            {esIngreso ? 'Ya llegó' : 'Pagar'}
          </button>
        ) : <p className="text-[11px] text-amber-400">Pendiente</p>}
      </div>
    </div>
  );
}

function ListaMovimientos({ datos, mes, cuentas, puedeEditar, onEditar }: { datos: DatosFinanzas; mes: string; cuentas: Map<string, string>; puedeEditar: boolean; onEditar: (m: MovimientoFinanzas) => void }) {
  const [filtro, setFiltro] = useState<'todos' | Ambito | 'revisar'>('todos');
  const delMes = datos.movimientos.filter((m) => claveMes(m.fecha) === mes);
  const lista = delMes.filter((m) => filtro === 'todos' || (filtro === 'revisar' ? m.por_revisar : m.ambito === filtro));
  const porRevisar = delMes.filter((m) => m.por_revisar).length;
  const opciones: Array<[string, string]> = [['todos', 'Todos'], ['personal', 'Personal'], ['empresa', 'Empresa']];
  if (porRevisar) opciones.push(['revisar', `Revisar (${porRevisar})`]);
  return (
    <>
      <Segmento opciones={opciones} valor={filtro} onCambio={setFiltro} />
      <Tarjeta>
        {lista.length === 0 ? <Vacio texto="Sin movimientos." /> : (
          <div className="divide-y divide-slate-800">{lista.map((m) => <FilaMovimiento key={m.id} m={m} cuentas={cuentas} onClick={() => puedeEditar && onEditar(m)} />)}</div>
        )}
      </Tarjeta>
    </>
  );
}

function FormMovimiento({ libroId, datos, inicial, onCerrar, ejecutar, empleadoId }: {
  libroId: string; datos: DatosFinanzas; inicial?: Partial<MovimientoFinanzas>; onCerrar: () => void; ejecutar: Ejecutar; empleadoId: string;
}) {
  const cuentasActivas = datos.cuentas.filter((c) => c.activa);
  const [tipo, setTipo] = useState<TipoMovimiento>(inicial?.tipo ?? 'gasto');
  const [ambito, setAmbito] = useState<Ambito>(inicial?.ambito ?? 'personal');
  const [monto, setMonto] = useState(inicial?.monto ?? 0);
  const [categoria, setCategoria] = useState(inicial?.categoria ?? 'mercado');
  const [cuenta, setCuenta] = useState(inicial?.cuenta_id ?? cuentasActivas.find((c) => c.proposito !== 'ahorro')?.id ?? '');
  const [destino, setDestino] = useState(inicial?.cuenta_destino_id ?? cuentasActivas.find((c) => c.proposito === 'ahorro')?.id ?? cuentasActivas[1]?.id ?? '');
  const [fecha, setFecha] = useState(inicial?.fecha ?? hoyISO());
  const [descripcion, setDescripcion] = useState(inicial?.descripcion ?? '');
  const [guardando, setGuardando] = useState(false);

  const categorias = tipo === 'transferencia' ? [] : CATEGORIAS[ambito][tipo];
  useEffect(() => {
    if (tipo !== 'transferencia' && !categorias.some((c) => c.id === categoria)) setCategoria(categorias[0]?.id ?? 'otros');
  }, [tipo, ambito]); // eslint-disable-line react-hooks/exhaustive-deps

  const enviar = async () => {
    if (monto <= 0) { toast.error('Escribe el valor'); return; }
    if (tipo === 'transferencia' && (!cuenta || !destino || cuenta === destino)) { toast.error('Elige dos cuentas distintas'); return; }
    setGuardando(true);
    await ejecutar(() => fuente().guardar('finanzas_movimientos', libroId, {
      ...(inicial?.id ? { id: inicial.id } : { creado_por: empleadoId }),
      tipo, ambito: tipo === 'transferencia' ? 'personal' : ambito, monto, fecha,
      categoria: tipo === 'transferencia' ? 'transferencia' : categoria,
      cuenta_id: cuenta || null,
      cuenta_destino_id: tipo === 'transferencia' ? destino || null : null,
      descripcion: descripcion.trim() || null,
      deuda_id: inicial?.deuda_id ?? null,
      fijo_id: inicial?.fijo_id ?? null,
      ...(inicial?.por_revisar ? { por_revisar: false } : {}),
    }), inicial?.id ? 'Movimiento actualizado' : tipo === 'gasto' ? 'Gasto anotado' : tipo === 'ingreso' ? 'Ingreso anotado' : 'Movimiento entre cuentas anotado');
    setGuardando(false);
  };

  return (
    <Hoja titulo={inicial?.por_revisar ? 'Revisar movimiento' : inicial?.id ? 'Editar movimiento' : 'Anotar'} onCerrar={onCerrar}>
      {inicial?.por_revisar && inicial.descripcion && <p className="text-slate-400 text-xs rounded-xl bg-slate-900 border border-slate-800 p-3 flex gap-2"><Smartphone className="w-4 h-4 shrink-0" /> {inicial.descripcion}</p>}
      <Segmento opciones={[['gasto', 'Gasto'], ['ingreso', 'Ingreso'], ['transferencia', 'Entre cuentas']]} valor={tipo} onCambio={setTipo} />
      {tipo !== 'transferencia' && <Segmento opciones={[['personal', 'Personal'], ['empresa', 'Empresa']]} valor={ambito} onCambio={setAmbito} />}
      <Campo label="Valor"><InputDinero valor={monto} onCambio={setMonto} autoFocus={!inicial?.monto} /></Campo>
      {tipo !== 'transferencia' && (
        <Campo label="Categoría">
          <div className="grid grid-cols-3 gap-2">
            {categorias.map((c) => (
              <button key={c.id} type="button" onClick={() => setCategoria(c.id)}
                className={`min-h-[72px] rounded-xl p-2 text-[11px] font-semibold leading-tight flex flex-col items-center justify-center gap-1.5 border ${categoria === c.id ? 'bg-emerald-500/15 border-emerald-500 text-white' : 'bg-slate-900 border-slate-800 text-slate-300'}`}>
                <IconoFinanzas icono={c.icono} tamano="sm" tono={categoria === c.id ? tonoDe(tipo) : 'neutro'} />{c.nombre}
              </button>
            ))}
          </div>
        </Campo>
      )}
      {tipo === 'ingreso' && ambito === 'personal' && categoria === CATEGORIA_RETIRO && (
        <p className="text-slate-400 text-xs">Este valor también cuenta en la regla 50/50 como lo que retiraste de la empresa.</p>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Campo label={tipo === 'ingreso' ? 'Entra a' : 'Sale de'}>
          <select value={cuenta} onChange={(e) => setCuenta(e.target.value)} className={claseInput}>
            <option value="">Sin cuenta</option>
            {cuentasActivas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
        </Campo>
        {tipo === 'transferencia' ? (
          <Campo label="Entra a">
            <select value={destino} onChange={(e) => setDestino(e.target.value)} className={claseInput}>
              {cuentasActivas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          </Campo>
        ) : (
          <Campo label="Fecha"><input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} className={claseInput} /></Campo>
        )}
      </div>
      {tipo === 'transferencia' && <Campo label="Fecha"><input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} className={claseInput} /></Campo>}
      <Campo label="Nota (opcional)"><input value={descripcion} onChange={(e) => setDescripcion(e.target.value)} placeholder="Ej: regalo para mi esposa" className={claseInput} /></Campo>
      <div className="flex gap-2">
        {inicial?.id && <BotonBorrar onBorrar={() => ejecutar(() => fuente().borrar('finanzas_movimientos', libroId, inicial.id!), 'Movimiento borrado')} />}
        <button onClick={enviar} disabled={guardando} className="flex-1 h-12 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 text-white font-bold flex items-center justify-center gap-2 disabled:opacity-60">
          {guardando && <Loader2 className="w-4 h-4 animate-spin" />} Guardar
        </button>
      </div>
    </Hoja>
  );
}

function SelectorCategoria({ ambito, tipo, valor, onCambio }: { ambito: Ambito; tipo: 'gasto' | 'ingreso'; valor: string; onCambio: (v: string) => void }) {
  return (
    <select value={valor} onChange={(e) => onCambio(e.target.value)} className={claseInput}>
      {CATEGORIAS[ambito][tipo].map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
    </select>
  );
}

function FormPresupuesto({ libroId, onCerrar, ejecutar }: { libroId: string; onCerrar: () => void; ejecutar: Ejecutar }) {
  const [ambito, setAmbito] = useState<Ambito>('personal');
  const [categoria, setCategoria] = useState('mercado');
  const [monto, setMonto] = useState(0);
  return (
    <Hoja titulo="Nuevo tope del mes" onCerrar={onCerrar}>
      <Segmento opciones={[['personal', 'Personal'], ['empresa', 'Empresa']]} valor={ambito} onCambio={(a) => { setAmbito(a); setCategoria(CATEGORIAS[a as Ambito].gasto[0].id); }} />
      <Campo label="Categoría"><SelectorCategoria ambito={ambito} tipo="gasto" valor={categoria} onCambio={setCategoria} /></Campo>
      <Campo label="Lo que crees que gastas al mes"><InputDinero valor={monto} onCambio={setMonto} /></Campo>
      <p className="text-slate-500 text-xs">Lo real se suma solo con lo que anotes en esa categoría. Te aviso al 80 %.</p>
      <div className="flex"><BotonGuardar onClick={() => monto > 0 ? ejecutar(() => fuente().guardar('finanzas_presupuestos', libroId, { ambito, categoria, monto_mensual: monto }), 'Tope creado') : void toast.error('Escribe el valor')} /></div>
    </Hoja>
  );
}

function FormMeta({ libroId, meta, sugerida, onCerrar, ejecutar }: { libroId: string; meta?: MetaFinanzas; sugerida?: Partial<MetaFinanzas>; onCerrar: () => void; ejecutar: Ejecutar }) {
  const [nombre, setNombre] = useState(meta?.nombre ?? sugerida?.nombre ?? '');
  const [objetivo, setObjetivo] = useState(meta?.objetivo ?? sugerida?.objetivo ?? 0);
  const [fecha, setFecha] = useState(meta?.fecha_limite ?? '');
  return (
    <Hoja titulo={meta ? 'Editar meta' : 'Nueva meta de ahorro'} onCerrar={onCerrar}>
      <Campo label="¿Para qué ahorras?"><input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej: fondo de emergencia, un viaje" className={claseInput} autoFocus /></Campo>
      <Campo label="¿Cuánto necesitas?"><InputDinero valor={objetivo} onCambio={setObjetivo} /></Campo>
      <Campo label="¿Para cuándo? (opcional)"><input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} className={claseInput} /></Campo>
      <div className="flex gap-2">
        {meta && <BotonBorrar onBorrar={() => ejecutar(() => fuente().borrar('finanzas_metas', libroId, meta.id), 'Meta borrada')} />}
        <BotonGuardar onClick={() => (!nombre.trim() || objetivo <= 0) ? void toast.error('Escribe el nombre y el valor') :
          ejecutar(() => fuente().guardar('finanzas_metas', libroId, { ...(meta ? { id: meta.id } : {}), nombre: nombre.trim(), objetivo, fecha_limite: fecha || null }), meta ? 'Meta actualizada' : 'Meta creada')} />
      </div>
    </Hoja>
  );
}

function FormAbonoMeta({ libroId, meta, onCerrar, ejecutar }: { libroId: string; meta: MetaFinanzas; onCerrar: () => void; ejecutar: Ejecutar }) {
  const [monto, setMonto] = useState(0);
  const [sacar, setSacar] = useState(false);
  return (
    <Hoja titulo={meta.nombre} onCerrar={onCerrar}>
      <Segmento opciones={[['abonar', 'Abonar'], ['sacar', 'Sacar']]} valor={sacar ? 'sacar' : 'abonar'} onCambio={(v) => setSacar(v === 'sacar')} />
      <Campo label="Valor"><InputDinero valor={monto} onCambio={setMonto} autoFocus /></Campo>
      <p className="text-slate-500 text-xs">Llevas {money(meta.ahorrado)} de {money(meta.objetivo)}.</p>
      <div className="flex"><BotonGuardar onClick={() => monto <= 0 ? void toast.error('Escribe el valor') :
        ejecutar(() => fuente().guardar('finanzas_metas', libroId, { id: meta.id, ahorrado: Math.max(0, meta.ahorrado + (sacar ? -monto : monto)) }), sacar ? 'Retiro anotado' : 'Abono anotado')} /></div>
    </Hoja>
  );
}

function FormDeuda({ libroId, deuda, onCerrar, ejecutar }: { libroId: string; deuda?: DeudaFinanzas; onCerrar: () => void; ejecutar: Ejecutar }) {
  const [tipo, setTipo] = useState<'debo' | 'me_deben'>(deuda?.tipo ?? 'debo');
  const [ambito, setAmbito] = useState<Ambito>(deuda?.ambito ?? 'personal');
  const [persona, setPersona] = useState(deuda?.persona ?? '');
  const [concepto, setConcepto] = useState(deuda?.concepto ?? '');
  const [monto, setMonto] = useState(deuda?.monto ?? 0);
  const [vence, setVence] = useState(deuda?.vence ?? '');
  const [saldada, setSaldada] = useState(deuda?.saldada ?? false);
  return (
    <Hoja titulo={deuda ? 'Editar deuda' : 'Nueva deuda'} onCerrar={onCerrar}>
      <Segmento opciones={[['debo', 'Yo debo'], ['me_deben', 'Me deben']]} valor={tipo} onCambio={setTipo} />
      <Segmento opciones={[['personal', 'Personal'], ['empresa', 'Empresa']]} valor={ambito} onCambio={setAmbito} />
      <Campo label={tipo === 'debo' ? '¿A quién?' : '¿Quién?'}><input value={persona} onChange={(e) => setPersona(e.target.value)} placeholder="Ej: banco, Juan, proveedor" className={claseInput} autoFocus={!deuda} /></Campo>
      <Campo label="Concepto (opcional)"><input value={concepto} onChange={(e) => setConcepto(e.target.value)} placeholder="Ej: préstamo moto" className={claseInput} /></Campo>
      <Campo label="Valor total"><InputDinero valor={monto} onCambio={setMonto} /></Campo>
      <Campo label="Vence (opcional)"><input type="date" value={vence} onChange={(e) => setVence(e.target.value)} className={claseInput} /></Campo>
      {deuda && (
        <label className="flex items-center gap-3 text-slate-300 text-sm"><input type="checkbox" checked={saldada} onChange={(e) => setSaldada(e.target.checked)} className="w-5 h-5 accent-emerald-500" /> Ya está saldada</label>
      )}
      <div className="flex gap-2">
        {deuda && <BotonBorrar onBorrar={() => ejecutar(() => fuente().borrar('finanzas_deudas', libroId, deuda.id), 'Deuda borrada')} />}
        <BotonGuardar onClick={() => (!persona.trim() || monto <= 0) ? void toast.error('Escribe la persona y el valor') :
          ejecutar(() => fuente().guardar('finanzas_deudas', libroId, { ...(deuda ? { id: deuda.id, saldada } : {}), tipo, ambito, persona: persona.trim(), concepto: concepto.trim() || null, monto, vence: vence || null }), deuda ? 'Deuda actualizada' : 'Deuda anotada')} />
      </div>
    </Hoja>
  );
}

function FormFijo({ libroId, fijo, tipoNuevo, datos, mes, onCerrar, ejecutar }: {
  libroId: string; fijo?: FijoFinanzas; tipoNuevo?: 'gasto' | 'ingreso'; datos: DatosFinanzas; mes: string; onCerrar: () => void; ejecutar: Ejecutar;
}) {
  const inicialTipo = fijo?.tipo ?? tipoNuevo ?? 'gasto';
  const [tipo, setTipo] = useState<'gasto' | 'ingreso'>(inicialTipo);
  const [nombre, setNombre] = useState(fijo?.nombre ?? '');
  const [ambito, setAmbito] = useState<Ambito>(fijo?.ambito ?? (inicialTipo === 'ingreso' ? 'empresa' : 'personal'));
  const [categoria, setCategoria] = useState(fijo?.categoria ?? (inicialTipo === 'ingreso' ? 'mensualidades' : 'vivienda'));
  const [monto, setMonto] = useState(fijo?.monto ?? 0);
  const [dia, setDia] = useState(fijo?.dia_mes ?? 1);
  const [desde, setDesde] = useState<number | null>(fijo?.dia_desde ?? null);
  const [cada, setCada] = useState(fijo?.cada_meses ?? 1);
  const [hasta, setHasta] = useState(fijo?.hasta_mes ?? '');
  const [cuenta, setCuenta] = useState(fijo?.cuenta_id ?? '');
  const [nota, setNota] = useState(fijo?.nota ?? '');
  useEffect(() => {
    const cats = CATEGORIAS[ambito][tipo];
    if (!cats.some((c) => c.id === categoria)) setCategoria(cats[0].id);
  }, [ambito, tipo]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Hoja titulo={fijo ? (tipo === 'ingreso' ? 'Ingreso esperado' : 'Gasto fijo') : tipo === 'ingreso' ? 'Nuevo ingreso esperado' : 'Nuevo gasto fijo'} onCerrar={onCerrar}>
      {!fijo && <Segmento opciones={[['gasto', 'Gasto fijo'], ['ingreso', 'Me entra']]} valor={tipo} onCambio={setTipo} />}
      <Segmento opciones={[['personal', 'Personal'], ['empresa', 'Empresa']]} valor={ambito} onCambio={setAmbito} />
      <Campo label="Nombre"><input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder={tipo === 'ingreso' ? 'Ej: cuota de Papotas' : 'Ej: arriendo, luz, internet'} className={claseInput} autoFocus={!fijo} /></Campo>
      <Campo label="Valor promedio"><InputDinero valor={monto} onCambio={setMonto} /></Campo>
      <div className="grid grid-cols-2 gap-3">
        <Campo label="Desde el día (opcional)"><input inputMode="numeric" value={desde ?? ''} placeholder="Ej: 1" onChange={(e) => { const n = soloNumero(e.target.value); setDesde(n ? Math.min(31, n) : null); }} className={claseInput} /></Campo>
        <Campo label={desde ? 'Hasta el día' : 'Día del mes'}><input inputMode="numeric" value={dia} onChange={(e) => setDia(Math.min(31, Math.max(1, soloNumero(e.target.value) || 1)))} className={claseInput} /></Campo>
      </div>
      <div className="grid grid-cols-1 gap-3">
        <Campo label="Cada cuánto">
          <select value={cada} onChange={(e) => setCada(Number(e.target.value))} className={claseInput}>
            {[1, 2, 3, 6, 12].map((n) => <option key={n} value={n}>{n === 1 ? 'Cada mes' : `Cada ${n} meses`}</option>)}
          </select>
        </Campo>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Campo label="Categoría"><SelectorCategoria ambito={ambito} tipo={tipo} valor={categoria} onCambio={setCategoria} /></Campo>
        <Campo label={tipo === 'ingreso' ? 'Entra a' : 'Se paga de'}>
          <select value={cuenta} onChange={(e) => setCuenta(e.target.value)} className={claseInput}>
            <option value="">Sin cuenta</option>
            {datos.cuentas.filter((c) => c.activa).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
        </Campo>
      </div>
      <Campo label="Último mes (opcional, para cuotas que se acaban)"><input type="month" value={hasta} onChange={(e) => setHasta(e.target.value)} className={claseInput} /></Campo>
      <Campo label="Nota (opcional)"><input value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Ej: 100 dólares, llega entre el 15 y el 20" className={claseInput} /></Campo>
      {fijo?.avisar_cliente && <p className="text-slate-400 text-xs flex items-center gap-2"><BellDot className="w-4 h-4 text-emerald-400 shrink-0" /> A este cliente le llega un aviso en Codec POS 2 días antes.</p>}
      <div className="flex gap-2">
        {fijo && <BotonBorrar texto="Quitar" onBorrar={() => ejecutar(() => fuente().guardar('finanzas_fijos', libroId, { id: fijo.id, activo: false }), 'Quitado del plan')} />}
        <BotonGuardar onClick={() => (!nombre.trim() || monto <= 0) ? void toast.error('Escribe el nombre y el valor') :
          ejecutar(() => fuente().guardar('finanzas_fijos', libroId, {
            ...(fijo ? { id: fijo.id } : {}), tipo, nombre: nombre.trim(), ambito, categoria, monto, dia_mes: Math.max(dia, desde ?? 1), dia_desde: desde && desde < dia ? desde : null, cuenta_id: cuenta || null,
            cada_meses: cada, mes_inicio: fijo?.mes_inicio ?? (cada > 1 ? mes : null), hasta_mes: hasta || null, nota: nota.trim() || null,
          }), fijo ? 'Plan actualizado' : 'Agregado al plan')} />
      </div>
    </Hoja>
  );
}

function FormCuenta({ libroId, cuenta, saldoHoy, onCerrar, ejecutar }: { libroId: string; cuenta?: CuentaFinanzas; saldoHoy: number; onCerrar: () => void; ejecutar: Ejecutar }) {
  const [nombre, setNombre] = useState(cuenta?.nombre ?? '');
  const [tipo, setTipo] = useState(cuenta?.tipo ?? 'banco');
  const [proposito, setProposito] = useState<PropositoCuenta>(cuenta?.proposito ?? 'diario');
  const [saldo, setSaldo] = useState(cuenta ? saldoHoy : 0);
  const [cupo, setCupo] = useState(Number(cuenta?.cupo) || 0);
  const [corte, setCorte] = useState<number | null>(cuenta?.dia_corte ?? null);
  const [pago, setPago] = useState<number | null>(cuenta?.dia_pago ?? null);
  const tarjeta = tipo === 'tarjeta';
  const dia = (v: string) => { const n = soloNumero(v); return n ? Math.min(31, n) : null; };
  // En una tarjeta el saldo es lo que debes: se guarda en negativo.
  const saldoFinal = tarjeta ? -Math.abs(saldo) : saldo;
  const extra = tarjeta ? { cupo, dia_corte: corte, dia_pago: pago } : { cupo: null, dia_corte: null, dia_pago: null };
  return (
    <Hoja titulo={cuenta ? cuenta.nombre : 'Nueva cuenta'} onCerrar={onCerrar}>
      <Campo label="Nombre"><input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej: Nu Bank, Global66, Daviplata" className={claseInput} autoFocus={!cuenta} /></Campo>
      <Campo label="Tipo">
        <select value={tipo} onChange={(e) => setTipo(e.target.value)} className={claseInput}>
          {[['efectivo', 'Efectivo'], ['banco', 'Banco'], ['nequi', 'Nequi'], ['daviplata', 'Daviplata'], ['tarjeta', 'Tarjeta de crédito'], ['ahorro', 'Ahorro'], ['otra', 'Otra']].map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </select>
      </Campo>
      <Campo label="¿Para qué la usas?">
        <div className="grid grid-cols-2 gap-2">
          {PROPOSITOS.map(([id, txt]) => (
            <button key={id} type="button" onClick={() => setProposito(id)}
              className={`h-10 rounded-xl text-sm font-bold border ${proposito === id ? (id === 'cerrar' ? 'bg-rose-500/15 border-rose-500 text-rose-300' : 'bg-emerald-500/15 border-emerald-500 text-white') : 'bg-slate-900 border-slate-800 text-slate-400'}`}>{txt}</button>
          ))}
        </div>
      </Campo>
      {tarjeta ? (
        <>
          <Campo label="Cupo total"><InputDinero valor={cupo} onCambio={setCupo} /></Campo>
          <Campo label="¿Cuánto debes hoy?"><InputDinero valor={Math.abs(saldo)} onCambio={setSaldo} /></Campo>
          <div className="grid grid-cols-2 gap-3">
            <Campo label="Día de corte"><input inputMode="numeric" value={corte ?? ''} placeholder="Ej: 17" onChange={(e) => setCorte(dia(e.target.value))} className={claseInput} /></Campo>
            <Campo label="Día límite de pago"><input inputMode="numeric" value={pago ?? ''} placeholder="Mira tu extracto" onChange={(e) => setPago(dia(e.target.value))} className={claseInput} /></Campo>
          </div>
          <p className="text-slate-500 text-xs">Las compras con la tarjeta las anotas como gasto en esta cuenta; el pago, con «Entre mis cuentas» hacia ella.</p>
        </>
      ) : (
        <Campo label="¿Cuánto tiene hoy?"><InputDinero valor={saldo} onCambio={setSaldo} /></Campo>
      )}
      {cuenta && <p className="text-slate-500 text-xs">Si cambias el saldo, se ajusta el punto de partida de la cuenta; tus movimientos no se tocan.</p>}
      <div className="flex gap-2">
        {cuenta && <BotonBorrar texto="Cerrar cuenta" onBorrar={() => ejecutar(() => fuente().guardar('finanzas_cuentas', libroId, { id: cuenta.id, activa: false }), 'Cuenta cerrada')} />}
        <BotonGuardar onClick={() => !nombre.trim() ? void toast.error('Escribe el nombre') :
          ejecutar(() => fuente().guardar('finanzas_cuentas', libroId, cuenta
            ? { id: cuenta.id, nombre: nombre.trim(), tipo, proposito, ...extra, saldo_inicial: Number(cuenta.saldo_inicial) + (saldoFinal - saldoHoy) }
            : { nombre: nombre.trim(), tipo, proposito, ...extra, saldo_inicial: saldoFinal }), cuenta ? 'Cuenta actualizada' : 'Cuenta creada')} />
      </div>
    </Hoja>
  );
}

function Acceso({ libroId, miId }: { libroId: string; miId: string }) {
  const [lista, setLista] = useState<PersonaFinanzas[]>([]);
  const [usuario, setUsuario] = useState('');
  const [rol, setRol] = useState<RolFinanzas>('lector');
  const [enviando, setEnviando] = useState(false);
  const cargar = useCallback(() => fuente().personas(libroId).then(setLista, (e) => toast.error('No se pudo cargar el acceso', { description: e?.message })), [libroId]);
  useEffect(() => { cargar(); }, [cargar]);
  const nombreRol: Record<RolFinanzas, string> = { dueno: 'Dueño', editor: 'Ve y registra', lector: 'Solo ve' };
  return (
    <>
      <Tarjeta>
        <Titulo icono={Users}>Quién ve tus finanzas</Titulo>
        <p className="text-slate-500 text-xs -mt-2 mb-3">Nadie más las ve, ni el staff de Codec ni los otros usuarios del negocio.</p>
        {lista.map((p) => (
          <div key={p.empleado_id} className="flex items-center justify-between py-2 border-t border-slate-800 first:border-0">
            <div className="min-w-0">
              <p className="text-white text-sm font-semibold truncate flex items-center gap-1.5"><User className="w-3.5 h-3.5 text-slate-500" /> {p.nombre}{p.empleado_id === miId ? ' (tú)' : ''}</p>
              <p className="text-slate-500 text-xs truncate">{nombreRol[p.rol]}{p.negocio ? ` · ${p.negocio}` : ''}</p>
            </div>
            {p.empleado_id !== miId && (
              <button className="text-red-400 text-xs font-bold" onClick={() => fuente().quitarAcceso(libroId, p.empleado_id).then(() => { toast.success('Acceso quitado'); cargar(); }, (e) => toast.error('No se pudo quitar', { description: e?.message }))}>Quitar</button>
            )}
          </div>
        ))}
      </Tarjeta>
      <Tarjeta>
        <Titulo icono={Plus}>Dar acceso a alguien</Titulo>
        <div className="space-y-3">
          <Campo label="Usuario, correo o usuario de licencia"><input value={usuario} onChange={(e) => setUsuario(e.target.value)} placeholder="Con lo que entra a la app" className={claseInput} autoCapitalize="none" /></Campo>
          <Segmento opciones={[['lector', 'Solo ve'], ['editor', 'Ve y registra']]} valor={rol === 'dueno' ? 'editor' : rol} onCambio={setRol} />
          <button disabled={enviando || !usuario.trim()} onClick={async () => {
            setEnviando(true);
            try { const n = await fuente().invitar(libroId, usuario, rol); toast.success(`${n} ya tiene acceso`); setUsuario(''); cargar(); }
            catch (e: any) { toast.error('No se pudo dar acceso', { description: e?.message }); }
            finally { setEnviando(false); }
          }} className="w-full h-12 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 text-white font-bold disabled:opacity-50">
            Dar acceso
          </button>
        </div>
      </Tarjeta>
    </>
  );
}

/**
 * Lectura de billeteras: en la app Android de Codec POS, lo que entra y sale de
 * Nequi, Daviplata, Nu, Global66 y los bancos de este celular se anota solo.
 */
function LecturaBilleteras({ libroId }: { libroId: string }) {
  const [estado, setEstado] = useState(estadoLecturaFinanzas);
  const [cambiando, setCambiando] = useState(false);
  if (estado === 'sin_app') return null;
  if (estado === 'actualizar') {
    return (
      <Tarjeta>
        <Titulo icono={Smartphone}>Anotar solo lo de tus billeteras</Titulo>
        <p className="text-slate-400 text-xs">Actualiza la app Codec POS de este celular para que lo que recibes y envías se anote solo.</p>
        <a href="https://pos.codecstudio.online/descargas/codec-pos-verify.apk" className="mt-3 inline-flex h-10 px-4 rounded-xl bg-emerald-500 text-white text-sm font-bold items-center">Descargar la versión nueva</a>
      </Tarjeta>
    );
  }
  const activa = estado === 'activa';
  const alternar = async () => {
    setCambiando(true);
    try {
      if (activa) {
        desactivarLecturaFinanzas();
        toast.success('Este celular ya no anota tus billeteras');
      } else {
        const token = await tokenAvisos(libroId);
        if (!activarLecturaFinanzas(token)) throw new Error('La app no respondió');
        toast.success('Listo: lo que entre y salga de tus billeteras se anota solo', { description: 'Lo ves aquí en «por revisar».' });
      }
      setEstado(estadoLecturaFinanzas());
    } catch (e: any) {
      toast.error('No se pudo cambiar', { description: e?.message });
    }
    setCambiando(false);
  };
  return (
    <Tarjeta className={activa ? 'border-emerald-500/40' : ''}>
      <div className="flex items-center gap-3">
        <Smartphone className={`w-5 h-5 shrink-0 ${activa ? 'text-emerald-400' : 'text-slate-500'}`} />
        <div className="flex-1 min-w-0">
          <p className="text-white font-bold text-sm">Anotar solo lo de mis billeteras</p>
          <p className="text-slate-500 text-[11px]">{activa ? 'Encendido: lo que recibes y lo que envías o pagas desde este celular se anota en el mes.' : 'Lee los avisos de Nequi, Daviplata, Nu, Global66 y tus bancos en este celular.'}</p>
        </div>
        <button type="button" role="switch" aria-checked={activa} aria-label="Anotar billeteras" disabled={cambiando} onClick={alternar}
          className={`relative w-12 h-7 rounded-full transition-colors shrink-0 disabled:opacity-60 ${activa ? 'bg-emerald-500' : 'bg-slate-700'}`}>
          <span className={`absolute top-1 w-5 h-5 rounded-full transition-all ${activa ? 'left-6' : 'left-1'}`} style={{ background: '#ffffff' }} />
        </button>
      </div>
    </Tarjeta>
  );
}
