/**
 * Mis finanzas (migración 0171): finanzas personales y de la empresa del
 * dueño, en un libro privado que solo ven sus miembros.
 *
 * Los cálculos son funciones puras (sin red) para poder probarlos; la parte
 * de datos lee y escribe las tablas finanzas_* con la sesión del usuario.
 */
import { getSupabaseClient } from '../../app/lib/supabase/config';
import { traerTodo } from './nubeConsultas';

export type Ambito = 'personal' | 'empresa';
export type TipoMovimiento = 'ingreso' | 'gasto' | 'transferencia';
export type RolFinanzas = 'dueno' | 'editor' | 'lector';

export interface LibroFinanzas { id: string; nombre: string; cliente_id: string | null; rol: RolFinanzas }
export type PropositoCuenta = 'diario' | 'ahorro' | 'recibir' | 'cerrar';
export interface CuentaFinanzas {
  id: string; nombre: string; tipo: string; saldo_inicial: number; activa: boolean; proposito?: PropositoCuenta | null;
  /** Solo tarjetas de crédito: cupo total, día de corte y día límite de pago. */
  cupo?: number | null; dia_corte?: number | null; dia_pago?: number | null;
}
export interface MovimientoFinanzas {
  id: string;
  fecha: string;
  tipo: TipoMovimiento;
  ambito: Ambito;
  categoria: string;
  monto: number;
  cuenta_id: string | null;
  cuenta_destino_id: string | null;
  descripcion: string | null;
  deuda_id: string | null;
  fijo_id: string | null;
  /** manual (formulario), rapido (botón flotante) o aviso (leído de una billetera). */
  origen?: 'manual' | 'rapido' | 'aviso';
  /** Llegó de un aviso y falta ponerle categoría. */
  por_revisar?: boolean;
}
export interface PresupuestoFinanzas { id: string; ambito: Ambito; categoria: string; monto_mensual: number }
export interface MetaFinanzas { id: string; nombre: string; objetivo: number; ahorrado: number; fecha_limite: string | null }
export interface DeudaFinanzas {
  id: string; tipo: 'debo' | 'me_deben'; ambito: Ambito; persona: string; concepto: string | null;
  monto: number; fecha: string; vence: string | null; saldada: boolean;
}
export interface FijoFinanzas {
  id: string; nombre: string; ambito: Ambito; categoria: string; monto: number; dia_mes: number; cuenta_id: string | null; activo: boolean;
  /** gasto (arriendo, luz) o ingreso esperado (la cuota de un cliente). */
  tipo?: 'gasto' | 'ingreso';
  /** Cada cuántos meses llega (el agua cada 2). */
  cada_meses?: number;
  /** Desde qué mes ('YYYY-MM') y hasta cuál; null es siempre. */
  mes_inicio?: string | null;
  hasta_mes?: string | null;
  /** Primer día del rango de pago (el arriendo del 1 al 5); dia_mes es el último. */
  dia_desde?: number | null;
  nota?: string | null;
  /** Negocio de Codec POS que paga esta cuota: se le avisa 2 días antes. */
  cliente_id?: string | null;
  avisar_cliente?: boolean;
}
export interface PersonaFinanzas { empleado_id: string; nombre: string; usuario: string | null; negocio: string | null; rol: RolFinanzas }

export interface DatosFinanzas {
  cuentas: CuentaFinanzas[];
  movimientos: MovimientoFinanzas[];
  presupuestos: PresupuestoFinanzas[];
  metas: MetaFinanzas[];
  deudas: DeudaFinanzas[];
  fijos: FijoFinanzas[];
}

// ── Categorías ────────────────────────────────────────────────────────────

/** Nombre del ícono (lucide) de cada categoría; el dibujo vive en components/IconoFinanzas.tsx. */
export type IconoFinanzas =
  | 'carrito' | 'casa' | 'bombillo' | 'bus' | 'salud' | 'libro' | 'cubiertos' | 'pelicula' | 'camisa' | 'celular'
  | 'familia' | 'enviar' | 'tarjeta' | 'caja' | 'cafe' | 'iglesia' | 'repetir' | 'edificio' | 'maletin' | 'herramienta'
  | 'apreton' | 'banco' | 'personas' | 'servidor' | 'megafono' | 'llave' | 'carro' | 'recibo' | 'camion' | 'billete'
  | 'mano' | 'regalo' | 'croissant' | 'pastel' | 'dulce' | 'gasolina' | 'cerveza' | 'pastilla' | 'sobre' | 'mensualidad';

export interface Categoria { id: string; nombre: string; icono: IconoFinanzas }

/** El ingreso personal que sale de la empresa: en la pestaña Empresa cuenta como retiro del dueño. */
export const CATEGORIA_RETIRO = 'retiro_empresa';
/** Gasto personal del diezmo: descuenta del diezmo pendiente del mes. */
export const CATEGORIA_DIEZMO = 'diezmo';
/** Tinto, mecato, postres: lo pequeño que se va sin sentirlo. */
export const CATEGORIA_HORMIGA = 'hormiga';

export const CATEGORIAS: Record<Ambito, Record<'ingreso' | 'gasto', Categoria[]>> = {
  personal: {
    gasto: [
      { id: 'vivienda', nombre: 'Arriendo y vivienda', icono: 'casa' },
      { id: 'servicios', nombre: 'Servicios públicos', icono: 'bombillo' },
      { id: 'mercado', nombre: 'Mercado y comida', icono: 'carrito' },
      { id: CATEGORIA_HORMIGA, nombre: 'Gastos hormiga', icono: 'cafe' },
      { id: 'transporte', nombre: 'Transporte', icono: 'bus' },
      { id: 'familia', nombre: 'Familia e hijos', icono: 'familia' },
      { id: CATEGORIA_DIEZMO, nombre: 'Diezmo y ofrendas', icono: 'iglesia' },
      { id: 'suscripciones', nombre: 'Suscripciones y apps', icono: 'repetir' },
      { id: 'celular', nombre: 'Celular e internet', icono: 'celular' },
      { id: 'salud', nombre: 'Salud', icono: 'salud' },
      { id: 'restaurantes', nombre: 'Restaurantes y salidas', icono: 'cubiertos' },
      { id: 'entretenimiento', nombre: 'Entretenimiento', icono: 'pelicula' },
      { id: 'ropa', nombre: 'Ropa y cuidado', icono: 'camisa' },
      { id: 'regalos', nombre: 'Regalos', icono: 'regalo' },
      { id: 'educacion', nombre: 'Educación', icono: 'libro' },
      { id: 'envios', nombre: 'Plata que envié', icono: 'enviar' },
      { id: 'deudas', nombre: 'Pago de deudas', icono: 'tarjeta' },
      { id: 'otros', nombre: 'Otros', icono: 'caja' },
    ],
    ingreso: [
      { id: CATEGORIA_RETIRO, nombre: 'Retiro de la empresa', icono: 'edificio' },
      { id: 'salario', nombre: 'Salario', icono: 'maletin' },
      { id: 'extra', nombre: 'Trabajos extra', icono: 'herramienta' },
      { id: 'cobro_deuda', nombre: 'Me pagaron una deuda', icono: 'apreton' },
      { id: 'prestamo', nombre: 'Préstamo recibido', icono: 'banco' },
      { id: 'otros', nombre: 'Otros', icono: 'caja' },
    ],
  },
  empresa: {
    gasto: [
      { id: 'nomina', nombre: 'Nómina y pagos a personas', icono: 'personas' },
      { id: 'software', nombre: 'Software y servidores', icono: 'servidor' },
      { id: 'publicidad', nombre: 'Publicidad', icono: 'megafono' },
      { id: 'arriendo', nombre: 'Arriendo y oficina', icono: 'edificio' },
      { id: 'servicios', nombre: 'Servicios e internet', icono: 'bombillo' },
      { id: 'equipos', nombre: 'Equipos y repuestos', icono: 'llave' },
      { id: 'transporte', nombre: 'Transporte', icono: 'carro' },
      { id: 'impuestos', nombre: 'Impuestos y contador', icono: 'recibo' },
      { id: 'proveedores', nombre: 'Proveedores', icono: 'camion' },
      { id: 'deudas', nombre: 'Pago de deudas', icono: 'tarjeta' },
      { id: 'otros', nombre: 'Otros', icono: 'caja' },
    ],
    ingreso: [
      { id: 'mensualidades', nombre: 'Mensualidades de clientes', icono: 'mensualidad' },
      { id: 'ventas_fuera', nombre: 'Ventas y proyectos', icono: 'billete' },
      { id: 'aporte_dueno', nombre: 'Aporte del dueño', icono: 'mano' },
      { id: 'cobro_deuda', nombre: 'Me pagaron una deuda', icono: 'apreton' },
      { id: 'otros', nombre: 'Otros', icono: 'caja' },
    ],
  },
};

export function categoriaDe(ambito: Ambito, tipo: TipoMovimiento, id: string): Categoria {
  if (tipo === 'transferencia') return { id: 'transferencia', nombre: 'Entre mis cuentas', icono: 'repetir' };
  return CATEGORIAS[ambito][tipo].find((c) => c.id === id)
    ?? CATEGORIAS[ambito === 'personal' ? 'empresa' : 'personal'][tipo].find((c) => c.id === id)
    ?? { id, nombre: id.replace(/_/g, ' '), icono: 'caja' };
}

// ── Fechas ────────────────────────────────────────────────────────────────

/** 'YYYY-MM' del mes. */
export const claveMes = (fecha: string) => fecha.slice(0, 7);

export function mesActual(hoy = new Date()): string {
  return `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}`;
}

export function moverMes(mes: string, delta: number): string {
  const [y, m] = mes.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function rangoMes(mes: string): { desde: string; hasta: string } {
  const [y, m] = mes.split('-').map(Number);
  const ultimo = new Date(y, m, 0).getDate();
  return { desde: `${mes}-01`, hasta: `${mes}-${String(ultimo).padStart(2, '0')}` };
}

export function nombreMes(mes: string): string {
  const [y, m] = mes.split('-').map(Number);
  const t = new Date(y, m - 1, 1).toLocaleDateString('es-CO', { month: 'long', year: 'numeric' });
  return t.charAt(0).toUpperCase() + t.slice(1);
}

// ── Registro rápido (botón flotante) ─────────────────────────────────────

export interface Atajo {
  id: string;
  nombre: string;
  icono: IconoFinanzas;
  tipo: 'gasto' | 'ingreso';
  categoria: string;
  /** Valor sugerido la primera vez; después se recuerda el último que usaste. */
  valor: number;
}

/** Lo que uno hace a diario: un toque, el valor y listo. */
export const ATAJOS: Atajo[] = [
  { id: 'tinto', nombre: 'Tinto', icono: 'cafe', tipo: 'gasto', categoria: CATEGORIA_HORMIGA, valor: 2000 },
  { id: 'desayuno', nombre: 'Desayuno', icono: 'croissant', tipo: 'gasto', categoria: 'mercado', valor: 8000 },
  { id: 'almuerzo', nombre: 'Almuerzo', icono: 'cubiertos', tipo: 'gasto', categoria: 'mercado', valor: 15000 },
  { id: 'postre', nombre: 'Postre', icono: 'pastel', tipo: 'gasto', categoria: CATEGORIA_HORMIGA, valor: 6000 },
  { id: 'mecato', nombre: 'Mecato', icono: 'dulce', tipo: 'gasto', categoria: CATEGORIA_HORMIGA, valor: 3000 },
  { id: 'mercado', nombre: 'Mercado', icono: 'carrito', tipo: 'gasto', categoria: 'mercado', valor: 50000 },
  { id: 'transporte', nombre: 'Transporte', icono: 'bus', tipo: 'gasto', categoria: 'transporte', valor: 3200 },
  { id: 'gasolina', nombre: 'Gasolina', icono: 'gasolina', tipo: 'gasto', categoria: 'transporte', valor: 30000 },
  { id: 'regalo', nombre: 'Regalo', icono: 'regalo', tipo: 'gasto', categoria: 'regalos', valor: 50000 },
  { id: 'salida', nombre: 'Salida', icono: 'cerveza', tipo: 'gasto', categoria: 'restaurantes', valor: 40000 },
  { id: 'recarga', nombre: 'Recarga', icono: 'celular', tipo: 'gasto', categoria: 'celular', valor: 10000 },
  { id: 'diezmo', nombre: 'Diezmo', icono: 'iglesia', tipo: 'gasto', categoria: CATEGORIA_DIEZMO, valor: 50000 },
];

const CLAVE_ATAJOS = 'codecpos_finanzas_atajos';
const CLAVE_CUENTA = 'codecpos_finanzas_ultima_cuenta';

/** Último valor usado en cada atajo (por celular). */
export function valorAtajo(a: Atajo): number {
  try { return Number(JSON.parse(localStorage.getItem(CLAVE_ATAJOS) || '{}')[a.id]) || a.valor; } catch { return a.valor; }
}
export function recordarValorAtajo(id: string, valor: number) {
  try {
    const m = JSON.parse(localStorage.getItem(CLAVE_ATAJOS) || '{}');
    m[id] = valor;
    localStorage.setItem(CLAVE_ATAJOS, JSON.stringify(m));
  } catch { /* sin almacenamiento */ }
}
export const ultimaCuenta = () => { try { return localStorage.getItem(CLAVE_CUENTA) || ''; } catch { return ''; } };
export const recordarCuenta = (id: string) => { try { localStorage.setItem(CLAVE_CUENTA, id); } catch { /* sin almacenamiento */ } };

/** Aviso para que Mis finanzas se recargue cuando el botón flotante anota algo. */
export const EVENTO_FINANZAS = 'codecpos:finanzas-cambio';
export const avisarCambioFinanzas = () => window.dispatchEvent(new CustomEvent(EVENTO_FINANZAS));

// ── Cálculos ──────────────────────────────────────────────────────────────

/** Saldo de cada cuenta: inicial + ingresos − gastos ± transferencias (todo el historial). */
export function saldosPorCuenta(cuentas: CuentaFinanzas[], movimientos: MovimientoFinanzas[]): Map<string, number> {
  const saldos = new Map(cuentas.map((c) => [c.id, Number(c.saldo_inicial) || 0]));
  const sumar = (id: string | null, v: number) => { if (id && saldos.has(id)) saldos.set(id, (saldos.get(id) || 0) + v); };
  for (const m of movimientos) {
    const v = Number(m.monto) || 0;
    if (m.tipo === 'ingreso') sumar(m.cuenta_id, v);
    else if (m.tipo === 'gasto') sumar(m.cuenta_id, -v);
    else { sumar(m.cuenta_id, -v); sumar(m.cuenta_destino_id, v); }
  }
  return saldos;
}

export interface ResumenAmbito {
  ingresos: number;
  gastos: number;
  balance: number;
  /** % del ingreso que quedó (balance / ingresos). */
  tasaAhorro: number;
  porCategoria: Array<{ categoria: Categoria; total: number }>;
}

export function resumenDelMes(movimientos: MovimientoFinanzas[], mes: string, ambito: Ambito): ResumenAmbito {
  const delMes = movimientos.filter((m) => m.ambito === ambito && claveMes(m.fecha) === mes);
  const ingresos = delMes.filter((m) => m.tipo === 'ingreso').reduce((a, m) => a + Number(m.monto), 0);
  const gastos = delMes.filter((m) => m.tipo === 'gasto').reduce((a, m) => a + Number(m.monto), 0);
  const porId = new Map<string, number>();
  for (const m of delMes) if (m.tipo === 'gasto') porId.set(m.categoria, (porId.get(m.categoria) || 0) + Number(m.monto));
  return {
    ingresos, gastos, balance: ingresos - gastos,
    tasaAhorro: ingresos > 0 ? ((ingresos - gastos) / ingresos) * 100 : 0,
    porCategoria: [...porId.entries()]
      .map(([id, total]) => ({ categoria: categoriaDe(ambito, 'gasto', id), total }))
      .sort((a, b) => b.total - a.total),
  };
}

/** Lo que el dueño sacó de la empresa en el mes (ingresos personales «Retiro de la empresa»). */
export function retirosDelMes(movimientos: MovimientoFinanzas[], mes: string): number {
  return movimientos
    .filter((m) => m.ambito === 'personal' && m.tipo === 'ingreso' && m.categoria === CATEGORIA_RETIRO && claveMes(m.fecha) === mes)
    .reduce((a, m) => a + Number(m.monto), 0);
}

export interface MesCompleto {
  /** Todo lo que entró este mes (personal y empresa registrados aquí). */
  entro: number;
  /** Todo lo que salió este mes. */
  salio: number;
  /** entro − salio: cada mes arranca en 0. */
  queda: number;
  personal: ResumenAmbito;
  empresa: ResumenAmbito;
  /** Movimientos del mes, del más reciente al más viejo (sin transferencias entre cuentas propias en los totales). */
  movimientos: MovimientoFinanzas[];
  porRevisar: MovimientoFinanzas[];
  /** Gasto promedio por día transcurrido del mes. */
  promedioDiario: number;
}

/**
 * El mes como un libro aparte: del día 1 al último día empieza en 0. Las
 * transferencias entre tus cuentas no cuentan como entrada ni salida.
 */
export function mesCompleto(movimientos: MovimientoFinanzas[], mes: string, hoy = new Date()): MesCompleto {
  const delMes = movimientos
    .filter((m) => claveMes(m.fecha) === mes)
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || String((b as any).created_at || '').localeCompare(String((a as any).created_at || '')));
  const personal = resumenDelMes(movimientos, mes, 'personal');
  const empresa = resumenDelMes(movimientos, mes, 'empresa');
  const entro = personal.ingresos + empresa.ingresos;
  const salio = personal.gastos + empresa.gastos;
  const { hasta } = rangoMes(mes);
  const dias = mes === mesActual(hoy) ? hoy.getDate() : mes < mesActual(hoy) ? Number(hasta.slice(8)) : 1;
  return {
    entro, salio, queda: entro - salio, personal, empresa,
    movimientos: delMes,
    porRevisar: delMes.filter((m) => m.por_revisar),
    promedioDiario: dias > 0 ? salio / dias : 0,
  };
}

export interface UsoPresupuesto { presupuesto: PresupuestoFinanzas; categoria: Categoria; gastado: number; porcentaje: number; estado: 'bien' | 'cerca' | 'pasado' }

export function usoPresupuestos(presupuestos: PresupuestoFinanzas[], movimientos: MovimientoFinanzas[], mes: string): UsoPresupuesto[] {
  return presupuestos.map((p) => {
    const gastado = movimientos
      .filter((m) => m.tipo === 'gasto' && m.ambito === p.ambito && m.categoria === p.categoria && claveMes(m.fecha) === mes)
      .reduce((a, m) => a + Number(m.monto), 0);
    const porcentaje = p.monto_mensual > 0 ? (gastado / Number(p.monto_mensual)) * 100 : 0;
    return {
      presupuesto: p, categoria: categoriaDe(p.ambito, 'gasto', p.categoria), gastado, porcentaje,
      estado: (porcentaje > 100 ? 'pasado' : porcentaje >= 80 ? 'cerca' : 'bien') as UsoPresupuesto['estado'],
    };
  }).sort((a, b) => b.porcentaje - a.porcentaje);
}

/** Abonado y saldo de una deuda: los movimientos ligados a ella. */
export function estadoDeuda(deuda: DeudaFinanzas, movimientos: MovimientoFinanzas[]): { abonado: number; saldo: number } {
  const abonado = movimientos.filter((m) => m.deuda_id === deuda.id).reduce((a, m) => a + Number(m.monto), 0);
  return { abonado, saldo: Math.max(0, Number(deuda.monto) - abonado) };
}

export interface EstadoFijo { fijo: FijoFinanzas; pagado: boolean; vencido: boolean; diasParaPagar: number }

/** Pagos fijos del mes: pagado si hay un movimiento ligado ese mes. */
export function estadoFijos(fijos: FijoFinanzas[], movimientos: MovimientoFinanzas[], mes: string, hoy = new Date()): EstadoFijo[] {
  const esMesActual = mes === mesActual(hoy);
  return fijos.filter((f) => fijoAplica(f, mes) && (f.tipo ?? 'gasto') === 'gasto').map((fijo) => {
    const pagado = movimientos.some((m) => m.fijo_id === fijo.id && claveMes(m.fecha) === mes);
    const { hasta } = rangoMes(mes);
    const dia = Math.min(fijo.dia_mes, Number(hasta.slice(8)));
    const diasParaPagar = esMesActual ? dia - hoy.getDate() : mes < mesActual(hoy) ? -1 : 99;
    return { fijo, pagado, vencido: !pagado && diasParaPagar < 0, diasParaPagar };
  }).sort((a, b) => Number(a.pagado) - Number(b.pagado) || a.fijo.dia_mes - b.fijo.dia_mes);
}

export interface UtilidadEmpresa {
  ventas: number;
  costoVentas: number;
  gastosCaja: number;
  ingresosExtra: number;
  gastosExtra: number;
  utilidad: number;
  margen: number;
  retiros: number;
  /** Lo que queda en la empresa después de lo que el dueño sacó. */
  queda: number;
}

/**
 * Utilidad real de la empresa en el mes: lo que vendió la caja (sin propina,
 * menos devoluciones, más ingresos extra) menos el costo de lo vendido y los
 * gastos de la caja, más y menos lo registrado aquí como empresa.
 */
export function utilidadEmpresa(
  caja: { ingresos: number; gastos: number; costo: number },
  movimientos: MovimientoFinanzas[],
  mes: string,
): UtilidadEmpresa {
  const r = resumenDelMes(movimientos, mes, 'empresa');
  const utilidad = caja.ingresos + r.ingresos - caja.costo - caja.gastos - r.gastos;
  const base = caja.ingresos + r.ingresos;
  const retiros = retirosDelMes(movimientos, mes);
  return {
    ventas: caja.ingresos, costoVentas: caja.costo, gastosCaja: caja.gastos,
    ingresosExtra: r.ingresos, gastosExtra: r.gastos,
    utilidad, margen: base > 0 ? (utilidad / base) * 100 : 0,
    retiros, queda: utilidad - retiros,
  };
}

/** Cuánto hay que ahorrar al mes para llegar a la meta en la fecha límite. */
export function cuotaMensualMeta(meta: MetaFinanzas, hoy = new Date()): number | null {
  if (!meta.fecha_limite) return null;
  const falta = Math.max(0, Number(meta.objetivo) - Number(meta.ahorrado));
  if (falta === 0) return 0;
  const [y, m] = meta.fecha_limite.split('-').map(Number);
  const meses = (y - hoy.getFullYear()) * 12 + (m - 1 - hoy.getMonth()) + 1;
  return meses <= 0 ? falta : falta / meses;
}


// ── Plan del mes: lo esperado contra lo real ──────────────────────────────

/** ¿Este fijo va en el mes? (cada N meses desde mes_inicio, hasta hasta_mes). */
export function fijoAplica(f: Pick<FijoFinanzas, 'cada_meses' | 'mes_inicio' | 'hasta_mes' | 'activo'>, mes: string): boolean {
  if (!f.activo) return false;
  if (f.hasta_mes && mes > f.hasta_mes) return false;
  if (f.mes_inicio && mes < f.mes_inicio) return false;
  const cada = f.cada_meses || 1;
  if (cada > 1 && f.mes_inicio) {
    const n = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7));
    return (n(mes) - n(f.mes_inicio)) % cada === 0;
  }
  return true;
}

export interface LineaPlan {
  fijo: FijoFinanzas;
  /** Lo que se espera (promedio). */
  esperado: number;
  /** Lo que de verdad entró o salió ligado a este fijo en el mes. */
  real: number;
  hecho: boolean;
  /** Día del mes en que toca (ajustado a meses cortos). */
  dia: number;
  /** Primer día del rango de pago (igual a dia si no hay rango). */
  desde: number;
  /** Días que faltan para el último día (negativo: ya pasó). 99 si el mes es futuro. */
  faltan: number;
  /** Hoy está dentro del rango de pago. */
  enRango: boolean;
  vencido: boolean;
}

export interface PlanDelMes {
  ingresos: LineaPlan[];
  gastos: LineaPlan[];
  /** Topes de gastos variables (mercado, transporte, hormiga...). */
  variables: UsoPresupuesto[];
  ingresoEsperado: number;
  ingresoRecibido: number;
  ingresoPendiente: number;
  gastoFijoEsperado: number;
  gastoFijoPagado: number;
  gastoFijoPendiente: number;
  variableEsperado: number;
  variableGastado: number;
  /** Lo que falta por gastar de los topes variables (nunca negativo). */
  variablePendiente: number;
}

export function planDelMes(datos: Pick<DatosFinanzas, 'fijos' | 'movimientos' | 'presupuestos'>, mes: string, hoy = new Date()): PlanDelMes {
  const { hasta } = rangoMes(mes);
  const ultimo = Number(hasta.slice(8));
  const actual = mesActual(hoy);
  const lineas = datos.fijos.filter((f) => fijoAplica(f, mes)).map((fijo): LineaPlan => {
    const ligados = datos.movimientos.filter((m) => m.fijo_id === fijo.id && claveMes(m.fecha) === mes);
    const real = ligados.reduce((a, m) => a + Number(m.monto), 0);
    const dia = Math.min(fijo.dia_mes, ultimo);
    const desde = Math.min(fijo.dia_desde ?? dia, dia);
    const faltan = mes === actual ? dia - hoy.getDate() : mes < actual ? -99 : 99;
    const hecho = ligados.length > 0;
    const enRango = mes === actual && hoy.getDate() >= desde && hoy.getDate() <= dia;
    return { fijo, esperado: Number(fijo.monto), real, hecho, dia, desde, faltan, enRango, vencido: !hecho && faltan < 0 };
  }).sort((a, b) => Number(a.hecho) - Number(b.hecho) || a.dia - b.dia);
  const ingresos = lineas.filter((l) => (l.fijo.tipo ?? 'gasto') === 'ingreso');
  const gastos = lineas.filter((l) => (l.fijo.tipo ?? 'gasto') === 'gasto');
  const variables = usoPresupuestos(datos.presupuestos, datos.movimientos, mes);
  const suma = (l: LineaPlan[], f: (x: LineaPlan) => number) => l.reduce((a, x) => a + f(x), 0);
  return {
    ingresos, gastos, variables,
    ingresoEsperado: suma(ingresos, (x) => x.esperado),
    ingresoRecibido: suma(ingresos, (x) => x.real),
    ingresoPendiente: suma(ingresos, (x) => (x.hecho ? 0 : x.esperado)),
    gastoFijoEsperado: suma(gastos, (x) => x.esperado),
    gastoFijoPagado: suma(gastos, (x) => x.real),
    gastoFijoPendiente: suma(gastos, (x) => (x.hecho ? 0 : x.esperado)),
    variableEsperado: variables.reduce((a, v) => a + Number(v.presupuesto.monto_mensual), 0),
    variableGastado: variables.reduce((a, v) => a + v.gastado, 0),
    variablePendiente: variables.reduce((a, v) => a + Math.max(0, Number(v.presupuesto.monto_mensual) - v.gastado), 0),
  };
}

// ── Diezmo ────────────────────────────────────────────────────────────────

export interface Diezmo {
  /** Lo que te quedó a ti en el mes: ingresos personales (sin préstamos). */
  base: number;
  diezmo: number;
  entregado: number;
  pendiente: number;
}

/** 10 % de lo que te entra a ti (lo que retiras de la empresa y tus otros ingresos). Los préstamos no son ingreso. */
export function diezmoDelMes(movimientos: MovimientoFinanzas[], mes: string, porcentaje = 10): Diezmo {
  const delMes = movimientos.filter((m) => claveMes(m.fecha) === mes && m.ambito === 'personal');
  const base = delMes.filter((m) => m.tipo === 'ingreso' && m.categoria !== 'prestamo').reduce((a, m) => a + Number(m.monto), 0);
  const entregado = delMes.filter((m) => m.tipo === 'gasto' && m.categoria === CATEGORIA_DIEZMO).reduce((a, m) => a + Number(m.monto), 0);
  const diezmo = Math.round((base * porcentaje) / 100);
  return { base, diezmo, entregado, pendiente: Math.max(0, diezmo - entregado) };
}

// ── Regla 50/50 de la empresa ─────────────────────────────────────────────

export interface Reparto {
  utilidad: number;
  /** Lo que puedes llevarte (50 % de la utilidad). */
  paraTi: number;
  /** Lo que se queda para hacer crecer la empresa. */
  paraEmpresa: number;
  retirado: number;
  /** Positivo: aún puedes retirar eso; negativo: retiraste de más. */
  puedesRetirar: number;
  porcentajeRetirado: number;
}

export function reparto5050(utilidad: number, retirado: number, partePropia = 50): Reparto {
  const paraTi = Math.max(0, Math.round((utilidad * partePropia) / 100));
  return {
    utilidad, paraTi, paraEmpresa: Math.max(0, utilidad - paraTi), retirado,
    puedesRetirar: paraTi - retirado,
    porcentajeRetirado: utilidad > 0 ? (retirado / utilidad) * 100 : retirado > 0 ? 100 : 0,
  };
}

// ── Proyección al cierre del mes ──────────────────────────────────────────

export interface Proyeccion {
  saldoHoy: number;
  porCobrar: number;
  fijosPorPagar: number;
  variablesPorGastar: number;
  diezmoPendiente: number;
  /** Lo que tendrías en tus cuentas el último día del mes si todo sale como está planeado. */
  alCierre: number;
}

export function proyeccionCierre(saldoHoy: number, plan: PlanDelMes, diezmo: Diezmo): Proyeccion {
  const alCierre = saldoHoy + plan.ingresoPendiente - plan.gastoFijoPendiente - plan.variablePendiente - diezmo.pendiente;
  return {
    saldoHoy, porCobrar: plan.ingresoPendiente, fijosPorPagar: plan.gastoFijoPendiente,
    variablesPorGastar: plan.variablePendiente, diezmoPendiente: diezmo.pendiente, alCierre,
  };
}

// ── Tarjetas de crédito ───────────────────────────────────────────────────

export const esTarjeta = (c: Pick<CuentaFinanzas, 'tipo'>) => c.tipo === 'tarjeta';

/** Uso sano del cupo: por debajo de esto el historial crediticio mejora. */
export const USO_SANO_TARJETA = 30;

export interface EstadoTarjeta {
  cuenta: CuentaFinanzas;
  /** Lo que se debe hoy (positivo). */
  deuda: number;
  cupo: number;
  disponible: number;
  /** % del cupo usado. */
  uso: number;
  /** Hasta cuánto puedes deber sin pasar del uso sano. */
  topeSano: number;
  /** Próximo corte y próximo pago ('YYYY-MM-DD') y días que faltan. */
  corte: string | null; diasCorte: number | null;
  pago: string | null; diasPago: number | null;
  /** Compras con la tarjeta desde el último corte (van al próximo extracto). */
  desdeCorte: number;
}

const isoDia = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Ese día del mes (y, m), ajustado a meses cortos. */
const diaEnMes = (dia: number, y: number, m: number) => new Date(y, m, Math.min(dia, new Date(y, m + 1, 0).getDate()));

/** Próxima fecha, desde `desde` incluido, que cae en ese día del mes. */
function proximoDia(dia: number, desde: Date): Date {
  const base = new Date(desde.getFullYear(), desde.getMonth(), desde.getDate());
  const este = diaEnMes(dia, base.getFullYear(), base.getMonth());
  return este >= base ? este : diaEnMes(dia, base.getFullYear(), base.getMonth() + 1);
}

export function estadoTarjeta(cuenta: CuentaFinanzas, saldo: number, movimientos: MovimientoFinanzas[], hoy = new Date()): EstadoTarjeta {
  const deuda = Math.max(0, -saldo);
  const cupo = Number(cuenta.cupo) || 0;
  const base = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  const dias = (d: Date) => Math.round((d.getTime() - base.getTime()) / 86_400_000);
  const corte = cuenta.dia_corte ? proximoDia(cuenta.dia_corte, base) : null;
  const ultimoCorte = corte && cuenta.dia_corte ? diaEnMes(cuenta.dia_corte, corte.getFullYear(), corte.getMonth() - 1) : null;
  // El día de pago que cobra el último corte: el primero después de ese corte.
  // Si ya pasó, el que cobra el corte que viene.
  let pago: Date | null = null;
  if (cuenta.dia_pago) {
    pago = ultimoCorte ? proximoDia(cuenta.dia_pago, new Date(ultimoCorte.getTime() + 86_400_000)) : proximoDia(cuenta.dia_pago, base);
    if (pago < base && corte) pago = proximoDia(cuenta.dia_pago, new Date(corte.getTime() + 86_400_000));
  }
  const desde = ultimoCorte ? isoDia(ultimoCorte) : '';
  const desdeCorte = ultimoCorte
    ? movimientos.filter((m) => m.cuenta_id === cuenta.id && m.tipo === 'gasto' && m.fecha > desde).reduce((a, m) => a + Number(m.monto), 0)
    : 0;
  return {
    cuenta, deuda, cupo, disponible: Math.max(0, cupo - deuda),
    uso: cupo > 0 ? (deuda / cupo) * 100 : 0,
    topeSano: Math.round((cupo * USO_SANO_TARJETA) / 100),
    corte: corte ? isoDia(corte) : null, diasCorte: corte ? dias(corte) : null,
    pago: pago ? isoDia(pago) : null, diasPago: pago ? dias(pago) : null,
    desdeCorte,
  };
}

/** Consejos de una tarjeta: pagar el total a tiempo, no pasar del 30 % y comprar justo después del corte. */
export function consejosTarjeta(t: EstadoTarjeta, plataDisponible: number): Consejo[] {
  const c: Consejo[] = [];
  const n = t.cuenta.nombre;
  const id = t.cuenta.id;
  const dia = (iso: string | null) => (iso ? Number(iso.slice(8)) : 0);
  if (t.deuda > 0 && t.diasPago != null && t.diasPago <= 5) {
    c.push({ id: `tc-pago-${id}`, nivel: 'alerta', titulo: `Paga ${pesosCortos(t.deuda)} de ${n} ${t.diasPago === 0 ? 'hoy' : `antes del día ${dia(t.pago)}`}`, texto: 'Paga el total, no el mínimo: así no te cobran intereses. Hazlo con «Entre mis cuentas» desde Nequi o Global66.', accion: { tipo: 'ahorrar', etiqueta: 'Pagar' } });
  }
  if (t.cupo > 0 && t.uso > USO_SANO_TARJETA) {
    c.push({ id: `tc-uso-${id}`, nivel: t.uso >= 70 ? 'alerta' : 'aviso', titulo: `Usas el ${Math.round(t.uso)} % del cupo de ${n}`, texto: `Lo sano es deber menos de ${pesosCortos(t.topeSano)} (el ${USO_SANO_TARJETA} %). Abona ${pesosCortos(t.deuda - t.topeSano)} y frena las compras con ella hasta el próximo pago.` });
  }
  if (t.deuda > 0 && t.deuda > plataDisponible) {
    c.push({ id: `tc-cubre-${id}`, nivel: 'alerta', titulo: `Debes en ${n} más de lo que tienes`, texto: `Debes ${pesosCortos(t.deuda)} y en tus cuentas hay ${pesosCortos(Math.max(0, plataDisponible))}. No la uses más hasta que entre plata.` });
  }
  if (t.diasCorte != null && t.diasCorte <= 3) {
    const siguiente = t.corte ? new Date(`${t.corte}T12:00:00`) : null;
    if (siguiente) siguiente.setDate(siguiente.getDate() + 1);
    c.push({ id: `tc-corte-${id}`, nivel: 'idea', titulo: `El corte de ${n} es ${t.diasCorte === 0 ? 'hoy' : `en ${t.diasCorte} días`}`, texto: `Si tienes una compra grande, hazla desde el día ${siguiente ? siguiente.getDate() : ''}: entra al otro extracto y tienes más tiempo para pagarla sin intereses.` });
  }
  if (t.cupo > 0 && t.uso <= USO_SANO_TARJETA) {
    const margen = Math.max(0, t.topeSano - t.deuda);
    c.push({ id: `tc-bien-${id}`, nivel: 'bien', titulo: `${n}: puedes usar ${pesosCortos(margen)} sin pasarte del ${USO_SANO_TARJETA} %`, texto: 'Compra a 1 cuota (sin intereses) y solo lo que alcances a pagar completo el día de pago.' });
  }
  return c;
}

// ── Asesor: consejos y recordatorios del mes, con reglas ─────────────────

export interface Consejo {
  id: string;
  nivel: 'alerta' | 'aviso' | 'bien' | 'idea';
  titulo: string;
  texto: string;
  /** Acción sugerida que la pantalla sabe hacer. */
  accion?: { tipo: 'anotar' | 'revisar' | 'cobrar' | 'pagar' | 'diezmo' | 'ahorrar' | 'meta' | 'cuentas'; etiqueta: string; fijoId?: string };
}

const pesosCortos = (v: number) => `$${Math.round(v).toLocaleString('es-CO')}`;

export function asesor(
  datos: DatosFinanzas,
  mes: string,
  extra: { saldos: Map<string, number>; plan: PlanDelMes; diezmo: Diezmo; proyeccion: Proyeccion; reparto: Reparto | null },
  hoy = new Date(),
): Consejo[] {
  const c: Consejo[] = [];
  const esteMes = mes === mesActual(hoy);
  const delMes = datos.movimientos.filter((m) => claveMes(m.fecha) === mes);
  const { plan, diezmo, proyeccion, reparto, saldos } = extra;

  if (esteMes) {
    // ¿Se te olvidó anotar?
    const hoyISO = `${mes}-${String(hoy.getDate()).padStart(2, '0')}`;
    const ultimo = delMes.map((m) => m.fecha).sort().pop();
    const diasSin = ultimo ? Math.round((new Date(`${hoyISO}T12:00:00`).getTime() - new Date(`${ultimo}T12:00:00`).getTime()) / 86_400_000) : hoy.getDate() - 1;
    if (diasSin >= 2) c.push({ id: 'sin-anotar', nivel: 'aviso', titulo: `Llevas ${diasSin} días sin anotar nada`, texto: '¿Seguro que no gastaste ni te entró plata? Anótalo ahora que lo recuerdas.', accion: { tipo: 'anotar', etiqueta: 'Anotar' } });
    else if (!delMes.some((m) => m.fecha === hoyISO) && hoy.getHours() >= 19) c.push({ id: 'hoy', nivel: 'aviso', titulo: 'Hoy no has anotado nada', texto: 'Antes de dormir: ¿un tinto, un almuerzo, un pago que te llegó?', accion: { tipo: 'anotar', etiqueta: 'Anotar' } });

    const porRevisar = delMes.filter((m) => m.por_revisar).length;
    if (porRevisar > 0) c.push({ id: 'revisar', nivel: 'aviso', titulo: `${porRevisar} movimientos de tus billeteras por revisar`, texto: 'Llegaron solos. Revisa la categoría para que el mes cuadre.', accion: { tipo: 'revisar', etiqueta: 'Revisar' } });

    for (const l of plan.ingresos.filter((x) => !x.hecho)) {
      if (l.vencido) c.push({ id: `cobro-${l.fijo.id}`, nivel: 'alerta', titulo: `${l.fijo.nombre} no ha llegado`, texto: `Era el día ${l.dia} por ${pesosCortos(l.esperado)}. Escríbele o márcalo cuando llegue.`, accion: { tipo: 'cobrar', etiqueta: 'Ya llegó', fijoId: l.fijo.id } });
      else if (l.faltan <= 2) c.push({ id: `cobro-${l.fijo.id}`, nivel: 'idea', titulo: `${l.fijo.nombre} ${l.faltan === 0 ? 'es hoy' : `en ${l.faltan} días`}`, texto: `Esperas ${pesosCortos(l.esperado)}.${l.fijo.avisar_cliente ? ' Ya le avisamos al cliente.' : ''}` });
    }
    for (const l of plan.gastos.filter((x) => !x.hecho)) {
      if (l.vencido) c.push({ id: `pago-${l.fijo.id}`, nivel: 'alerta', titulo: `${l.fijo.nombre} venció el día ${l.dia}`, texto: `Esperado ${pesosCortos(l.esperado)}. Si ya lo pagaste, anótalo con el valor real.`, accion: { tipo: 'pagar', etiqueta: 'Pagar', fijoId: l.fijo.id } });
      else if (l.enRango && l.desde < l.dia) c.push({ id: `pago-${l.fijo.id}`, nivel: 'aviso', titulo: `${l.fijo.nombre}: ${l.faltan === 0 ? 'hoy es el último día' : `tienes hasta el día ${l.dia}`}`, texto: `Se paga del ${l.desde} al ${l.dia}, más o menos ${pesosCortos(l.esperado)}.`, accion: { tipo: 'pagar', etiqueta: 'Pagar', fijoId: l.fijo.id } });
      else if (l.faltan <= 2) c.push({ id: `pago-${l.fijo.id}`, nivel: 'aviso', titulo: `${l.fijo.nombre} ${l.faltan === 0 ? 'se paga hoy' : `se paga en ${l.faltan} días`}`, texto: `Más o menos ${pesosCortos(l.esperado)}.`, accion: { tipo: 'pagar', etiqueta: 'Pagar', fijoId: l.fijo.id } });
    }
  }

  // ¿Cómo va a cerrar el mes?
  if (esteMes && proyeccion.alCierre < 0) {
    c.push({ id: 'rojo', nivel: 'alerta', titulo: `Al ritmo de hoy cierras el mes en rojo por ${pesosCortos(-proyeccion.alCierre)}`, texto: `Recorta gastos variables o mueve un pago. Lo que más pesa: ${plan.variables[0] ? plan.variables[0].categoria.nombre.toLowerCase() : 'los gastos fijos'}.` });
  }
  const entro = delMes.filter((m) => m.tipo === 'ingreso').reduce((a, m) => a + Number(m.monto), 0);
  const salio = delMes.filter((m) => m.tipo === 'gasto').reduce((a, m) => a + Number(m.monto), 0);
  if (entro > 0 && salio > entro) c.push({ id: 'gastas-mas', nivel: 'alerta', titulo: 'Este mes sale más de lo que entra', texto: `Entró ${pesosCortos(entro)} y salió ${pesosCortos(salio)}. Mientras la empresa arranca, prioriza los gastos fijos y frena lo variable.` });
  else if (entro > 0 && (entro - salio) / entro >= 0.2) c.push({ id: 'ahorras', nivel: 'bien', titulo: `Vas guardando el ${Math.round(((entro - salio) / entro) * 100)} % de lo que entra`, texto: 'Buen ritmo. Lo ideal es pasar esa diferencia a tu cuenta de ahorro apenas llegue.' });

  for (const p of plan.variables) {
    if (p.estado === 'pasado') c.push({ id: `tope-${p.presupuesto.id}`, nivel: 'alerta', titulo: `Te pasaste en ${p.categoria.nombre.toLowerCase()}`, texto: `Llevas ${pesosCortos(p.gastado)} de ${pesosCortos(p.presupuesto.monto_mensual)}. Para lo que queda del mes, nada más en esa categoría.` });
    else if (p.estado === 'cerca' && esteMes) c.push({ id: `tope-${p.presupuesto.id}`, nivel: 'aviso', titulo: `${p.categoria.nombre} va en el ${Math.round(p.porcentaje)} %`, texto: `Te quedan ${pesosCortos(p.presupuesto.monto_mensual - p.gastado)} para el resto del mes.` });
  }

  const hormiga = delMes.filter((m) => m.tipo === 'gasto' && m.categoria === CATEGORIA_HORMIGA);
  const totalHormiga = hormiga.reduce((a, m) => a + Number(m.monto), 0);
  if (salio > 0 && totalHormiga / salio >= 0.08) c.push({ id: 'hormiga', nivel: 'aviso', titulo: `Los gastos hormiga van en ${pesosCortos(totalHormiga)}`, texto: `Son ${hormiga.length} compras pequeñas, el ${Math.round((totalHormiga / salio) * 100)} % de lo que salió. Al año serían unos ${pesosCortos(totalHormiga * 12)}.` });

  if (diezmo.pendiente > 0) c.push({ id: 'diezmo', nivel: 'idea', titulo: `Diezmo del mes: ${pesosCortos(diezmo.pendiente)} por entregar`, texto: `Es el 10 % de lo que te entró a ti (${pesosCortos(diezmo.base)}). Apártalo apenas recibas, antes de gastar.`, accion: { tipo: 'diezmo', etiqueta: 'Entregar' } });
  else if (diezmo.diezmo > 0) c.push({ id: 'diezmo', nivel: 'bien', titulo: 'Diezmo del mes al día', texto: `Entregaste ${pesosCortos(diezmo.entregado)} de ${pesosCortos(diezmo.diezmo)}.` });

  if (reparto && reparto.utilidad > 0) {
    if (reparto.puedesRetirar < 0) c.push({ id: '5050', nivel: 'aviso', titulo: `Retiraste ${pesosCortos(-reparto.puedesRetirar)} más de tu 50 %`, texto: `La empresa ganó ${pesosCortos(reparto.utilidad)}: lo sano es llevarte ${pesosCortos(reparto.paraTi)} y dejar el resto para que crezca.` });
    else c.push({ id: '5050', nivel: 'idea', titulo: `Puedes retirar ${pesosCortos(reparto.puedesRetirar)} este mes`, texto: `Con la regla 50/50: la mitad de la utilidad (${pesosCortos(reparto.paraTi)}) para ti y la otra mitad se queda en la empresa.` });
  } else if (reparto && reparto.retirado > 0) {
    c.push({ id: '5050', nivel: 'aviso', titulo: 'Estás retirando sin que la empresa deje utilidad', texto: `Llevas ${pesosCortos(reparto.retirado)} retirados. Mientras arranca es normal, pero anota cuánto le prestas a tu bolsillo.` });
  }

  // Tarjetas de crédito.
  const activas = datos.cuentas.filter((x) => x.activa);
  const tarjetas = activas.filter(esTarjeta).map((t) => estadoTarjeta(t, saldos.get(t.id) || 0, datos.movimientos, hoy));
  const plataDisponible = activas.filter((x) => !esTarjeta(x)).reduce((a, x) => a + (saldos.get(x.id) || 0), 0);
  if (esteMes) {
    for (const t of tarjetas) c.push(...consejosTarjeta(t, plataDisponible));
  }

  // Cuentas: ahorro, recibir y la que se va a cerrar.
  const ahorro = activas.find((x) => x.proposito === 'ahorro' || x.tipo === 'ahorro');
  if (esteMes && ahorro && entro > 0) {
    const alAhorro = delMes.filter((m) => m.tipo === 'transferencia' && m.cuenta_destino_id === ahorro.id).reduce((a, m) => a + Number(m.monto), 0);
    const meta = Math.round(entro * 0.1);
    if (alAhorro < meta) c.push({ id: 'pagate', nivel: 'idea', titulo: `Págate primero: pasa ${pesosCortos(meta - alAhorro)} a ${ahorro.nombre}`, texto: 'El 10 % de lo que entra, apenas entra. Lo que queda es lo que se gasta.', accion: { tipo: 'ahorrar', etiqueta: 'Pasar' } });
  }
  for (const x of activas.filter((x) => x.proposito === 'cerrar')) {
    const s = saldos.get(x.id) || 0;
    c.push(s > 0
      ? { id: `cerrar-${x.id}`, nivel: 'idea', titulo: `Pasa ${pesosCortos(s)} de ${x.nombre} y ciérrala`, texto: ahorro ? `Muévelo a ${ahorro.nombre} con «Entre mis cuentas».` : 'Muévelo a tu cuenta de ahorro.', accion: { tipo: 'ahorrar', etiqueta: 'Pasar' } }
      : { id: `cerrar-${x.id}`, nivel: 'bien', titulo: `${x.nombre} ya está en cero`, texto: 'Ya puedes cancelarla en el banco y quitarla de aquí.', accion: { tipo: 'cuentas', etiqueta: 'Cuentas' } });
  }
  if (activas.length > 0 && activas.every((x) => (saldos.get(x.id) || 0) === 0) && datos.movimientos.length === 0) {
    c.push({ id: 'saldos', nivel: 'aviso', titulo: 'Pon el saldo de hoy en cada cuenta', texto: 'Así la proyección del cierre del mes sale con tu plata real.', accion: { tipo: 'cuentas', etiqueta: 'Cuentas' } });
  }

  if (datos.metas.length === 0) {
    const fijos = plan.gastoFijoEsperado + plan.variableEsperado;
    if (fijos > 0) c.push({ id: 'emergencia', nivel: 'idea', titulo: `Arma un fondo de emergencia de ${pesosCortos(fijos * 3)}`, texto: 'Tres meses de tus gastos. Con eso un mes malo de la empresa no se vuelve una deuda.', accion: { tipo: 'meta', etiqueta: 'Crear meta' } });
  }

  const orden = { alerta: 0, aviso: 1, idea: 2, bien: 3 };
  return c.sort((a, b) => orden[a.nivel] - orden[b.nivel]);
}

// ── Datos ─────────────────────────────────────────────────────────────────

function cliente() {
  const c = getSupabaseClient();
  if (!c) throw new Error('nuestra base de datos no está configurada');
  return c;
}

function lanzar(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

export async function misLibros(): Promise<LibroFinanzas[]> {
  const { data, error } = await cliente().rpc('finanzas_mis_libros');
  lanzar(error);
  return (data as LibroFinanzas[]) || [];
}

export async function cargarDatos(libroId: string): Promise<DatosFinanzas> {
  const c = cliente();
  const tabla = <T,>(nombre: string, orden: string) =>
    traerTodo<T>((a, b) => c.from(nombre).select('*').eq('libro_id', libroId).order(orden, { ascending: false }).order('id').range(a, b));
  const [cuentas, movimientos, presupuestos, metas, deudas, fijos] = await Promise.all([
    tabla<CuentaFinanzas>('finanzas_cuentas', 'created_at'),
    tabla<MovimientoFinanzas>('finanzas_movimientos', 'fecha'),
    tabla<PresupuestoFinanzas>('finanzas_presupuestos', 'created_at'),
    tabla<MetaFinanzas>('finanzas_metas', 'created_at'),
    tabla<DeudaFinanzas>('finanzas_deudas', 'fecha'),
    tabla<FijoFinanzas>('finanzas_fijos', 'created_at'),
  ]);
  const num = <T extends Record<string, any>>(l: T[], campos: string[]) =>
    l.map((x) => { const y: any = { ...x }; for (const k of campos) if (y[k] != null) y[k] = Number(y[k]); return y as T; });
  return {
    cuentas: num(cuentas, ['saldo_inicial', 'cupo']).reverse(),
    movimientos: num(movimientos, ['monto']),
    presupuestos: num(presupuestos, ['monto_mensual']),
    metas: num(metas, ['objetivo', 'ahorrado']),
    deudas: num(deudas, ['monto']),
    fijos: num(fijos, ['monto']).filter((f) => f.activo),
  };
}

export type Tabla = 'finanzas_cuentas' | 'finanzas_movimientos' | 'finanzas_presupuestos' | 'finanzas_metas' | 'finanzas_deudas' | 'finanzas_fijos';

export async function guardar(tabla: Tabla, libroId: string, fila: Record<string, unknown> & { id?: string }): Promise<void> {
  const c = cliente();
  const { id, ...resto } = fila;
  const { error } = id
    ? await c.from(tabla).update(resto).eq('id', id).eq('libro_id', libroId)
    : await c.from(tabla).insert({ ...resto, libro_id: libroId });
  lanzar(error);
}

/** Anota un movimiento y devuelve su id (para poder deshacerlo). */
export async function anotar(libroId: string, fila: Record<string, unknown>): Promise<string> {
  const { data, error } = await cliente().from('finanzas_movimientos').insert({ ...fila, libro_id: libroId }).select('id').single();
  lanzar(error);
  return String((data as { id: string }).id);
}

export async function borrar(tabla: Tabla, libroId: string, id: string): Promise<void> {
  const { error } = await cliente().from(tabla).delete().eq('id', id).eq('libro_id', libroId);
  lanzar(error);
}

/** Código del libro para que la app Android anote los avisos de las billeteras. */
export async function tokenAvisos(libroId: string, nuevo = false): Promise<string> {
  const { data, error } = await cliente().rpc('finanzas_token_avisos', { p_libro: libroId, p_nuevo: nuevo });
  lanzar(error);
  return String(data || '');
}

/** El libro donde anota el botón flotante: el primero en que puedes escribir. */
let libroRapido: { empleado: string; libro: LibroFinanzas | null } | null = null;
export async function libroParaRegistrar(empleadoId: string): Promise<LibroFinanzas | null> {
  if (libroRapido?.empleado === empleadoId) return libroRapido.libro;
  const libros = await misLibros();
  const libro = libros.find((l) => l.rol !== 'lector') ?? null;
  libroRapido = { empleado: empleadoId, libro };
  return libro;
}

export async function cuentasDelLibro(libroId: string): Promise<CuentaFinanzas[]> {
  const { data, error } = await cliente().from('finanzas_cuentas').select('*').eq('libro_id', libroId).eq('activa', true).order('created_at');
  lanzar(error);
  return ((data as CuentaFinanzas[]) || []).map((c) => ({ ...c, saldo_inicial: Number(c.saldo_inicial) || 0 }));
}

export async function personas(libroId: string): Promise<PersonaFinanzas[]> {
  const { data, error } = await cliente().rpc('finanzas_personas', { p_libro: libroId });
  lanzar(error);
  return (data as PersonaFinanzas[]) || [];
}

export async function invitar(libroId: string, usuario: string, rol: RolFinanzas): Promise<string> {
  const { data, error } = await cliente().rpc('finanzas_invitar', { p_libro: libroId, p_usuario: usuario, p_rol: rol });
  lanzar(error);
  return String(data || usuario);
}

export async function quitarAcceso(libroId: string, empleadoId: string): Promise<void> {
  const { error } = await cliente().rpc('finanzas_quitar', { p_libro: libroId, p_empleado: empleadoId });
  lanzar(error);
}

// ── Escáner de facturas ───────────────────────────────────────────────────

export interface FacturaLeida {
  total: number;
  fecha: string | null;
  comercio: string | null;
  ambito: Ambito;
  categoria: string;
  descripcion: string;
  confianza: 'alta' | 'media' | 'baja';
}

/** Achica la foto (máximo 1600 px de lado) para que suba rápido y la IA la lea igual de bien. */
export function fotoParaLeer(archivo: Blob, ladoMaximo = 1600): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(archivo);
    const img = new Image();
    img.onload = () => {
      const escala = Math.min(1, ladoMaximo / Math.max(img.width, img.height));
      const lienzo = document.createElement('canvas');
      lienzo.width = Math.round(img.width * escala);
      lienzo.height = Math.round(img.height * escala);
      lienzo.getContext('2d')!.drawImage(img, 0, 0, lienzo.width, lienzo.height);
      URL.revokeObjectURL(url);
      resolve(lienzo.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('No se pudo abrir la foto')); };
    img.src = url;
  });
}

/** Manda la foto a la IA y devuelve valor, fecha, comercio y categoría sugeridos. */
export async function leerFactura(imagen: string): Promise<FacturaLeida> {
  const solo = (a: Ambito) => CATEGORIAS[a].gasto.map((c) => ({ id: c.id, nombre: c.nombre }));
  const { data, error } = await cliente().functions.invoke('leer-factura-finanzas', {
    body: { imageBase64: imagen, categorias: { personal: solo('personal'), empresa: solo('empresa') }, hoy: hoyLocal() },
  });
  if (error) throw new Error('No se pudo conectar con el lector de facturas');
  if (!data?.ok) throw new Error(data?.error || 'No se pudo leer la factura');
  return data as FacturaLeida;
}

function hoyLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
