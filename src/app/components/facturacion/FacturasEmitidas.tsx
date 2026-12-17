/**
 * Facturas electrónicas de venta emitidas — tabla principal del módulo.
 *
 * Lee facturas_electronicas (lo que emite el POS al cobrar, desde Electron):
 * el XML firmado ya queda guardado allí en el momento de la emisión, así que
 * esta pantalla no necesita que nadie «pase» archivos de un sistema a otro.
 */
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Search, RefreshCw, Eye, Download, Send, Mail, FileMinus2, CheckCircle2, Clock, Copy, X, Package, Loader2, FileCheck2, StickyNote } from 'lucide-react';
import { guardarNotaContador, listarFacturasDian, marcarCorreoEnviado } from '../../lib/supabase/facturaElectronicaDianService';
import { asegurarNumeracionNota, listarResolucionesPerfil } from '../../lib/supabase/fiscalProfileService';
import { listarNotasDeFactura, listarNotasDelCliente, type NotaConFactura } from '../../lib/supabase/notaAjusteDianService';
import { ManualDeliveryProvider } from '../../lib/dian/deliveryProvider';
import { emitirNotaAjuste, itemsDeFactura } from '../../lib/dian/emitirNotaAjuste';
import { calcularDocumentoFiscal, redondear2 } from '../../lib/dian/documentoFiscal';
import { devolverVentaPorNotaCredito, avisoDevolucionPorNota, CONCEPTOS_QUE_DEVUELVEN } from '../../lib/dian/devolucionPorNota';
import { prepararPaqueteEntrega } from '../../lib/dian/paqueteEntrega';
import { enviarFacturaPorCorreoNegocio } from '../../lib/dian/correoFacturas';
import { facturaReemplazada, referenciaVenta } from '../../lib/dian/refacturar';
import { ModalFacturarDeNuevo } from './ModalFacturarDeNuevo';
import {
  CONCEPTOS_NOTA_CREDITO, CONCEPTOS_NOTA_DEBITO, CONCEPTOS_NOTA_TIQUETE_POS,
  type FacturaElectronicaDian, type EstadoDocumentoDian, type ResolucionDian,
  type TipoNotaAjuste, type NotaAjusteDian, type ItemFacturaDian,
} from '../../lib/dian/types';
import { ModalVistaFactura } from '../factura/ModalVistaFactura';
import { datosPdfFacturaDianCompletos } from '../../lib/dian/representacionGrafica';
import { ESTADO_DIAN_UI, descargarTexto, money } from './comunes';

const delivery = new ManualDeliveryProvider();

type FiltroEstado = '' | 'aprobado' | 'pendiente' | 'rechazado';

const GRUPO_ESTADO: Record<Exclude<FiltroEstado, ''>, EstadoDocumentoDian[]> = {
  aprobado: ['accepted'],
  pendiente: ['draft', 'pending', 'signing', 'sent', 'contingency'],
  rechazado: ['rejected', 'error', 'cancelled'],
};

const campo = 'h-10 px-3 rounded-lg bg-slate-900 border border-slate-800 text-white text-sm';

interface Props {
  clienteId: string;
  /** Cambia para forzar una recarga desde afuera (botón «Actualizar» del módulo). */
  recarga?: number;
  /** Abre la pestaña de notas buscando esta factura. */
  onVerNotas?: (numeroFactura: string) => void;
  /** El negocio conectó su correo: Enviar manda la factura sin abrir otro programa. */
  correoConectado?: boolean;
  /** Quien emite la nota: queda como responsable de la devolución de la venta. */
  operador?: { id: string | null; nombre: string };
}

/** Parte devuelta de una línea de la factura, con sus impuestos en proporción. */
function lineaParcial(linea: ItemFacturaDian, cantidad: number): ItemFacturaDian {
  const factor = linea.cantidad > 0 ? cantidad / linea.cantidad : 0;
  return {
    ...linea,
    cantidad,
    subtotal: redondear2(linea.subtotal * factor),
    impuestos: linea.impuestos?.map((t) => ({ ...t, valor: redondear2(t.valor * factor) })),
  };
}

/** Mensajes de rechazo de la DIAN (ErrorMessage.string) de una respuesta guardada. */
function motivosDian(respuesta: Record<string, unknown> | undefined): string[] {
  const errores = (respuesta?.ErrorMessage as { string?: unknown } | undefined)?.string;
  const lista = Array.isArray(errores) ? errores : errores ? [errores] : [];
  return lista.map(String).filter((m) => /rechazo/i.test(m)).slice(0, 3);
}

export function FacturasEmitidas({ clienteId, recarga = 0, onVerNotas, correoConectado, operador }: Props) {
  const [facturas, setFacturas] = useState<FacturaElectronicaDian[]>([]);
  // Notas aprobadas por factura: la columna de estado dice si quedó anulada o ajustada.
  const [notasPorFactura, setNotasPorFactura] = useState<Record<string, NotaConFactura[]>>({});
  const [cargando, setCargando] = useState(true);
  const [filtros, setFiltros] = useState({ desde: '', hasta: '', texto: '', estado: '' as FiltroEstado });

  const [facturaVista, setFacturaVista] = useState<FacturaElectronicaDian | null>(null);
  const [facturaEnvio, setFacturaEnvio] = useState<FacturaElectronicaDian | null>(null);
  const [destino, setDestino] = useState('');
  const [armandoPaquete, setArmandoPaquete] = useState(false);
  const [enviandoCorreo, setEnviandoCorreo] = useState(false);

  const [facturaNota, setFacturaNota] = useState<FacturaElectronicaDian | null>(null);
  const [facturaRehacer, setFacturaRehacer] = useState<FacturaElectronicaDian | null>(null);
  const [resolucionesPerfil, setResolucionesPerfil] = useState<ResolucionDian[]>([]);
  const [notasFactura, setNotasFactura] = useState<NotaAjusteDian[]>([]);
  const [formNota, setFormNota] = useState({ tipo: 'credito' as TipoNotaAjuste, resolucionId: '', conceptoCodigo: '', motivo: '', total: '' });
  const [emitiendoNota, setEmitiendoNota] = useState(false);
  // Devolución parcial: qué productos de la factura vuelven, y cuántos.
  const [lineasFacturaNota, setLineasFacturaNota] = useState<ItemFacturaDian[]>([]);
  const [devolverCantidades, setDevolverCantidades] = useState<Record<number, number>>({});

  // Nota interna para el contador (no confundir con las notas crédito/débito de la DIAN).
  const [facturaNotaContador, setFacturaNotaContador] = useState<FacturaElectronicaDian | null>(null);
  const [textoNotaContador, setTextoNotaContador] = useState('');
  const [guardandoNotaContador, setGuardandoNotaContador] = useState(false);

  const abrirNotaContador = (f: FacturaElectronicaDian) => {
    setFacturaNotaContador(f);
    setTextoNotaContador(f.notaContador || '');
  };

  async function guardarNotaParaContador(texto: string) {
    const f = facturaNotaContador;
    if (!f?.id) return;
    setGuardandoNotaContador(true);
    try {
      await guardarNotaContador(f.id, texto);
      const nota = texto.trim() || undefined;
      setFacturas((lista) => lista.map((x) => (x.id === f.id ? { ...x, notaContador: nota } : x)));
      toast.success(nota ? 'Nota guardada para el contador' : 'Nota borrada', {
        description: nota && f.estado === 'accepted' ? 'Si tienes Mi contador conectado, le llega en unos minutos.' : undefined,
      });
      setFacturaNotaContador(null);
    } catch (e: any) {
      toast.error('No se pudo guardar la nota', { description: e?.message });
    } finally {
      setGuardandoNotaContador(false);
    }
  }

  async function cargar() {
    setCargando(true);
    try {
      setFacturas(await listarFacturasDian({
        clienteId,
        // Días completos en hora LOCAL: 'YYYY-MM-DD' a secas se compararía
        // como medianoche UTC y correría el corte cinco horas en Colombia.
        desde: filtros.desde ? new Date(`${filtros.desde}T00:00:00`).toISOString() : undefined,
        hasta: filtros.hasta ? new Date(`${filtros.hasta}T23:59:59.999`).toISOString() : undefined,
        limite: 300,
      }));
      const notas = await listarNotasDelCliente(clienteId).catch(() => [] as NotaConFactura[]);
      const porFactura: Record<string, NotaConFactura[]> = {};
      for (const n of notas) if (n.estado === 'accepted') (porFactura[n.facturaId] ||= []).push(n);
      setNotasPorFactura(porFactura);
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clienteId, recarga, filtros.desde, filtros.hasta]);

  const visibles = useMemo(() => {
    const texto = filtros.texto.trim().toLowerCase();
    return facturas.filter((f) => {
      if (filtros.estado && !GRUPO_ESTADO[filtros.estado].includes(f.estado)) return false;
      if (!texto) return true;
      return (
        f.numeroFactura.toLowerCase().includes(texto) ||
        f.adquirente.nombreORazonSocial.toLowerCase().includes(texto) ||
        f.adquirente.numeroDocumento.includes(texto)
      );
    });
  }, [facturas, filtros.texto, filtros.estado]);

  const totalVisible = visibles.reduce((a, f) => a + f.total, 0);

  async function copiarCufe(cufe: string) {
    try { await navigator.clipboard.writeText(cufe); toast.success('CUFE copiado'); } catch { toast.error('No se pudo copiar el CUFE'); }
  }

  function abrirEnvio(f: FacturaElectronicaDian) {
    setFacturaEnvio(f);
    setDestino(f.correoDestino || f.adquirente.email || '');
  }

  /** ZIP con el AttachedDocument firmado y el PDF: lo que se le debe entregar al comprador. */
  async function descargarPaquete() {
    if (!facturaEnvio) return;
    setArmandoPaquete(true);
    try {
      const { archivo, nombre } = await prepararPaqueteEntrega(facturaEnvio);
      const url = URL.createObjectURL(archivo);
      const a = document.createElement('a');
      a.href = url;
      a.download = nombre;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Paquete listo. Adjúntalo al correo del cliente.');
    } catch (e: any) {
      toast.error(e?.message || 'No se pudo armar el paquete para el cliente');
    } finally {
      setArmandoPaquete(false);
    }
  }

  /** Correo conectado: la factura sale desde el correo del negocio con el ZIP y el PDF adjuntos. */
  async function enviarDirecto() {
    if (!facturaEnvio || !destino.trim()) return;
    setEnviandoCorreo(true);
    try {
      const r = await enviarFacturaPorCorreoNegocio(facturaEnvio, destino.trim());
      toast.success(`Factura ${facturaEnvio.numeroFactura} enviada a ${destino.trim()}`, { description: `Hoy van ${r.enviadosHoy} correos.` });
      setFacturas((lista) => lista.map((f) => (f.id === facturaEnvio.id
        ? { ...f, correoEnviadoAt: new Date().toISOString(), correoDestino: destino.trim() } : f)));
      setFacturaEnvio(null);
    } catch (e: any) {
      toast.error('No se envió el correo', { description: e?.message, duration: 12000 });
    } finally {
      setEnviandoCorreo(false);
    }
  }

  async function enviar(canal: 'whatsapp' | 'email') {
    if (!facturaEnvio || !destino.trim()) return;
    try {
      if (canal === 'whatsapp') {
        await delivery.sendWhatsApp(facturaEnvio, destino.trim());
      } else {
        await delivery.sendEmail(facturaEnvio, destino.trim());
        // El envío es manual (abre el correo del equipo): se deja constancia
        // de que se despachó, no hay acuse de entrega que consultar.
        await marcarCorreoEnviado(facturaEnvio.id!, destino.trim());
        setFacturas((lista) => lista.map((f) => (f.id === facturaEnvio.id
          ? { ...f, correoEnviadoAt: new Date().toISOString(), correoDestino: destino.trim() } : f)));
      }
      setFacturaEnvio(null);
    } catch (e: any) {
      toast.error(e?.message || 'No se pudo enviar');
    }
  }

  async function abrirNota(f: FacturaElectronicaDian) {
    setFacturaNota(f);
    setFormNota({ tipo: 'credito', resolucionId: '', conceptoCodigo: '', motivo: '', total: String(f.total) });
    setDevolverCantidades({});
    try { setLineasFacturaNota(itemsDeFactura(f)); } catch { setLineasFacturaNota([]); }
    // Las notas no necesitan resolución DIAN: si el perfil no tiene numeración
    // de notas (NC y ND), se crea aquí para que siempre haya con qué emitir.
    await Promise.all([
      asegurarNumeracionNota(f.clienteId, f.perfilFiscalId, 'nota_credito'),
      asegurarNumeracionNota(f.clienteId, f.perfilFiscalId, 'nota_debito'),
    ]).catch((e) => console.warn('[DIAN] No se pudo preparar la numeración de notas:', e));
    const [resoluciones, notas] = await Promise.all([
      listarResolucionesPerfil(f.perfilFiscalId),
      listarNotasDeFactura(f.id!),
    ]);
    setResolucionesPerfil(resoluciones);
    // Se deja elegida la numeración de nota crédito (la más común).
    const nc = resoluciones.find((r) => r.estado === 'activa' && r.tipoDocumento === 'nota_credito');
    if (nc?.id) setFormNota((x) => ({ ...x, resolucionId: x.resolucionId || nc.id! }));
    setNotasFactura(notas);
  }

  async function confirmarNota() {
    if (!facturaNota?.id) return;
    if (!formNota.resolucionId) { toast.error('Selecciona la numeración de la nota'); return; }
    if (!formNota.conceptoCodigo) { toast.error('Selecciona el concepto'); return; }
    if (!formNota.motivo.trim()) { toast.error('Escribe el motivo'); return; }
    const esAnulacion = formNota.tipo === 'credito' && formNota.conceptoCodigo === '2';
    const lineasDevueltas = esDevolucion ? lineasElegidas : [];
    const total = esAnulacion ? facturaNota.total
      : lineasDevueltas.length > 0 ? calcularDocumentoFiscal(lineasDevueltas).total
      : parseFloat(formNota.total);
    if (!Number.isFinite(total) || total <= 0) { toast.error('Total inválido'); return; }

    setEmitiendoNota(true);
    try {
      const nota = await emitirNotaAjuste({
        clienteId: facturaNota.clienteId,
        perfilFiscalId: facturaNota.perfilFiscalId,
        facturaId: facturaNota.id,
        resolucionId: formNota.resolucionId,
        tipo: formNota.tipo,
        conceptoCodigo: formNota.conceptoCodigo,
        motivo: formNota.motivo.trim(),
        ...(lineasDevueltas.length > 0 ? { items: lineasDevueltas } : {}),
        total,
      });
      toast.success(`Nota ${nota.numeroNota} registrada`);
      setNotasFactura(await listarNotasDeFactura(facturaNota.id));

      // Devolución o anulación: la venta se devuelve y la mercancía vuelve al
      // inventario (en este equipo o en la nube, según dónde viva la venta).
      const notaValida = !['rejected', 'error', 'cancelled'].includes(nota.estado);
      if (notaValida && formNota.tipo === 'credito' && CONCEPTOS_QUE_DEVUELVEN.includes(formNota.conceptoCodigo)) {
        const porTodo = esAnulacion || Math.abs(total - facturaNota.total) <= 1;
        if (!porTodo && lineasDevueltas.length === 0) {
          toast.info('La nota fue solo por valor: el inventario no cambia. Para devolver mercancía elige los productos en la nota.');
        } else {
          const r = await devolverVentaPorNotaCredito({
            factura: facturaNota,
            conceptoCodigo: formNota.conceptoCodigo,
            numeroNota: nota.numeroNota,
            motivo: formNota.motivo.trim(),
            lineasNota: porTodo && lineasDevueltas.length === 0 ? null : lineasDevueltas,
            usuario: { id: operador?.id ?? null, nombre: operador?.nombre || 'Facturación' },
          });
          const aviso = avisoDevolucionPorNota(r);
          if (aviso) toast[aviso.tipo](aviso.texto, { duration: 10000 });
        }
      }
    } catch (e: any) {
      // Si falta configuración del perfil (PIN/identificador de software),
      // la nota SÍ queda registrada con su número reservado, en 'error'.
      if (String(e?.message || '').includes('PIN del software')) {
        toast.warning('Nota registrada con número reservado, pero pendiente: completa el PIN del software y el identificador de software en el perfil fiscal.');
        setNotasFactura(await listarNotasDeFactura(facturaNota.id));
      } else {
        toast.error(e?.message || 'No se pudo emitir la nota');
      }
    } finally {
      setEmitiendoNota(false);
    }
  }

  const esDevolucion = formNota.tipo === 'credito' && formNota.conceptoCodigo === '1';
  const lineasElegidas = lineasFacturaNota
    .map((l, i) => ({ l, c: Math.min(l.cantidad, Math.max(0, devolverCantidades[i] || 0)) }))
    .filter(({ c }) => c > 0)
    .map(({ l, c }) => lineaParcial(l, c));
  const totalElegido = lineasElegidas.length > 0 ? calcularDocumentoFiscal(lineasElegidas).total : 0;

  // Ya acreditada por todo su valor: otra nota crédito sería un crédito doble.
  const facturaYaAnulada = !!facturaNota && notasFactura
    .filter((n) => n.tipo === 'credito' && n.estado === 'accepted')
    .reduce((s, n) => s + Number(n.total || 0), 0) >= facturaNota.total - 1;

  const resolucionesNota = resolucionesPerfil.filter(
    (r) => r.estado === 'activa' && r.tipoDocumento === (formNota.tipo === 'credito' ? 'nota_credito' : 'nota_debito'),
  );

  return (
    <div className="space-y-4">
      <div className="bg-slate-900/70 backdrop-blur border border-slate-800 rounded-2xl p-4 flex flex-wrap items-end gap-3">
        <label className="space-y-1">
          <span className="block text-slate-400 text-xs">Desde</span>
          <input type="date" value={filtros.desde} max={filtros.hasta || undefined} onChange={(e) => setFiltros((f) => ({ ...f, desde: e.target.value }))} className={campo} />
        </label>
        <label className="space-y-1">
          <span className="block text-slate-400 text-xs">Hasta</span>
          <input type="date" value={filtros.hasta} min={filtros.desde || undefined} onChange={(e) => setFiltros((f) => ({ ...f, hasta: e.target.value }))} className={campo} />
        </label>
        <label className="space-y-1 flex-1 min-w-[180px]">
          <span className="block text-slate-400 text-xs">Comprobante, cliente o NIT</span>
          <span className="relative block">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-3" />
            <input value={filtros.texto} onChange={(e) => setFiltros((f) => ({ ...f, texto: e.target.value }))} placeholder="Buscar..." className={`${campo} w-full pl-9`} />
          </span>
        </label>
        <label className="space-y-1">
          <span className="block text-slate-400 text-xs">Estado DIAN</span>
          <select value={filtros.estado} onChange={(e) => setFiltros((f) => ({ ...f, estado: e.target.value as FiltroEstado }))} className={campo}>
            <option value="">Todos</option>
            <option value="aprobado">Aprobado</option>
            <option value="pendiente">Pendiente</option>
            <option value="rechazado">Rechazado</option>
          </select>
        </label>
        <button onClick={cargar} className="h-10 px-3 rounded-lg bg-slate-800 text-slate-300 text-sm font-semibold flex items-center gap-2" title="Actualizar">
          <RefreshCw className={`w-4 h-4 ${cargando ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <div className="bg-slate-900/70 backdrop-blur border border-slate-800 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-950/60 text-slate-400 text-xs uppercase tracking-wide">
              <tr>
                <th className="text-left px-3 py-3 font-bold">Fecha</th>
                <th className="text-left px-3 py-3 font-bold">Comprobante</th>
                <th className="text-left px-3 py-3 font-bold">Cliente</th>
                <th className="text-right px-3 py-3 font-bold">Total</th>
                <th className="text-left px-3 py-3 font-bold">Estado DIAN</th>
                <th className="text-left px-3 py-3 font-bold">Estado correo</th>
                <th className="text-right px-3 py-3 font-bold">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {cargando ? (
                <tr><td colSpan={7} className="text-center py-12 text-slate-500">Cargando...</td></tr>
              ) : visibles.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-12 text-slate-500">
                    {facturas.length === 0
                      ? 'Todavía no hay facturas electrónicas. Se crean al cobrar una venta con facturación electrónica activa.'
                      : 'Ninguna factura coincide con los filtros.'}
                  </td>
                </tr>
              ) : visibles.map((f) => {
                const info = ESTADO_DIAN_UI[f.estado];
                const notas = f.id ? notasPorFactura[f.id] || [] : [];
                const creditos = notas.filter((n) => n.tipo === 'credito');
                const anulada = creditos.some((n) => n.conceptoCodigo === '2') || creditos.reduce((s, n) => s + n.total, 0) >= f.total - 1;
                return (
                  <tr key={f.id} className="text-slate-300 border-t border-slate-800">
                    <td className="px-3 py-3 whitespace-nowrap text-slate-400">
                      {new Date(f.fechaEmision).toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' })}
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-mono font-semibold text-white">{f.numeroFactura}</p>
                      {f.cufe && (
                        <button onClick={() => copiarCufe(f.cufe!)} className="flex items-center gap-1 text-[10px] text-slate-500 font-mono" title="Copiar CUFE">
                          {f.cufe.slice(0, 10)}… <Copy className="w-2.5 h-2.5" />
                        </button>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <p className="text-white truncate max-w-[180px]">{f.adquirente.nombreORazonSocial}</p>
                      <p className="text-xs text-slate-500 font-mono">{f.adquirente.numeroDocumento}</p>
                      {f.notaContador && (
                        <button onClick={() => abrirNotaContador(f)} title={f.notaContador}
                          className="mt-1 flex items-center gap-1 max-w-[200px] px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-500 text-[11px] font-semibold">
                          <StickyNote className="w-3 h-3 shrink-0" /> <span className="truncate">{f.notaContador}</span>
                        </button>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-white whitespace-nowrap">{money(f.total)}</td>
                    <td className="px-3 py-3">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold whitespace-nowrap ${info.className}`}
                        title={f.motivoRechazo || undefined}
                      >
                        <info.Icon className="w-3 h-3" /> {info.label}
                      </span>
                      {/* Aparte del estado DIAN: si la factura tiene notas, se ve aquí. */}
                      {notas.length > 0 && (
                        <button
                          onClick={() => onVerNotas?.(f.numeroFactura)}
                          className={`flex items-center gap-1.5 mt-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap ${
                            creditos.length > 0 && anulada ? 'bg-red-500/15 text-red-400' : 'bg-sky-500/15 text-sky-400'
                          }`}
                          title="Ver el detalle de las notas"
                        >
                          <FileMinus2 className="w-3 h-3" />
                          {creditos.length > 0 && anulada ? 'Anulada con nota crédito' : creditos.length > 0 ? 'Devolución con nota crédito' : 'Con nota débito'}
                          {' '}{notas.map((n) => n.numeroNota).join(', ')}
                        </button>
                      )}
                      {facturaReemplazada(f) && (
                        <p className="mt-1 text-[11px] font-semibold text-emerald-400 whitespace-nowrap">Venta {referenciaVenta(f)} facturada de nuevo</p>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      {f.correoEnviadoAt ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-400" title={f.correoDestino}>
                          <CheckCircle2 className="w-3 h-3" /> Enviado
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-slate-500/15 text-slate-400">
                          <Clock className="w-3 h-3" /> Pendiente
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <button onClick={() => setFacturaVista(f)} className="h-8 px-3 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap">
                          <Eye className="w-3.5 h-3.5" /> Ver documento
                        </button>
                        <button
                          title="Descargar XML"
                          onClick={() => f.xml ? descargarTexto(f.xml, `${f.numeroFactura}.xml`, 'application/xml') : toast.error('Esta factura todavía no tiene XML generado')}
                          className="h-8 w-8 rounded-lg bg-slate-800 text-slate-300 flex items-center justify-center"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        <button title="Enviar al cliente" onClick={() => abrirEnvio(f)} className="h-8 w-8 rounded-lg bg-slate-800 text-slate-300 flex items-center justify-center">
                          <Send className="w-3.5 h-3.5" />
                        </button>
                        <button
                          title={f.notaContador ? 'Ver o cambiar la nota para el contador' : 'Escribir una nota para el contador'}
                          onClick={() => abrirNotaContador(f)}
                          className={`h-8 w-8 rounded-lg flex items-center justify-center ${f.notaContador ? 'bg-amber-500/20 text-amber-500' : 'bg-slate-800 text-slate-300'}`}
                        >
                          <StickyNote className="w-3.5 h-3.5" />
                        </button>
                        {creditos.length > 0 && anulada && !facturaReemplazada(f) && (
                          <button
                            title="Facturar de nuevo: la venta fue real y su factura quedó anulada"
                            onClick={() => setFacturaRehacer(f)}
                            className="h-8 px-2.5 rounded-lg bg-emerald-500/15 text-emerald-400 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <FileCheck2 className="w-3.5 h-3.5" /> Facturar de nuevo
                          </button>
                        )}
                        <button
                          title={f.estado === 'accepted' && f.tipoDocumento === 'documento_equivalente'
                            ? 'Emitir nota de ajuste del tiquete POS'
                            : f.estado === 'accepted' ? 'Emitir nota de ajuste (crédito / débito)' : 'Solo se pueden emitir notas sobre facturas aprobadas por la DIAN'}
                          onClick={() => abrirNota(f)}
                          disabled={f.estado !== 'accepted'}
                          className="h-8 w-8 rounded-lg bg-slate-800 text-slate-300 flex items-center justify-center disabled:opacity-30 disabled:cursor-not-allowed"
                        >
                          <FileMinus2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!cargando && visibles.length > 0 && (
          <div className="px-3 py-3 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
            <span>{visibles.length} {visibles.length === 1 ? 'factura' : 'facturas'}</span>
            <span>Total: <span className="font-mono font-bold text-white">{money(totalVisible)}</span></span>
          </div>
        )}
      </div>

      {facturaNotaContador && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onClick={() => setFacturaNotaContador(null)}>
          <div className="w-full max-w-md bg-slate-950 border border-slate-800 rounded-2xl p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-white font-bold flex items-center gap-2"><StickyNote className="w-4 h-4 text-amber-500" /> Nota para el contador</h3>
              <button onClick={() => setFacturaNotaContador(null)} className="text-slate-400" aria-label="Cerrar"><X className="w-4 h-4" /></button>
            </div>
            <p className="text-xs text-slate-400">
              Factura <span className="font-mono text-slate-200">{facturaNotaContador.numeroFactura}</span> · {facturaNotaContador.adquirente.nombreORazonSocial} · {money(facturaNotaContador.total)}
            </p>
            <textarea
              value={textoNotaContador}
              onChange={(e) => setTextoNotaContador(e.target.value.slice(0, 1000))}
              rows={5}
              autoFocus
              placeholder="Ej: Esta venta se pagó con dos transferencias. El cliente pidió la factura a nombre de la empresa."
              className="w-full rounded-lg bg-slate-900 border border-slate-800 text-white text-sm p-3 resize-none outline-none focus:border-amber-500"
            />
            <p className="text-[11px] text-slate-500">
              Solo la ve tu contador (en Codec Document, si tienes Mi contador conectado). El cliente no la ve y no va a la DIAN. Puedes cambiarla cuando quieras.
            </p>
            <div className="flex gap-2">
              {facturaNotaContador.notaContador && (
                <button onClick={() => guardarNotaParaContador('')} disabled={guardandoNotaContador}
                  className="h-11 px-3 rounded-lg border border-red-500/40 text-red-400 text-sm font-semibold disabled:opacity-50">Borrar</button>
              )}
              <button onClick={() => setFacturaNotaContador(null)} className="flex-1 h-11 rounded-lg border border-slate-800 text-slate-300 text-sm font-semibold">Cancelar</button>
              <button onClick={() => guardarNotaParaContador(textoNotaContador)} disabled={guardandoNotaContador || !textoNotaContador.trim()}
                className="flex-1 h-11 rounded-lg bg-amber-500 text-slate-950 text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50">
                {guardandoNotaContador && <Loader2 className="w-4 h-4 animate-spin" />} Guardar nota
              </button>
            </div>
          </div>
        </div>
      )}

      {/* La misma factura carta que se imprime y se le entrega al cliente. */}
      <ModalVistaFactura
        abierta={!!facturaVista}
        onCerrar={() => setFacturaVista(null)}
        titulo={facturaVista?.numeroFactura || ''}
        obtenerDatos={() => datosPdfFacturaDianCompletos(facturaVista!)}
      />

      {facturaEnvio && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onClick={() => setFacturaEnvio(null)}>
          <div className="w-full max-w-sm bg-slate-950 border border-slate-800 rounded-2xl p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <p className="font-bold text-white">Enviar {facturaEnvio.numeroFactura}</p>
              <button onClick={() => setFacturaEnvio(null)} className="text-slate-400" aria-label="Cerrar"><X className="w-4 h-4" /></button>
            </div>
            {correoConectado && facturaEnvio.tipoDocumento === 'factura' && facturaEnvio.estado === 'accepted' ? (
              <p className="text-xs text-slate-400">
                Le llega al cliente desde el correo del negocio, con la factura para la DIAN (ZIP) y el PDF adjuntos. Puedes poner varios correos separados por coma.
              </p>
            ) : (
            <p className="text-xs text-slate-400">
              Se abre tu correo o WhatsApp con el resumen y el {facturaEnvio.tipoDocumento === 'documento_equivalente' ? 'CUDE' : 'CUFE'} listos.
              {facturaEnvio.tipoDocumento === 'factura'
                ? 'Primero descarga el paquete (XML con la validación de la DIAN y PDF) y adjúntalo. Al enviar por correo, la factura queda marcada como enviada.'
                : 'Adjunta el PDF de «Ver documento». Al enviar por correo, queda marcado como enviado.'}
              {' '}Para enviarla con un clic, conecta el correo del negocio en la tarjeta Correo para enviar facturas.
            </p>
            )}
            {facturaEnvio.tipoDocumento === 'factura' && (
              <button onClick={descargarPaquete} disabled={armandoPaquete || facturaEnvio.estado !== 'accepted'}
                title={facturaEnvio.estado === 'accepted' ? undefined : 'Solo para facturas aprobadas por la DIAN'}
                className="w-full h-10 rounded-lg bg-orange-600/20 text-orange-400 text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-40">
                {armandoPaquete ? <Loader2 className="w-4 h-4 animate-spin" /> : <Package className="w-4 h-4" />}
                Descargar paquete para el cliente (ZIP)
              </button>
            )}
            <input value={destino} onChange={(e) => setDestino(e.target.value)} placeholder="Correo o número de WhatsApp" className={`${campo} w-full`} />
            {correoConectado && facturaEnvio.tipoDocumento === 'factura' && facturaEnvio.estado === 'accepted' && (
              <button onClick={enviarDirecto} disabled={enviandoCorreo || !destino.includes('@')} className="w-full h-11 rounded-lg bg-amber-500 text-slate-950 text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50">
                {enviandoCorreo ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
                {enviandoCorreo ? 'Enviando...' : 'Enviar por correo ahora'}
              </button>
            )}
            <div className="flex gap-2">
              <button onClick={() => enviar('email')} disabled={!destino.includes('@')} className="flex-1 h-10 rounded-lg bg-sky-600/20 text-sky-400 text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-40">
                <Mail className="w-4 h-4" /> Correo
              </button>
              <button onClick={() => enviar('whatsapp')} disabled={!/\d{7,}/.test(destino.replace(/\D/g, '')) || destino.includes('@')} className="flex-1 h-10 rounded-lg bg-emerald-600/20 text-emerald-400 text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-40">
                <Send className="w-4 h-4" /> WhatsApp
              </button>
            </div>
          </div>
        </div>
      )}

      {facturaRehacer && (
        <ModalFacturarDeNuevo
          factura={facturaRehacer}
          notasQueLaAnulan={(notasPorFactura[facturaRehacer.id!] || []).filter((n) => n.tipo === 'credito').map((n) => n.numeroNota)}
          onCerrar={() => setFacturaRehacer(null)}
          onEmitida={() => { setFacturaRehacer(null); cargar(); }}
        />
      )}

      {facturaNota && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onClick={() => setFacturaNota(null)}>
          <div className="w-full max-w-md max-h-[88vh] overflow-y-auto bg-slate-950 border border-slate-800 rounded-2xl p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between">
              <div>
                <p className="font-bold text-white">Nota de ajuste — {facturaNota.numeroFactura}</p>
                <p className="text-xs text-slate-400">Total original: {money(facturaNota.total)}</p>
              </div>
              <button onClick={() => setFacturaNota(null)} className="text-slate-400" aria-label="Cerrar"><X className="w-4 h-4" /></button>
            </div>

            {notasFactura.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs text-slate-500 uppercase tracking-wide font-bold">Notas ya emitidas</p>
                {notasFactura.map((n) => (
                  <div key={n.id} className="text-xs bg-slate-900 border border-slate-800 rounded-lg px-3 py-2">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-300">{n.numeroNota} · {n.tipo === 'credito' ? 'Crédito' : 'Débito'}</span>
                      <span className="text-slate-500">{money(n.total)} · {ESTADO_DIAN_UI[n.estado]?.label || n.estado}</span>
                    </div>
                    {/* Por qué la rechazó la DIAN, tal como lo dijo. */}
                    {n.estado === 'rejected' && motivosDian(n.respuestaDian).map((m) => (
                      <p key={m} className="text-red-400 mt-1">{m}</p>
                    ))}
                  </div>
                ))}
              </div>
            )}

            <div className="flex gap-2">
              {((facturaNota.tipoDocumento === 'documento_equivalente' ? ['credito'] : ['credito', 'debito']) as TipoNotaAjuste[]).map((t) => (
                <button
                  key={t}
                  onClick={() => setFormNota((s) => ({
                    ...s, tipo: t, conceptoCodigo: '',
                    resolucionId: resolucionesPerfil.find((r) => r.estado === 'activa' && r.tipoDocumento === (t === 'credito' ? 'nota_credito' : 'nota_debito'))?.id || '',
                  }))}
                  className={`flex-1 h-10 rounded-lg text-sm font-bold ${formNota.tipo === t ? 'bg-amber-500 text-slate-950' : 'bg-slate-900 border border-slate-800 text-slate-400'}`}
                >
                  {facturaNota.tipoDocumento === 'documento_equivalente' ? 'Nota de ajuste' : t === 'credito' ? 'Nota crédito' : 'Nota débito'}
                </button>
              ))}
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs text-slate-400">Numeración de la nota</span>
              <select value={formNota.resolucionId} onChange={(e) => setFormNota((s) => ({ ...s, resolucionId: e.target.value }))} className={`${campo} w-full`}>
                <option value="">Selecciona...</option>
                {resolucionesNota.map((r) => <option key={r.id} value={r.id}>{r.prefijo} · Res. {r.resolucionNumero}</option>)}
              </select>
              {resolucionesNota.length === 0 && (
                <span className="block text-xs text-amber-400">
                  Este perfil no tiene una numeración activa para notas. Regístrala en CODEC POS de escritorio: Configuración → Facturación electrónica → paso Numeración.
                </span>
              )}
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs text-slate-400">Concepto</span>
              <select value={formNota.conceptoCodigo} onChange={(e) => setFormNota((s) => ({ ...s, conceptoCodigo: e.target.value }))} className={`${campo} w-full`}>
                <option value="">Selecciona...</option>
                {(facturaNota.tipoDocumento === 'documento_equivalente' ? CONCEPTOS_NOTA_TIQUETE_POS : formNota.tipo === 'credito' ? CONCEPTOS_NOTA_CREDITO : CONCEPTOS_NOTA_DEBITO).map((c) => (
                  <option key={c.codigo} value={c.codigo}>{c.label}</option>
                ))}
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs text-slate-400">Motivo</span>
              <textarea value={formNota.motivo} onChange={(e) => setFormNota((s) => ({ ...s, motivo: e.target.value }))} rows={2}
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-white text-sm resize-none" />
            </label>

            {esDevolucion && lineasFacturaNota.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-400">¿Qué devuelve el cliente?</span>
                  <button
                    type="button"
                    onClick={() => setDevolverCantidades(Object.fromEntries(lineasFacturaNota.map((l, i) => [i, l.cantidad])))}
                    className="text-xs text-amber-400 font-semibold"
                  >
                    Devolver todo
                  </button>
                </div>
                <div className="space-y-1.5 max-h-56 overflow-y-auto">
                  {lineasFacturaNota.map((l, i) => (
                    <div key={i} className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-lg px-3 py-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-white truncate">{l.descripcion}</p>
                        <p className="text-xs text-slate-500">Vendidas: {l.cantidad} · {money(l.precioUnitario)} c/u</p>
                      </div>
                      <input
                        type="number" min={0} max={l.cantidad} step="any"
                        value={devolverCantidades[i] ?? ''}
                        placeholder="0"
                        onChange={(e) => setDevolverCantidades((c) => ({ ...c, [i]: Math.min(l.cantidad, Math.max(0, Number(e.target.value) || 0)) }))}
                        className="w-20 h-9 px-2 rounded-lg bg-slate-950 border border-slate-700 text-white text-sm text-right"
                      />
                    </div>
                  ))}
                </div>
                <span className="block text-xs text-slate-500">
                  Lo que elijas vuelve al inventario. Si no eliges nada, la nota es solo por valor y el inventario no cambia.
                </span>
              </div>
            )}

            {formNota.tipo === 'credito' && formNota.conceptoCodigo === '2' ? (
              <div className="rounded-lg bg-slate-900 border border-slate-800 px-3 py-2.5">
                <p className="text-xs text-slate-400">Valor de la nota</p>
                <p className="text-white font-bold">{money(facturaNota.total)}</p>
                <p className="text-xs text-slate-500 mt-1">Anula {facturaNota.tipoDocumento === 'documento_equivalente' ? 'el tiquete completo' : 'la factura completa'}: la venta queda devuelta y todo vuelve al inventario.</p>
              </div>
            ) : esDevolucion && lineasElegidas.length > 0 ? (
              <div className="rounded-lg bg-slate-900 border border-slate-800 px-3 py-2.5">
                <p className="text-xs text-slate-400">Valor de la nota (con impuestos)</p>
                <p className="text-white font-bold">{money(totalElegido)}</p>
              </div>
            ) : (
              <label className="block space-y-1.5">
                <span className="text-xs text-slate-400">Valor de la nota</span>
                <input type="number" value={formNota.total} onChange={(e) => setFormNota((s) => ({ ...s, total: e.target.value }))} className={`${campo} w-full`} />
                <span className="block text-xs text-slate-500">Por defecto ajusta la factura completa.</span>
              </label>
            )}

            {facturaYaAnulada && formNota.tipo === 'credito' && (
              <p className="text-xs text-amber-400">Esta factura ya está anulada con nota crédito aprobada por todo su valor. No se puede emitir otra.</p>
            )}

            <div className="flex gap-2 pt-1">
              <button onClick={() => setFacturaNota(null)} className="flex-1 h-11 rounded-lg border border-slate-800 text-slate-300 text-sm font-semibold">Cancelar</button>
              <button onClick={confirmarNota} disabled={emitiendoNota || (facturaYaAnulada && formNota.tipo === 'credito')} className="flex-1 h-11 rounded-lg bg-amber-500 text-slate-950 text-sm font-bold disabled:opacity-50">
                {emitiendoNota ? 'Emitiendo...' : 'Emitir nota'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
