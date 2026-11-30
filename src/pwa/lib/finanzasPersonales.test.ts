import { describe, expect, it } from 'vitest';
import {
  saldosPorCuenta, resumenDelMes, usoPresupuestos, estadoDeuda, estadoFijos, utilidadEmpresa, cuotaMensualMeta,
  moverMes, rangoMes, retirosDelMes, mesCompleto, fijoAplica, planDelMes, diezmoDelMes, reparto5050, proyeccionCierre, asesor, estadoTarjeta, consejosTarjeta, type FijoFinanzas, CATEGORIA_RETIRO, type MovimientoFinanzas,
} from './finanzasPersonales';

const mov = (p: Partial<MovimientoFinanzas>): MovimientoFinanzas => ({
  id: Math.random().toString(36), fecha: '2026-11-10', tipo: 'gasto', ambito: 'personal', categoria: 'otros', monto: 0,
  cuenta_id: null, cuenta_destino_id: null, descripcion: null, deuda_id: null, fijo_id: null, ...p,
});

describe('finanzas personales', () => {
  it('saldo por cuenta con transferencias', () => {
    const cuentas = [{ id: 'a', nombre: 'Efectivo', tipo: 'efectivo', saldo_inicial: 100, activa: true }, { id: 'b', nombre: 'Nequi', tipo: 'nequi', saldo_inicial: 0, activa: true }];
    const s = saldosPorCuenta(cuentas, [
      mov({ tipo: 'ingreso', monto: 500, cuenta_id: 'a' }),
      mov({ tipo: 'gasto', monto: 50, cuenta_id: 'a' }),
      mov({ tipo: 'transferencia', monto: 200, cuenta_id: 'a', cuenta_destino_id: 'b' }),
    ]);
    expect(s.get('a')).toBe(350);
    expect(s.get('b')).toBe(200);
  });

  it('resumen del mes separa personal y empresa y otros meses', () => {
    const m = [
      mov({ tipo: 'ingreso', monto: 1000 }),
      mov({ tipo: 'gasto', monto: 300, categoria: 'mercado' }),
      mov({ tipo: 'gasto', monto: 100, categoria: 'transporte' }),
      mov({ tipo: 'gasto', monto: 999, ambito: 'empresa' }),
      mov({ tipo: 'gasto', monto: 999, fecha: '2026-10-30' }),
    ];
    const r = resumenDelMes(m, '2026-11', 'personal');
    expect(r).toMatchObject({ ingresos: 1000, gastos: 400, balance: 600, tasaAhorro: 60 });
    expect(r.porCategoria[0].categoria.id).toBe('mercado');
  });

  it('presupuesto cerca y pasado', () => {
    const m = [mov({ monto: 85, categoria: 'mercado' }), mov({ monto: 120, categoria: 'ropa' })];
    const u = usoPresupuestos([
      { id: '1', ambito: 'personal', categoria: 'mercado', monto_mensual: 100 },
      { id: '2', ambito: 'personal', categoria: 'ropa', monto_mensual: 100 },
    ], m, '2026-11');
    expect(u.map((x) => x.estado)).toEqual(['pasado', 'cerca']);
  });

  it('deuda con abonos', () => {
    const d = { id: 'd', tipo: 'debo' as const, ambito: 'personal' as const, persona: 'Banco', concepto: null, monto: 1000, fecha: '2026-11-01', vence: null, saldada: false };
    expect(estadoDeuda(d, [mov({ monto: 300, deuda_id: 'd' }), mov({ monto: 50 })])).toEqual({ abonado: 300, saldo: 700 });
  });

  it('pagos fijos pagados y vencidos', () => {
    const fijos = [
      { id: 'f1', nombre: 'Arriendo', ambito: 'personal' as const, categoria: 'vivienda', monto: 800, dia_mes: 5, cuenta_id: null, activo: true },
      { id: 'f2', nombre: 'Internet', ambito: 'personal' as const, categoria: 'celular', monto: 90, dia_mes: 20, cuenta_id: null, activo: true },
    ];
    const e = estadoFijos(fijos, [mov({ fijo_id: 'f2', monto: 90 })], '2026-11', new Date(2026, 10, 10));
    const arriendo = e.find((x) => x.fijo.id === 'f1')!;
    expect(arriendo).toMatchObject({ pagado: false, vencido: true });
    expect(e.find((x) => x.fijo.id === 'f2')!.pagado).toBe(true);
  });

  it('utilidad de la empresa resta costo, gastos y retiros', () => {
    const m = [
      mov({ ambito: 'empresa', tipo: 'gasto', monto: 100 }),
      mov({ ambito: 'empresa', tipo: 'ingreso', monto: 50 }),
      mov({ ambito: 'personal', tipo: 'ingreso', categoria: CATEGORIA_RETIRO, monto: 300 }),
    ];
    const u = utilidadEmpresa({ ingresos: 1000, gastos: 200, costo: 150 }, m, '2026-11');
    expect(u.utilidad).toBe(600);
    expect(u.retiros).toBe(300);
    expect(u.queda).toBe(300);
    expect(retirosDelMes(m, '2026-10')).toBe(0);
  });

  it('meses y cuota de una meta', () => {
    expect(moverMes('2026-01', -1)).toBe('2025-12');
    expect(rangoMes('2026-02')).toEqual({ desde: '2026-02-01', hasta: '2026-02-28' });
    expect(cuotaMensualMeta({ id: 'm', nombre: 'Moto', objetivo: 1200, ahorrado: 200, fecha_limite: '2027-03-31' }, new Date(2026, 10, 26))).toBe(200);
  });

  it('cada mes arranca en 0: diciembre no arrastra noviembre', () => {
    const m = [
      mov({ tipo: 'ingreso', monto: 5000, fecha: '2026-11-30' }),
      mov({ tipo: 'gasto', monto: 2000, fecha: '2026-12-01', por_revisar: true }),
      mov({ tipo: 'ingreso', monto: 10000, fecha: '2026-12-05', ambito: 'empresa' }),
      mov({ tipo: 'transferencia', monto: 7000, fecha: '2026-12-06', cuenta_id: 'a', cuenta_destino_id: 'b' }),
    ];
    const dic = mesCompleto(m, '2026-12', new Date(2026, 11, 10));
    expect(dic.entro).toBe(10000);
    expect(dic.salio).toBe(2000);
    expect(dic.queda).toBe(8000);
    expect(dic.porRevisar).toHaveLength(1);
    expect(dic.promedioDiario).toBe(200);
    expect(mesCompleto(m, '2027-01', new Date(2027, 0, 1)).queda).toBe(0);
  });

  const fijo = (p: Partial<FijoFinanzas>): FijoFinanzas => ({
    id: Math.random().toString(36), nombre: 'x', ambito: 'personal', categoria: 'otros', monto: 100, dia_mes: 10, cuenta_id: null, activo: true,
    tipo: 'gasto', cada_meses: 1, mes_inicio: null, hasta_mes: null, ...p,
  });

  it('el agua cada dos meses y la cuota que se acaba', () => {
    const agua = fijo({ cada_meses: 2, mes_inicio: '2026-12' });
    expect(fijoAplica(agua, '2026-12')).toBe(true);
    expect(fijoAplica(agua, '2027-01')).toBe(false);
    expect(fijoAplica(agua, '2027-02')).toBe(true);
    expect(fijoAplica(agua, '2026-11')).toBe(false);
    const cuota = fijo({ hasta_mes: '2027-01' });
    expect(fijoAplica(cuota, '2027-01')).toBe(true);
    expect(fijoAplica(cuota, '2027-02')).toBe(false);
  });

  it('plan del mes: esperado contra real, cobros y proyección al cierre', () => {
    const papotas = fijo({ id: 'pap', tipo: 'ingreso', ambito: 'empresa', monto: 110000, dia_mes: 16 });
    const kubara = fijo({ id: 'kub', tipo: 'ingreso', ambito: 'empresa', monto: 80000, dia_mes: 21 });
    const arriendo = fijo({ id: 'arr', monto: 1080000, dia_mes: 5 });
    const luz = fijo({ id: 'luz', monto: 115000, dia_mes: 20 });
    const movimientos = [
      mov({ fecha: '2026-12-16', tipo: 'ingreso', ambito: 'empresa', monto: 110000, fijo_id: 'pap' }),
      mov({ fecha: '2026-12-05', tipo: 'gasto', monto: 1080000, fijo_id: 'arr' }),
      mov({ fecha: '2026-12-08', tipo: 'gasto', monto: 150000, categoria: 'mercado' }),
    ];
    const presupuestos = [{ id: 'p', ambito: 'personal' as const, categoria: 'mercado', monto_mensual: 400000 }];
    const plan = planDelMes({ fijos: [papotas, kubara, arriendo, luz], movimientos, presupuestos }, '2026-12', new Date(2026, 11, 18));
    expect(plan.ingresoEsperado).toBe(190000);
    expect(plan.ingresoRecibido).toBe(110000);
    expect(plan.ingresoPendiente).toBe(80000);
    expect(plan.gastoFijoPendiente).toBe(115000);
    expect(plan.variablePendiente).toBe(250000);
    const d = diezmoDelMes(movimientos, '2026-12');
    const p = proyeccionCierre(1000000, plan, d);
    expect(p.alCierre).toBe(1000000 + 80000 - 115000 - 250000);
  });

  it('diezmo sobre lo que te queda a ti, sin préstamos', () => {
    const m = [
      mov({ fecha: '2026-12-02', tipo: 'ingreso', categoria: 'retiro_empresa', monto: 1000000 }),
      mov({ fecha: '2026-12-03', tipo: 'ingreso', categoria: 'prestamo', monto: 500000 }),
      mov({ fecha: '2026-12-04', tipo: 'ingreso', ambito: 'empresa', categoria: 'mensualidades', monto: 800000 }),
      mov({ fecha: '2026-12-05', tipo: 'gasto', categoria: 'diezmo', monto: 40000 }),
    ];
    expect(diezmoDelMes(m, '2026-12')).toEqual({ base: 1000000, diezmo: 100000, entregado: 40000, pendiente: 60000 });
  });

  it('regla 50/50', () => {
    expect(reparto5050(1000000, 300000).puedesRetirar).toBe(200000);
    expect(reparto5050(1000000, 700000).puedesRetirar).toBe(-200000);
  });

  it('el asesor avisa cobros vencidos, días sin anotar y la cuenta por cerrar', () => {
    const kubara = fijo({ id: 'kub', nombre: 'Cuota KUBARA', tipo: 'ingreso', ambito: 'empresa', monto: 80000, dia_mes: 21 });
    const datos = {
      cuentas: [
        { id: 'nu', nombre: 'Nu Bank', tipo: 'ahorro', saldo_inicial: 0, activa: true, proposito: 'ahorro' as const },
        { id: 'bbva', nombre: 'BBVA', tipo: 'banco', saldo_inicial: 50000, activa: true, proposito: 'cerrar' as const },
      ],
      movimientos: [mov({ fecha: '2026-12-20', tipo: 'gasto', monto: 1000 })],
      presupuestos: [], metas: [], deudas: [], fijos: [kubara],
    };
    const hoy = new Date(2026, 11, 24, 10);
    const plan = planDelMes(datos, '2026-12', hoy);
    const d = diezmoDelMes(datos.movimientos, '2026-12');
    const saldos = new Map([['nu', 0], ['bbva', 50000]]);
    const c = asesor(datos, '2026-12', { saldos, plan, diezmo: d, proyeccion: proyeccionCierre(50000, plan, d), reparto: null }, hoy);
    const ids = c.map((x) => x.id);
    expect(ids).toContain('cobro-kub');
    expect(ids).toContain('sin-anotar');
    expect(ids).toContain('cerrar-bbva');
    expect(c[0].nivel).toBe('alerta');
  });
  it('rango de días: el arriendo del 1 al 5 avisa dentro del rango y vence después', () => {
    const arriendo = { id: 'a', nombre: 'Arriendo', ambito: 'personal', categoria: 'vivienda', monto: 1080000, dia_mes: 5, dia_desde: 1, cuenta_id: null, activo: true, tipo: 'gasto' } as FijoFinanzas;
    const dentro = planDelMes({ fijos: [arriendo], movimientos: [], presupuestos: [] }, '2026-12', new Date(2026, 11, 3));
    expect(dentro.gastos[0]).toMatchObject({ desde: 1, dia: 5, enRango: true, vencido: false, faltan: 2 });
    const despues = planDelMes({ fijos: [arriendo], movimientos: [], presupuestos: [] }, '2026-12', new Date(2026, 11, 6));
    expect(despues.gastos[0].vencido).toBe(true);
  });

  it('tarjeta: deuda, uso del cupo, corte y pago', () => {
    const nu = { id: 't', nombre: 'Tarjeta Nu', tipo: 'tarjeta', saldo_inicial: -61874, activa: true, cupo: 700000, dia_corte: 17, dia_pago: 27 };
    const hoy = new Date(2026, 10, 30);
    const t = estadoTarjeta(nu, -61874, [mov({ tipo: 'gasto', monto: 50000, cuenta_id: 't', fecha: '2026-11-20' }), mov({ tipo: 'gasto', monto: 9, cuenta_id: 't', fecha: '2026-11-10' })], hoy);
    expect(t.deuda).toBe(61874);
    expect(t.disponible).toBe(638126);
    expect(t.topeSano).toBe(210000);
    expect(t.corte).toBe('2026-12-17');
    expect(t.diasCorte).toBe(17);
    expect(t.pago).toBe('2026-12-27');
    expect(t.desdeCorte).toBe(50000);
    const ok = consejosTarjeta(t, 877894).map((c) => c.id);
    expect(ok).toContain('tc-bien-t');
    expect(ok).not.toContain('tc-uso-t');
    const alto = consejosTarjeta(estadoTarjeta(nu, -400000, [], new Date(2026, 11, 24)), 100000).map((c) => c.id);
    expect(alto).toEqual(expect.arrayContaining(['tc-pago-t', 'tc-uso-t', 'tc-cubre-t']));
  });
});
