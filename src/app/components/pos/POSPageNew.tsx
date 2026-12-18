import { useState, useEffect, useRef, useCallback, useMemo, lazy, Suspense } from 'react';
import { esPresentacion, stockDePresentacion } from '../../lib/presentaciones';
import { marcarCambioLocalMesa } from '../../lib/cambiosMesaLocal';
import { productoEnSede, inventarioUniversalGuardado } from '../../lib/inventarioSede';
import { getTiendaActivaId } from '../../lib/multitiendaService';
import { billetesSugeridos } from '../../lib/billetesSugeridos';
import { motion, AnimatePresence } from 'motion/react';
import { useNavigate } from 'react-router';
import {
  Search,
  Plus,
  Minus,
  Trash2,
  DollarSign,
  CreditCard,
  Banknote,
  ShoppingBag,
  Barcode,
  X,
  Scale,
  Printer,
  Wifi,
  WifiOff,
  Monitor,
  Wallet,
  Zap,
  Vault,
  Settings,
  Eye,
  EyeOff,
  ScanEye,
  RotateCcw,
  Maximize2,
  Bike,
  Landmark,
  Shirt,
  Palette,
  Ruler,
  Tag,
  Sparkles,
  QrCode,
  History,
  Loader2,
  AlertTriangle,
} from 'lucide-react';
import { ModoFacilTienda } from './ModoFacilTienda';
import { useCodigoSinEnter } from '../../hooks/useCodigoSinEnter';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Card, CardContent } from '../ui/card';
import { usePOS } from '../../contexts/POSContext';
import { useMultitienda } from '../../contexts/MultitiendaContext';
import { ModalQRTienda } from './ModalQRTienda';
import { toast } from 'sonner';
import { TicketReceipt } from './TicketReceipt';
import { BoutiqueCatalog, type BoutiqueProduct, colorDePrenda } from './BoutiqueCatalog';
import { 
  useBarcodeScanner, 
  useSerialScale, 
  useThermalPrinter,
  useCashDrawer,
  useCustomerDisplay 
} from '../../hooks/usePeripherals';
import { SyncStatusIndicator } from '../electron/SyncStatusIndicator';
// 🚀 FIX rendimiento: estos 3 modales se montaban SIEMPRE en el árbol de
// POSPageNew (la pantalla más visitada de todo el sistema), aunque casi
// nunca se abren en una venta normal en efectivo — su código se descargaba
// y evaluaba en cada apertura de la pantalla de ventas sin necesidad.
// Cada uno ya resetea su propio estado interno al cerrarse (ver
// handleClose en PagoMixtoModal, el efecto keyed en [isOpen] de
// ModalVentaCartera, y [visible] de NequiVerifyModal) — así que montarlos
// solo cuando su flag está en true es equivalente a su comportamiento
// actual, no lo cambia.
const PagoMixtoModal = lazy(() => import('./PagoMixtoModal').then(m => ({ default: m.PagoMixtoModal })));
const ModalVentaCartera = lazy(() => import('./ModalVentaCartera').then(m => ({ default: m.ModalVentaCartera })));
import type { DatosVentaCartera } from './ModalVentaCartera';
import { crearCuentaCartera } from '../../lib/carteraService';
import { electronStore, PagoMixtoDetalle, permiteVenderSinStock } from '../../lib/electronStore';
import { dbManager } from '../../lib/indexedDB';
import { anotarElegido, buscarPredictivo, conteoDeVentas, crearPuntaje, masVendidos, normalizar, type Conteo } from '../../lib/busquedaPredictiva';
import { getCached } from '../../lib/cachedLocalStorage';
import { logger } from '../../lib/logger';
import { useAuth } from '../../contexts/AuthContext';
import { useBusinessContext } from '../../contexts/BusinessContext';
import { antiFraudeService } from '../../lib/antiFraudeService';
import { NotificacionesAntiFraude } from '../notifications/NotificacionesAntiFraude';
import { MultiFacturasInline } from './MultiFacturasInline';
import ProductoNuevoAutoModal from './ProductoNuevoAutoModal';
import { onVentaCompletada } from '../../lib/integracionesService';
import { AvisoPagoPorRegistrar } from '../../../pwa/components/AvisoPagoPorRegistrar';
const NequiVerifyModal = lazy(() => import('../codecVerify/NequiVerifyModal').then(m => ({ default: m.NequiVerifyModal })));
import type { EntidadPago } from '../codecVerify/NequiVerifyModal';
import { cajaDiariaService } from '../../lib/cajaDiariaService';
import { openCashDrawer } from '../../lib/thermalPrinter';
import { ModuloPOS, esModuloActivoGlobal } from '../../lib/permissions';
import { useLanContext } from '../../contexts/LanContext';
import {
  acumularPuntos,
  redimirPuntos,
  buscarCliente as buscarClienteFidelizacion,
  buscarClientesPorTexto,
  obtenerConfiguracionFidelizacion,
  type Cliente,
} from '../../lib/fidelizacionService';
import { buscarPorCodigoBarras, crearPromocion } from '../../lib/promocionesService';
import { promoParaProducto, promoCantidadDisponible, textoPromo, KILOS_POR_LIBRA, CANTIDAD_CUALQUIER_PESO_KG, type PromoCantidadAplicada } from '../../lib/promoPrecioCantidad';
import { ModalPromoCantidad } from '../modals/ModalPromoCantidad';
import { suscribirCodigosEscaneados } from '../../lib/supabase/scanBroadcast';
import { getLinkedClienteId } from '../../lib/supabase/tenantLink';
import { emitirFacturaDianDirecto, precalentarEmisionDian } from '../../lib/dian/emitirFacturaDian';
import { modoFacturacionEfectivo } from '../../lib/dian/modoFacturacion';
import { ModalPesaje } from '../../../pwa/components/ModalPesaje';
import { formatoPeso } from '../../../pwa/lib/basculaWeb';
import { usePesoVisible } from '../../../pwa/hooks/useBasculaWeb';
import { PesoRapido } from '../../../pwa/components/PesoRapido';
import { tomarPesosPendientes } from '../../lib/pesoPendiente';

/** Peso en la barra de la caja: solo este pedacito se redibuja con cada lectura de la báscula. */
function PesoEnVivo() {
  return <>{usePesoVisible() || '0 g'}</>;
}
import { avisoProductosSinIva } from '../../lib/dian/configIva';
import { armarNumeroFactura } from '../../lib/numeracionCaja';
import { NUMERO_DOCUMENTO_CONSUMIDOR_FINAL, type FacturaElectronicaDian } from '../../lib/dian/types';
import { obtenerFacturaPorId, obtenerFacturaPorVenta } from '../../lib/supabase/facturaElectronicaDianService';
import { EVENTO_FACTURA_PENDIENTE_APROBADA } from '../../lib/dian/colaDian';
import { ModalVistaFactura } from '../factura/ModalVistaFactura';
import { isPapelAngosto } from '../../lib/printerConfig';
import { detectarPapelAutomatico } from '../../lib/papelImpresora';
import { TirillaFacturaElectronica } from '../factura/TirillaFacturaElectronica';
import { RetencionesCobro, retencionesDelCliente, retencionesIniciales, retencionesParaEmitir } from '../factura/RetencionesCobro';
import { ClienteFacturaCobro } from '../factura/ClienteFacturaCobro';
import { adquirenteDesdeCobro, clienteParaGuardar, type DatosClienteCobro } from '../../lib/dian/clienteCobro';
import { registrarClienteDesdeCobro } from '../../lib/supabase/clientesFacturacionService';
import { datosPdfFacturaDianCompletos } from '../../lib/dian/representacionGrafica';
import { avisoAgenteRetencion, buscarClienteFactura, recordarClienteFactura, type ClienteFacturaGuardado } from '../../lib/dian/clientesFactura';
import { lineaConIvaIncluido } from '../../lib/dian/ivaIncluido';

interface Producto {
  id: string;
  codigo: string;
  nombre: string;
  precio: number;
  stock: number;
  categoria: string;
  costo: number;
  talla?: string;
  color?: string;
  material?: string;
  marca?: string;
  genero?: string;
  pesable?: boolean; // Producto se vende por peso
  aplicaIVA?: boolean; // 🆕 Producto aplica IVA
  tipoInventario?: 'directo' | 'receta';
  recipeId?: string;
  modifiersConfig?: Array<{
    modifierOptionId: string;
    nombre: string;
    precioVenta?: number;
    costo?: number;
    ingredientId?: string;
    consumoInventario?: number;
    unidadInventario?: string;
  }>;
  esComboOnces?: boolean;
  keyword?: string;
  comboComponents?: Array<{
    tipo: 'producto' | 'ingrediente';
    refId: string;
    nombre: string;
    cantidad: number;
    unidad?: string;
  }>;
}

interface ItemCarrito {
  producto: Producto;
  cantidad: number;
  peso?: number; // Para productos pesables
  precioEditado?: number; // Precio manual (override) del catálogo+modificadores, solo si "permitirModificarPrecio" está activo
  modifiersSeleccionados?: Array<{
    modifierOptionId: string;
    nombre: string;
    precioVenta: number;
    costo?: number;
    ingredientId?: string;
    consumoInventario?: number;
    unidadInventario?: string;
  }>;
}

interface ClienteFacturaElectronica {
  nombre: string;
  nitCedula: string;
  email: string;
  direccion: string;
}

interface MesaPOS {
  id: string;
  nombre: string;
  activa: boolean;
}

interface EstadoMesaCocina {
  estado: 'pendiente' | 'preparando' | 'listo';
  updatedAt: string;
}

// 🆕 PROPS PARA MÚLTIPLES FACTURAS
interface POSPageNewProps {
  facturaId?: string;
  numeroFactura?: number;
  onUpdateInfo?: (facturaId: string, info: {
    totalItems?: number;
    total?: number;
    nombreCliente?: string;
    /** true apenas CODEC Verify detecta el pago de este carrito — aunque el cajero esté viendo otro. */
    pagoListo?: boolean;
    pagoInfo?: { monto: number; entidad: string };
  }) => void;
}

// Aclara/oscurece un color hex un porcentaje dado (positivo = más claro,
// negativo = más oscuro). Se usa para armar el degradado de los botones de
// método de pago a partir del color base configurable de cada método.
function shadeColor(hex: string, percent: number): string {
  const clean = hex.replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean, 16);
  if (isNaN(num)) return hex;
  const amt = Math.round(2.55 * percent);
  const r = Math.max(0, Math.min(255, (num >> 16) + amt));
  const g = Math.max(0, Math.min(255, ((num >> 8) & 0x00ff) + amt));
  const b = Math.max(0, Math.min(255, (num & 0x0000ff) + amt));
  return `#${(0x1000000 + r * 0x10000 + g * 0x100 + b).toString(16).slice(1)}`;
}

// Estilo con degradado + volumen para los botones de "Procesar Pago",
// derivado del color base de cada método (configurable por el usuario).
function estiloBotonPago(color: string) {
  return {
    backgroundImage: `linear-gradient(155deg, ${shadeColor(color, 22)} 0%, ${color} 55%, ${shadeColor(color, -18)} 100%)`,
    boxShadow: `0 6px 16px -4px ${color}80, inset 0 1px 0 rgba(255,255,255,0.35), inset 0 -2px 4px rgba(0,0,0,0.15)`,
  };
}

// 🚀 FIX rendimiento: obtenerConfigIVA()/getConfigFacturacion() parseaban
// 'codec_pos_config' desde localStorage en CADA llamada (varias veces por
// render). Usa la caché compartida (mismo patrón que antes, ahora
// generalizado en cachedLocalStorage.ts) — evita el JSON.parse repetido
// salvo que la config realmente haya cambiado (ej. el usuario la edita en
// Configuración).
function leerConfigEmpresaCacheada(): any {
  return getCached<any>('codec_pos_config', {});
}

// Precio de catálogo + modificadores de un ítem, ANTES de cualquier edición
// manual — es la referencia contra la que se calcula el descuento cuando
// "permitirModificarPrecio" está activo.
function precioCatalogoConMods(item: ItemCarrito): number {
  const extraMods = (item.modifiersSeleccionados || []).reduce((s, m) => s + (Number(m.precioVenta) || 0), 0);
  return (Number(item.producto.precio) || 0) + extraMods;
}

/** Promoción de precio por cantidad que le toca a la línea (ej. 5 lb de pernil por $20.000), si llega a la cantidad. */
function promoDeItem(item: ItemCarrito): PromoCantidadAplicada | null {
  if (item.precioEditado != null) return null; // el precio puesto a mano manda
  const cantidadVenta = item.producto.pesable ? (item.peso || 0) : item.cantidad;
  return promoParaProducto(item.producto.id, cantidadVenta, Number(item.producto.precio) || 0);
}

/** Lo que se cobra por unidad: precio a mano, o el de la promoción, o el del catálogo (con sus adiciones). */
function precioFinalItem(item: ItemCarrito): number {
  if (item.precioEditado != null) return item.precioEditado;
  const promo = promoDeItem(item);
  if (!promo) return precioCatalogoConMods(item);
  const extraMods = (item.modifiersSeleccionados || []).reduce((s, m) => s + (Number(m.precioVenta) || 0), 0);
  return promo.precioUnitario + extraMods;
}

/** Lo que el cliente se ahorra en la línea frente al precio normal (precio a mano o promoción). */
function calcularDescuentoItem(item: ItemCarrito): number {
  const cantidadVenta = item.producto.pesable ? (item.peso || 0) : item.cantidad;
  return Math.round(Math.max(0, precioCatalogoConMods(item) - precioFinalItem(item)) * cantidadVenta);
}

// 🛒 Carritos recientes — red de seguridad contra un carrito borrado sin
// querer (vaciar por error, cerrar la pantalla, cambiar de mesa antes de
// cobrar). No distingue POR QUÉ se vació: cada vez que el carrito pasa de
// tener productos a estar vacío, se guarda una foto de lo que tenía, así el
// cajero siempre puede recuperarla desde el ícono de historial del header.
const STORAGE_CARRITOS_RECIENTES = 'codecpos_carritos_recientes';
const MAX_CARRITOS_RECIENTES = 8;

interface CarritoReciente {
  id: string;
  fecha: string;
  total: number;
  cantidadItems: number;
  items: ItemCarrito[];
}

function totalDeCarrito(items: ItemCarrito[]): number {
  return items.reduce((s, it) => {
    const precioFinal = precioFinalItem(it);
    const cantidadVenta = it.producto.pesable ? (it.peso || 0) : it.cantidad;
    return s + precioFinal * cantidadVenta;
  }, 0);
}

function guardarCarritoReciente(items: ItemCarrito[]): void {
  if (items.length === 0) return;
  try {
    const entrada: CarritoReciente = {
      id: `cr-${Date.now()}`,
      fecha: new Date().toISOString(),
      total: totalDeCarrito(items),
      cantidadItems: items.reduce((s, it) => s + (it.producto.pesable ? 1 : it.cantidad), 0),
      items,
    };
    const raw = localStorage.getItem(STORAGE_CARRITOS_RECIENTES);
    const lista: CarritoReciente[] = raw ? JSON.parse(raw) : [];
    localStorage.setItem(STORAGE_CARRITOS_RECIENTES, JSON.stringify([entrada, ...lista].slice(0, MAX_CARRITOS_RECIENTES)));
  } catch { /* storage lleno o bloqueado -- no crítico */ }
}

function listarCarritosRecientes(): CarritoReciente[] {
  try {
    const raw = localStorage.getItem(STORAGE_CARRITOS_RECIENTES);
    const lista = raw ? JSON.parse(raw) : [];
    return Array.isArray(lista) ? lista : [];
  } catch {
    return [];
  }
}

// Ver el efecto de detección de papel dentro del componente.
let papelDetectadoEnSesion = false;

export default function POSPageNew({ facturaId, numeroFactura, onUpdateInfo }: POSPageNewProps = {}) {
  const navigate = useNavigate();
  const { darkMode, triggerRefresh, uiScale, setUiScale } = usePOS();
  const { propinaActiva, porcentajePropinaPredeterminado, tipoNegocio, permitirModificarPrecio } = useBusinessContext();
  const { emitLanEvent } = useLanContext();
  const [productos, setProductos] = useState<Producto[]>([]);
  const [combosOnces, setCombosOnces] = useState<Producto[]>([]);
  const [carrito, setCarrito] = useState<ItemCarrito[]>([]);
  const [showCarritosRecientes, setShowCarritosRecientes] = useState(false);
  const [carritosRecientes, setCarritosRecientes] = useState<CarritoReciente[]>([]);
  const carritoAnteriorRef = useRef<ItemCarrito[]>([]);

  // 🔍 DIAGNÓSTICO TEMPORAL — flicker "Productos en Carrito" (reporte Papotas
  // 2026-09-16): esta pantalla es justo la reportada como la que desaparece.
  // Instrumentación para ver si el componente se desmonta de verdad o solo
  // queda vacío por un cambio de estado. Quitar una vez identificada la causa.
  const renderCountRef = useRef(0);
  renderCountRef.current += 1;
  console.log('[RENDER] POSPageNew #' + renderCountRef.current, performance.now());
  useEffect(() => {
    console.log('[MOUNT] POSPageNew', performance.now());
    return () => console.log('[UNMOUNT] POSPageNew', performance.now());
  }, []);

  // 🛒 Apenas el carrito pasa de tener productos a quedar vacío (por la razón
  // que sea), se guarda una foto en el historial de recuperación.
  useEffect(() => {
    if (carrito.length === 0 && carritoAnteriorRef.current.length > 0) {
      guardarCarritoReciente(carritoAnteriorRef.current);
    }
    carritoAnteriorRef.current = carrito;
  }, [carrito]);
  const [propinaManual, setPropinaManual] = useState<number | null>(null);
  const [transferLoaded, setTransferLoaded] = useState(false);
  const transferLoadedRef = useRef(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [categoriaRopaActiva, setCategoriaRopaActiva] = useState('');
  const [tallaRopaActiva, setTallaRopaActiva] = useState('');
  const [colorRopaActivo, setColorRopaActivo] = useState('');
  const [boutiqueEditingProductoId, setBoutiqueEditingProductoId] = useState<string | null>(null);
  const [codigoBarras, setCodigoBarras] = useState('');
  const [efectivoRecibido, setEfectivoRecibido] = useState('');
  // El efectivo (billetes y teclado) se muestra solo al elegir «Efectivo» en el cobro.
  const [mostrarEfectivo, setMostrarEfectivo] = useState(false);
  // Modo táctil del efectivo (rueda de configuración del cobro): encendido, el efectivo aparece
  // al tocar «Efectivo» con billetes y teclado numérico; apagado, la casilla queda siempre
  // visible para escribir con el teclado del computador. Por defecto según la pantalla.
  const [modoTactilEfectivo, setModoTactilEfectivo] = useState<boolean>(() => {
    try {
      const v = localStorage.getItem('codecpos_efectivo_tactil');
      if (v !== null) return v === 'true';
    } catch { /* ignorar */ }
    return typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window);
  });
  const cambiarModoTactilEfectivo = (v: boolean) => {
    setModoTactilEfectivo(v);
    setMostrarEfectivo(false);
    try { localStorage.setItem('codecpos_efectivo_tactil', String(v)); } catch { /* ignorar */ }
  };
  // Terminal o tablet táctil: el cobro en efectivo usa billetes y teclado en pantalla.
  const esPantallaTactil = typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window);
  const [loading, setLoading] = useState(false);
  // 🛡️ Guard anti-doble-cobro: evita que un doble clic/doble-tap en el botón de pago
  // genere dos ventas con el mismo número de factura (una de ellas se pierde en silencio
  // porque el id ya existe en IndexedDB). Ver procesarVenta() y handlePagoMixto().
  const procesandoPagoRef = useRef(false);
  // 🚀 Debounce del filtro de sugerencias de búsqueda (ver handleBuscarProducto)
  // — evita escanear el catálogo completo (hasta 20,000 productos en
  // licencias pagas) en cada tecla presionada.
  const busquedaTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const indiceBusquedaRef = useRef<{ productos: unknown; textos: string[] }>({ productos: null, textos: [] });
  const [procesandoPago, setProcesandoPago] = useState(false);
  const [mostrarPago, setMostrarPago] = useState(false);
  const [ventaActual, setVentaActual] = useState<any>(null);
  const [mostrarTicket, setMostrarTicket] = useState(false);
  // 🚀 Renderizado diferido: el marco del modal (fondo + cabecera) aparece
  // instantáneo al cobrar, y el contenido pesado del recibo (TicketReceipt:
  // tabla de ítems, botones de imprimir/PDF/compartir) se monta un frame
  // después, ya con el modal pintado — evita que el clic de "Cobrar" quede
  // bloqueado esperando el render completo de la factura.
  const [ticketContenidoListo, setTicketContenidoListo] = useState(false);
  const [productoPesable, setProductoPesable] = useState<Producto | null>(null);
  const [showPagoModal, setShowPagoModal] = useState(false);
  // Cada vez que se abre el cobro, el efectivo arranca escondido.
  useEffect(() => { if (!showPagoModal) setMostrarEfectivo(false); }, [showPagoModal]);
  const [showSugerencias, setShowSugerencias] = useState(false);
  const [productosSugeridos, setProductosSugeridos] = useState<Producto[]>([]);
  // 🔮 Búsqueda predictiva: sugerencia marcada con las flechas y si la lista son
  // los más vendidos (buscador vacío) en vez de resultados de lo escrito.
  const [sugerenciaActiva, setSugerenciaActiva] = useState(-1);
  const [sugerenciasPopulares, setSugerenciasPopulares] = useState(false);
  const historialVentasRef = useRef<Conteo>({});
  const [pagoMixtoDetalles, setPagoMixtoDetalles] = useState<PagoMixtoDetalle[]>([]);
  const [pagoMixtoTotal, setPagoMixtoTotal] = useState(0);
  const [showPagoMixtoModal, setShowPagoMixtoModal] = useState(false);
  const [showVentaCarteraModal, setShowVentaCarteraModal] = useState(false);
  const [metodoPagoSimple, setMetodoPagoSimple] = useState<'tarjeta' | 'rappi' | null>(null);
  // Modal de verificación de pago (Nequi/Daviplata/Transferencia) — cuando
  // Codec Verify está activo, espera la confirmación real del pago antes de
  // habilitar "Confirmar Pago"; cuando está inactivo, se comporta como un
  // modal de confirmación normal (ver NequiVerifyModal.tsx).
  const [showVerificacionPagoModal, setShowVerificacionPagoModal] = useState(false);
  const [entidadVerificacion, setEntidadVerificacion] = useState<EntidadPago>('nequi');
  const [tiempoInicioSesion] = useState<number>(Date.now()); // Contador de tiempo de conexión
  const [showProductoNuevoModal, setShowProductoNuevoModal] = useState(false);
  const [codigoNoEncontrado, setCodigoNoEncontrado] = useState<string>('');
  const [logoEmpresa, setLogoEmpresa] = useState<string>('');
  const [nombreComercial, setNombreComercial] = useState<string>('');
  const [showProductoManualModal, setShowProductoManualModal] = useState(false);
  const [showModifiersModal, setShowModifiersModal] = useState(false);
  const [productoPendienteModifiers, setProductoPendienteModifiers] = useState<Producto | null>(null);
  const [modifiersSeleccionTemp, setModifiersSeleccionTemp] = useState<Array<{
    modifierOptionId: string;
    nombre: string;
    precioVenta: number;
    costo?: number;
    ingredientId?: string;
    consumoInventario?: number;
    unidadInventario?: string;
  }>>([]);
  const [guardandoProductoManual, setGuardandoProductoManual] = useState(false);
  const [clienteFE, setClienteFE] = useState<ClienteFacturaElectronica>({
    nombre: '',
    nitCedula: '',
    email: '',
    direccion: '',
  });
  // Cada venta se pregunta: hay clientes que no quieren factura electrónica.
  // Arranca en «No» y vuelve a «No» después de cobrar.
  const [emitirFE, setEmitirFE] = useState(false);
  // Factura a nombre de alguien SIN facturación electrónica (opcional): nombre,
  // cédula, celular, correo y una descripción que salen en la factura impresa y en el PDF.
  const [facturaANombre, setFacturaANombre] = useState(false);
  const [datosFacturaNombre, setDatosFacturaNombre] = useState({ nombre: '', documento: '', celular: '', correo: '', descripcion: '' });
  const [clienteFERecordado, setClienteFERecordado] = useState(false);
  const [avisoRetencionFE, setAvisoRetencionFE] = useState('');
  const [retencionesFE, setRetencionesFE] = useState(retencionesIniciales);
  // DIAN directo: cédula o NIT y teléfono del comprador (el resto va en clienteFE).
  const [tipoDocFE, setTipoDocFE] = useState('13');
  const [telefonoFE, setTelefonoFE] = useState('');
  const datosCobroFE: DatosClienteCobro = {
    tipo: tipoDocFE, documento: clienteFE.nitCedula, nombre: clienteFE.nombre, email: clienteFE.email, telefono: telefonoFE, direccion: clienteFE.direccion,
  };
  const cambiarDatosCobroFE = (d: DatosClienteCobro) => {
    setTipoDocFE(d.tipo);
    setTelefonoFE(d.telefono);
    setClienteFE((p) => ({ ...p, nitCedula: d.documento, nombre: d.nombre, email: d.email, direccion: d.direccion }));
  };
  // Factura DIAN aceptada de la última venta: se abre sola para imprimirla
  // con su número DBM, CUFE y QR (el ticket del cobro sale antes de que la
  // DIAN conteste, con el número interno de la caja).
  const [facturaDianVista, setFacturaDianVista] = useState<FacturaElectronicaDian | null>(null);
  // La factura carta (estilo Siigo) de esa misma factura, en el visor.
  const [cartaDianAbierta, setCartaDianAbierta] = useState(false);
  // Visor del cobro con «Sí» a factura electrónica: espera la respuesta de la
  // DIAN y muestra la tirilla electrónica en lugar de la normal. Si la DIAN
  // no la acepta (o el cajero no quiere esperar), queda la tirilla normal.
  // Con factura electrónica el visor del cobro muestra la factura DIAN, no la
  // tirilla normal: 'esperando' (o 'demorada') hasta que la DIAN conteste,
  // 'lista' con la tirilla electrónica, 'fallida' con el motivo; 'normal' solo
  // si el cajero pide la tirilla normal.
  const [feVisor, setFeVisor] = useState<{ venta: string; estado: 'esperando' | 'demorada' | 'lista' | 'fallida' | 'normal'; aviso?: string } | null>(null);
  // Copia para leerlo desde la respuesta de la DIAN, que llega fuera del render.
  const feVisorRef = useRef(feVisor);
  feVisorRef.current = feVisor;
  // Tirilla electrónica en su propia ventana: solo cuando el cajero la pide
  // (la DIAN contestó tarde o se aprobó después de una contingencia), para no
  // tapar la venta siguiente.
  const [tirillaSuelta, setTirillaSuelta] = useState(false);

  /** Abre la tirilla electrónica de una factura ya aprobada, a pedido del cajero. */
  const verTirillaElectronica = async (facturaId: string) => {
    const f = await obtenerFacturaPorId(facturaId).catch(() => null);
    if (!f) { toast.error('No se pudo abrir la factura electrónica'); return; }
    setCartaDianAbierta(false);
    setFacturaDianVista(f);
    setTirillaSuelta(true);
  };

  // Facturas que quedaron pendientes (sin internet o DIAN caída) y la cola ya
  // logró aprobar: se avisa sin interrumpir la venta en curso.
  useEffect(() => {
    const alAprobar = (e: Event) => {
      const { id, numero } = (e as CustomEvent<{ id: string; numero?: string }>).detail || ({} as any);
      if (!id) return;
      toast.success(`Factura electrónica ${numero || ''} aprobada por la DIAN`, {
        description: 'Estaba pendiente. Ya la puedes imprimir o enviar al cliente.',
        duration: 20000,
        action: { label: 'Ver tirilla', onClick: () => { void verTirillaElectronica(id); } },
      });
    };
    window.addEventListener(EVENTO_FACTURA_PENDIENTE_APROBADA, alAprobar);
    return () => window.removeEventListener(EVENTO_FACTURA_PENDIENTE_APROBADA, alAprobar);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Cliente de la base elegido o reconocido en el cobro (DIAN directo): dice si es agente de retención. */
  const alReconocerClienteFE = (encontrado: ClienteFacturaGuardado | null) => {
    setClienteFERecordado(!!encontrado);
    setAvisoRetencionFE(avisoAgenteRetencion(encontrado));
    setRetencionesFE((r) => retencionesDelCliente(r, encontrado));
  };

  /** Cliente que ya compró con factura: llena solo lo que el cajero no escribió. */
  const autocompletarClienteFE = async (documento: string) => {
    const encontrado = await buscarClienteFactura(getLinkedClienteId(), documento);
    setClienteFERecordado(!!encontrado);
    setAvisoRetencionFE(avisoAgenteRetencion(encontrado));
    setRetencionesFE((r) => retencionesDelCliente(r, encontrado));
    if (!encontrado) return;
    setClienteFE((p) => ({
      ...p,
      nombre: p.nombre.trim() || encontrado.nombre,
      email: p.email.trim() || encontrado.email || '',
      direccion: p.direccion.trim() || encontrado.direccion || '',
    }));
  };
  const [manualForm, setManualForm] = useState({
    nombre: '',
    precioVenta: '',
    precioCosto: '0',
    cantidadInicial: '1',
    categoria: 'Manuales',
  });
  const [mesasDisponibles, setMesasDisponibles] = useState<MesaPOS[]>([]);
  const [mesaActivaId, setMesaActivaId] = useState<string>(() => {
    try {
      const storedMesa = localStorage.getItem('codecpos_mesa_activa');
      return storedMesa || 'general';
    } catch {
      return 'general';
    }
  });
  const [referenciaMesaTransfer, setReferenciaMesaTransfer] = useState<string | null>(null);
  const [versionCuentasMesas, setVersionCuentasMesas] = useState(0);
  const [estadosMesasCocina, setEstadosMesasCocina] = useState<Record<string, EstadoMesaCocina>>({});

  const [toggleModuloPanaderiaOncesActivo, setToggleModuloPanaderiaOncesActivo] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem('codecpos_panaderia_onces_activo');
      return raw === null ? true : raw === 'true';
    } catch {
      return true;
    }
  });
  
  const { usuarioActual } = useAuth();
  const esSuperUsuario = usuarioActual?.rol === 'super_usuario';
  // Cambiar el precio que da la báscula: con «Modificar precio» activo, o el dueño (super usuario).
  const puedeCambiarPrecioPeso = permitirModificarPrecio || esSuperUsuario;
  // Precio rebajado en la báscula: se pregunta si queda como oferta o promoción.
  const [promoDesdePeso, setPromoDesdePeso] = useState<{ producto: Producto; pesoKg: number; precioKg: number } | null>(null);
  const [ofertaDesdePeso, setOfertaDesdePeso] = useState<{ productoId: string; cantidad: number; precioUnidad: number } | null>(null);
  // Total de una pesada que se está cambiando en el carrito.
  const [editandoTotalPeso, setEditandoTotalPeso] = useState<{ index: number; valor: string } | null>(null);
  const modulosUsuario = (usuarioActual?.modulosActivos || []) as ModuloPOS[];
  const usaControlModulosCliente = modulosUsuario.length > 0;
  const moduloPanaderiaOncesPermitido = esModuloActivoGlobal(ModuloPOS.PANADERIA_ONCES) && (esSuperUsuario
    ? true
    : !usaControlModulosCliente || modulosUsuario.includes(ModuloPOS.PANADERIA_ONCES));
  const moduloPanaderiaOncesActivo = moduloPanaderiaOncesPermitido && toggleModuloPanaderiaOncesActivo;
  const alertaAdminCajaMostradaRef = useRef(false);
  const skipCajaCheckRef = useRef(false);
  const continuarSinCajaRef = useRef<(() => void) | null>(null);
  const [showSinCajaModal, setShowSinCajaModal] = useState(false);
  const barcodeInputRef = useRef<HTMLInputElement>(null);
  const sugerenciasRef = useRef<HTMLDivElement>(null);

  // ── Fidelización ──────────────────────────────────────────────────────────────
  const [clienteFidelizacion, setClienteFidelizacion] = useState<Cliente | null>(null);
  const [puntosARedimirFidel, setPuntosARedimirFidel] = useState(0);
  const [pesosXPunto, setPesosXPunto] = useState(10);
  const [showFidelBusqueda, setShowFidelBusqueda] = useState(false);
  const [fidelBusquedaTexto, setFidelBusquedaTexto] = useState('');
  const [fidelResultados, setFidelResultados] = useState<Cliente[]>([]);

  const STORAGE_MESAS = 'codecpos_mesas_config';
  const STORAGE_CUENTAS_MESAS = 'codecpos_mesas_cuentas';
  const STORAGE_MESA_ACTIVA = 'codecpos_mesa_activa';
  const STORAGE_TRANSFER_CART = 'codecpos_carrito_transferido';
  const STORAGE_METODOS_PAGO = 'codecpos_metodos_pago_config';

  // ── Configuración dinámica de métodos de pago ─────────────────────────────
  interface MetodoPagoConfig { id: string; label: string; enabled: boolean; color: string; tipo: string; }
  const METODOS_PAGO_DEFAULT: MetodoPagoConfig[] = [
    { id: 'efectivo',      label: 'Efectivo',      enabled: true,  color: '#22c55e', tipo: 'efectivo' },
    { id: 'tarjeta',       label: 'Tarjeta',        enabled: true,  color: '#3b82f6', tipo: 'tarjeta' },
    { id: 'transferencia', label: 'Transferencia',  enabled: true,  color: '#a855f7', tipo: 'transferencia' },
    { id: 'nequi',         label: 'Nequi',          enabled: true,  color: '#d946ef', tipo: 'nequi' },
    { id: 'daviplata',     label: 'Daviplata',      enabled: true,  color: '#ef4444', tipo: 'daviplata' },
    { id: 'bancolombia',   label: 'Bancolombia',    enabled: true,  color: '#ca8a04', tipo: 'bancolombia' },
    { id: 'bre_b',         label: 'Bre-B',          enabled: true,  color: '#14b8a6', tipo: 'bre_b' },
    { id: 'pago_mixto',    label: 'Pago Mixto',     enabled: true,  color: '#f59e0b', tipo: 'pago_mixto' },
    { id: 'rappi',         label: 'Rappi',          enabled: true,  color: '#ff6b35', tipo: 'rappi' },
    { id: 'bonos',         label: 'Bonos',          enabled: false, color: '#10b981', tipo: 'bonos' },
    { id: 'fidelizacion',  label: 'Puntos/Fidelidad', enabled: true, color: '#8b5cf6', tipo: 'fidelizacion' },
    { id: 'cartera',       label: 'Cartera',        enabled: true,  color: '#f97316', tipo: 'cartera' },
  ];
  // Solo `enabled`, `label` y `color` son personalizables desde el panel de
  // configuración (ver más abajo, `showPagoConfig`) — `tipo`/`id` son cableado
  // interno y SIEMPRE deben venir del default, nunca de una config guardada
  // antigua. Si se hiciera spread completo, una instalación que ya tuviera
  // guardado el Rappi legacy (tipo:'transferencia') quedaría atascada para
  // siempre reutilizando ese tipo viejo aunque el código ya lo cambiara.
  const mezclarConGuardado = (saved: MetodoPagoConfig[]): MetodoPagoConfig[] =>
    METODOS_PAGO_DEFAULT.map(def => {
      const s = saved.find(x => x.id === def.id);
      return s ? { ...def, enabled: s.enabled, label: s.label, color: s.color } : def;
    });
  const [metodosPago, setMetodosPago] = useState<MetodoPagoConfig[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_METODOS_PAGO);
      if (!raw) return METODOS_PAGO_DEFAULT;
      return mezclarConGuardado(JSON.parse(raw));
    } catch { return METODOS_PAGO_DEFAULT; }
  });
  const [showPagoConfig, setShowPagoConfig] = useState(false);
  // 🛍️ Modo fácil de la tienda (papelería, piñatería): se recuerda en este equipo.
  const [modoFacilTienda, setModoFacilTienda] = useState<boolean>(() => {
    try { return localStorage.getItem('codecpos_modo_facil_tienda') === '1'; } catch { return false; }
  });
  const cambiarModoFacilTienda = (activo: boolean) => {
    setModoFacilTienda(activo);
    try { localStorage.setItem('codecpos_modo_facil_tienda', activo ? '1' : '0'); } catch { /* sin almacenamiento */ }
  };

  const guardarMetodosPago = (lista: MetodoPagoConfig[]) => {
    setMetodosPago(lista);
    try { localStorage.setItem(STORAGE_METODOS_PAGO, JSON.stringify(lista)); } catch { /* storage lleno */ }
    window.dispatchEvent(new CustomEvent('codecpos:metodos-pago-cambio', { detail: { config: lista } }));
  };

  // Papel de la impresora de tirillas: una vez por sesión y en segundo plano
  // (lee el driver de Windows, tarda 1 a 2 s), para que la primera factura ya
  // salga en la plantilla correcta. Solo cambia algo si el driver lo dice con
  // certeza y el usuario no lo eligió a mano (ver papelImpresora.ts).
  useEffect(() => {
    if (papelDetectadoEnSesion || !(window as any).electron?.print?.paperInfo) return;
    const t = setTimeout(() => {
      papelDetectadoEnSesion = true;
      detectarPapelAutomatico().then((r) => {
        if (r.cambiado) {
          toast.info(r.clase === 'angosto' ? 'Tirillas en papel de 58 mm' : 'Tirillas en papel de 80 mm', {
            description: `La impresora ${r.printer || ''} tiene rollo de ${r.anchoMm} mm. Puedes cambiarlo en Dispositivos.`,
          });
        }
      }).catch(() => {});
    }, 4000);
    return () => clearTimeout(t);
  }, []);

  // Diferir el montaje del recibo (ver comentario en ticketContenidoListo):
  // doble rAF asegura que el navegador ya pintó el marco del modal antes de
  // montar el <TicketReceipt> pesado.
  useEffect(() => {
    if (!mostrarTicket) {
      setTicketContenidoListo(false);
      return;
    }
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => setTicketContenidoListo(true));
    });
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [mostrarTicket]);

  // Recargar métodos de pago cuando el servidor LAN los sincroniza a esta terminal
  useEffect(() => {
    const handler = () => {
      try {
        const raw = localStorage.getItem(STORAGE_METODOS_PAGO);
        if (raw) setMetodosPago(mezclarConGuardado(JSON.parse(raw)));
      } catch {}
    };
    window.addEventListener('codecpos:metodos-pago-sincronizados', handler);
    return () => window.removeEventListener('codecpos:metodos-pago-sincronizados', handler);
  }, []);

  // ── Zoom / Ajuste de pantalla ──────────────────────────────────────────────
  const ZOOM_WELCOMED_KEY = 'codecpos_zoom_welcomed';
  const [showZoomPanel, setShowZoomPanel] = useState(false);
  const [showZoomWelcome, setShowZoomWelcome] = useState(false);
  // uiScale and setUiScale come from POSContext — the CSS transform is applied in POSLayoutSidebar
  const [zoomSlider, setZoomSlider] = useState<number>(uiScale);

  const calcularZoomOptimo = useCallback((): number => {
    const logical = window.screen.width / (window.devicePixelRatio || 1);
    if (logical < 1100) return 0.72;
    if (logical < 1280) return 0.80;
    if (logical < 1366) return 0.87;
    if (logical < 1440) return 0.92;
    if (logical < 1600) return 1.00;
    if (logical < 1920) return 1.05;
    if (logical < 2560) return 1.15;
    return 1.30;
  }, []);

  const aplicarZoom = useCallback((factor: number) => {
    const clamped = parseFloat(Math.max(0.5, Math.min(1.8, factor)).toFixed(2));
    setUiScale(clamped);
    setZoomSlider(clamped);
  }, [setUiScale]);

  const autoAjustarZoom = useCallback(() => {
    const optimo = calcularZoomOptimo();
    aplicarZoom(optimo);
    localStorage.setItem(ZOOM_WELCOMED_KEY, '1');
    toast.success(`Pantalla ajustada al ${Math.round(optimo * 100)}%`, {
      description: `${window.screen.width}×${window.screen.height} · DPR ${(window.devicePixelRatio || 1).toFixed(1)}×`,
    });
  }, [calcularZoomOptimo, aplicarZoom]);

  // Terminal cuadrada: la caja se diseñó para unos 1366 px de ancho, así que el
  // zoom es el ancho de la pantalla entre 1366 (1024 → 75 %). En pantalla
  // completa se gana la barra de tareas y el marco de la ventana.
  const zoomTerminalCuadrada = useCallback(
    () => parseFloat(Math.max(0.6, Math.min(1, (window.screen.width || 1366) / 1366)).toFixed(2)),
    [],
  );
  const ajustarTerminalCuadrada = useCallback(async () => {
    const z = zoomTerminalCuadrada();
    aplicarZoom(z);
    try { localStorage.setItem(ZOOM_WELCOMED_KEY, '1'); } catch { /* storage lleno */ }
    try { await (window as any).electron?.setFullscreen?.(true); } catch { /* fuera de Electron */ }
    toast.success(`Terminal cuadrada: ${Math.round(z * 100)}% en pantalla completa`, {
      description: `${window.screen.width}×${window.screen.height}`,
    });
  }, [zoomTerminalCuadrada, aplicarZoom]);

  // Mostrar bienvenida si es la primera vez (zoom ya aplicado por POSLayoutSidebar via contexto)
  useEffect(() => {
    const welcomed = localStorage.getItem(ZOOM_WELCOMED_KEY);
    if (!welcomed) {
      const t = setTimeout(() => setShowZoomWelcome(true), 1200);
      return () => clearTimeout(t);
    }
  }, []);

  const getFechaLocalISO = () => {
    const ahora = new Date();
    const tzOffsetMs = ahora.getTimezoneOffset() * 60000;
    return new Date(ahora.getTime() - tzOffsetMs).toISOString().split('T')[0];
  };

  const validarEstadoCaja = useCallback(() => {
    const fechaHoy = getFechaLocalISO();
    const sesionActiva = cajaDiariaService.getSesionActiva(usuarioActual?.id, fechaHoy);
    const esAdmin = usuarioActual?.rol === 'super_usuario' || usuarioActual?.rol === 'tecnico'; // el técnico no maneja caja: no se le pide apertura

    if (!sesionActiva && !alertaAdminCajaMostradaRef.current && usuarioActual?.rol !== 'tecnico') {
      if (esAdmin) {
        toast.info('Sin apertura de caja activa. Como administrador puedes operar con normalidad.');
      } else {
        toast.warning('No hay apertura de caja activa. Al procesar una venta se te pedirá confirmación.');
      }
      alertaAdminCajaMostradaRef.current = true;
    }

    if (sesionActiva) {
      alertaAdminCajaMostradaRef.current = false;
    }
  }, [usuarioActual?.id, usuarioActual?.rol]);

  const cargarMesas = useCallback(() => {
    if (!moduloPanaderiaOncesActivo) {
      setMesasDisponibles([{ id: 'general', nombre: 'General', activa: true }]);
      return;
    }

    try {
      const raw = localStorage.getItem(STORAGE_MESAS);
      const parsed = raw ? JSON.parse(raw) : null;
      const base: MesaPOS[] = Array.isArray(parsed) && parsed.length > 0
        ? parsed.filter((m: any) => m?.activa !== false).map((m: any) => ({ id: String(m.id), nombre: String(m.nombre), activa: true }))
        : [
            { id: 'mesa-1', nombre: 'Mesa 1', activa: true },
            { id: 'mesa-2', nombre: 'Mesa 2', activa: true },
            { id: 'mesa-3', nombre: 'Mesa 3', activa: true },
          ];
      setMesasDisponibles([{ id: 'general', nombre: 'General', activa: true }, ...base]);
    } catch {
      setMesasDisponibles([
        { id: 'general', nombre: 'General', activa: true },
        { id: 'mesa-1', nombre: 'Mesa 1', activa: true },
        { id: 'mesa-2', nombre: 'Mesa 2', activa: true },
        { id: 'mesa-3', nombre: 'Mesa 3', activa: true },
      ]);
    }
  }, [moduloPanaderiaOncesActivo]);

  useEffect(() => {
    if (!moduloPanaderiaOncesActivo && mesaActivaId !== 'general') {
      setMesaActivaId('general');
    }
  }, [moduloPanaderiaOncesActivo, mesaActivaId]);

  useEffect(() => {
    try {
      localStorage.removeItem(STORAGE_MESA_ACTIVA);
    } catch {
      // no-op
    }
  }, []);

  useEffect(() => {
    const actualizarToggleModulo = () => {
      try {
        const raw = localStorage.getItem('codecpos_panaderia_onces_activo');
        setToggleModuloPanaderiaOncesActivo(raw === null ? true : raw === 'true');
      } catch {
        setToggleModuloPanaderiaOncesActivo(true);
      }
    };

    actualizarToggleModulo();
    window.addEventListener('codecpos-panaderia-onces-toggle', actualizarToggleModulo);
    window.addEventListener('storage', actualizarToggleModulo);

    return () => {
      window.removeEventListener('codecpos-panaderia-onces-toggle', actualizarToggleModulo);
      window.removeEventListener('storage', actualizarToggleModulo);
    };
  }, []);

  const guardarCarritoMesa = useCallback((mesaId: string, cart: ItemCarrito[]) => {
    try {
      const raw = localStorage.getItem(STORAGE_CUENTAS_MESAS);
      const map = raw ? JSON.parse(raw) : {};
      // Un cambio hecho aquí (quitar o vaciar) gana sobre la copia de la nube:
      // la recuperación automática sube esta versión en vez de traer la vieja.
      // Se compara solo producto y cantidad: al abrir una cuenta que llegó del
      // celular se completan campos del producto y eso no es un cambio real.
      const huella = (items: any[]) => JSON.stringify((Array.isArray(items) ? items : [])
        .map((it) => `${it?.producto?.id}:${Number(it?.cantidad) || 0}`));
      if (mesaId !== 'general' && huella(map[mesaId]) !== huella(cart)) {
        marcarCambioLocalMesa(mesaId);
      }
      map[mesaId] = cart;
      localStorage.setItem(STORAGE_CUENTAS_MESAS, JSON.stringify(map));
      setVersionCuentasMesas((version) => version + 1);
    } catch {
      // no-op
    }
  }, []);

  const cargarCarritoMesa = useCallback((mesaId: string): ItemCarrito[] => {
    try {
      const raw = localStorage.getItem(STORAGE_CUENTAS_MESAS);
      const map = raw ? JSON.parse(raw) : {};
      const items = Array.isArray(map?.[mesaId]) ? map[mesaId] : [];
      // Las comandas que llegan de la PWA contienen el producto mínimo
      // necesario. El POS completa sus campos opcionales para que el carrito
      // conserve todos sus controles (cantidad, inventario y facturación).
      return items
        .filter((item: any) => item?.producto && Number(item.cantidad) > 0)
        .map((item: any) => ({
          ...item,
          cantidad: Number(item.cantidad) || 1,
          producto: {
            ...item.producto,
            codigo: String(item.producto.codigo || item.producto.nombre || item.producto.id),
            stock: Number(item.producto.stock) > 0 ? Number(item.producto.stock) : 999999,
            categoria: String(item.producto.categoria || 'Alimentos y Bebidas'),
            costo: Number(item.producto.costo) || 0,
          },
        }));
    } catch {
      return [];
    }
  }, []);

  const abrirCarritoMesa = useCallback((mesaId: string) => {
    const mesa = mesasDisponibles.find((item) => item.id === mesaId);
    const cuenta = cargarCarritoMesa(mesaId);
    if (!mesa || cuenta.length === 0) return;
    // Marca el origen para que el cierre de venta libere esta mesa tanto en
    // el equipo como en Supabase (igual que al abrirla desde Alimentos y Bebidas).
    localStorage.setItem('codecpos_panaderia_origen', mesaId);
    localStorage.setItem('codecpos_referencia_mesa', mesa.nombre);
    setReferenciaMesaTransfer(mesa.nombre);
    setMesaActivaId(mesaId);
    setCarrito(cuenta);
    toast.info(`${mesa.nombre} abierta en caja`, {
      description: estadosMesasCocina[mesaId]?.estado === 'listo'
        ? 'Pedido listo para facturar.'
        : 'Pedido cargado para continuar o facturar.',
    });
  }, [cargarCarritoMesa, estadosMesasCocina, mesasDisponibles]);

  // 🧾 Datos del comprador para la factura sin facturación electrónica (vacío si no se pidió).
  const datosCompradorFactura = () => {
    const usaFE = getConfigFacturacion().feActiva && emitirFE;
    const d = datosFacturaNombre;
    if (usaFE || !facturaANombre) return {};
    const limpio = (v: string) => v.trim() || undefined;
    return {
      ...(limpio(d.nombre) ? { cliente: d.nombre.trim() } : {}),
      clienteDocumento: limpio(d.documento),
      clienteTelefono: limpio(d.celular),
      clienteEmail: limpio(d.correo),
      observaciones: limpio(d.descripcion),
    };
  };

  // Lo mismo para el ticket que se muestra e imprime apenas se cobra.
  const ticketCompradorFactura = () => {
    const d = datosCompradorFactura() as { cliente?: string; clienteDocumento?: string; clienteTelefono?: string; clienteEmail?: string; observaciones?: string };
    if (!d.cliente && !d.clienteDocumento && !d.clienteTelefono && !d.clienteEmail && !d.observaciones) return {};
    return {
      clienteFactura: { nombre: d.cliente, documento: d.clienteDocumento, telefono: d.clienteTelefono, email: d.clienteEmail },
      descripcionFactura: d.observaciones,
    };
  };

  // 🙋 Mesera o mesero que atendió la mesa que se está cobrando (sale en la tirilla).
  const meseroDeMesaEnCobro = (): string | undefined => {
    try {
      const origen = localStorage.getItem('codecpos_panaderia_origen');
      if (!origen || origen === 'libre') return undefined;
      const mapa = JSON.parse(localStorage.getItem('codecpos_mesas_mesero') || '{}');
      return typeof mapa[origen] === 'string' && mapa[origen] ? mapa[origen] : undefined;
    } catch { return undefined; }
  };

  // Limpia la cuenta de Panadería que originó esta venta (mesa o cuenta libre)
  const limpiarCuentaPanaderia = () => {
    try {
      const origen = localStorage.getItem('codecpos_panaderia_origen');
      if (!origen) return;
      // 👥 Cuenta dividida: se cobró solo la parte de una persona. Se quita lo suyo
      // y la mesa sigue abierta (aquí y en la nube) con lo de las demás.
      let parcial: { mesaId: string; persona: number; items: Array<{ id: string; cantidad: number }> } | null = null;
      try { parcial = JSON.parse(localStorage.getItem('codecpos_cobro_parcial') || 'null'); } catch { parcial = null; }
      localStorage.removeItem('codecpos_cobro_parcial');
      if (parcial && parcial.mesaId === origen && origen !== 'libre') {
        const cuentas = JSON.parse(localStorage.getItem('codecpos_mesas_cuentas') || '{}');
        const porQuitar = new Map<string, number>();
        for (const it of parcial.items || []) porQuitar.set(String(it.id), (porQuitar.get(String(it.id)) || 0) + (Number(it.cantidad) || 0));
        const quedan = (Array.isArray(cuentas[origen]) ? cuentas[origen] : [])
          .map((it: any) => {
            const id = String(it?.producto?.id);
            const quitar = Math.min(porQuitar.get(id) || 0, Number(it.cantidad) || 0);
            if (quitar > 0) porQuitar.set(id, (porQuitar.get(id) || 0) - quitar);
            return { ...it, cantidad: (Number(it.cantidad) || 0) - quitar };
          })
          .filter((it: any) => it.cantidad > 0);
        // Quien ya pagó sale del reparto guardado (así no se queda con lo de otra persona).
        try {
          const claveDiv = `codecpos_division_${origen}`;
          const div = JSON.parse(localStorage.getItem(claveDiv) || 'null');
          if (div?.reparto) {
            delete div.reparto[parcial.persona];
            // Queda anotado quién ya pagó, para mostrarlo al volver al reparto.
            div.pagadas = Array.from(new Set([...(Array.isArray(div.pagadas) ? div.pagadas : []), parcial.persona]));
            localStorage.setItem(claveDiv, JSON.stringify(div));
          }
          if (quedan.length === 0) localStorage.removeItem(claveDiv);
        } catch { /* ignorar */ }
        if (quedan.length > 0) {
          cuentas[origen] = quedan;
          localStorage.setItem('codecpos_mesas_cuentas', JSON.stringify(cuentas));
          marcarCambioLocalMesa(origen);
          setVersionCuentasMesas((version) => version + 1);
          Promise.all([
            import('../../lib/supabase/tenantLink'),
            import('../../lib/supabase/panaderiaSyncService'),
          ]).then(async ([{ getLinkedClienteId }, { guardarCuentaMesa }]) => {
            const clienteId = getLinkedClienteId();
            if (!clienteId) return;
            let tiendaId: string | null = null;
            try {
              const mesasConfig = JSON.parse(localStorage.getItem('codecpos_mesas_config') || '[]');
              tiendaId = (Array.isArray(mesasConfig) ? mesasConfig : []).find((m: any) => m.id === origen)?.tiendaId || null;
            } catch {}
            let mesero: string | undefined;
            try { mesero = JSON.parse(localStorage.getItem('codecpos_mesas_mesero') || '{}')[origen] || undefined; } catch {}
            return guardarCuentaMesa(clienteId, origen, quedan.map((it: any) => ({
              producto: { id: it.producto.id, nombre: it.producto.nombre, precio: Number(it.producto.precio) || 0, codigo: it.producto.codigo },
              cantidad: Number(it.cantidad) || 0,
              ...(Array.isArray(it.detalles) && it.detalles.length ? { detalles: it.detalles } : {}),
            })), 'electron', typeof mesero === 'string' ? mesero : undefined, tiendaId);
          }).catch(() => {});
          localStorage.removeItem('codecpos_panaderia_origen');
          localStorage.removeItem('codecpos_referencia_mesa');
          return;
        }
        // Era la última persona: la mesa se libera como un cobro normal (sigue abajo).
      }
      if (origen === 'libre') {
        localStorage.removeItem('codecpos_panaderia_cuenta_libre');
      } else {
        try { localStorage.removeItem(`codecpos_division_${origen}`); } catch { /* ignorar */ }
        const cuentas = JSON.parse(localStorage.getItem('codecpos_mesas_cuentas') || '{}');
        delete cuentas[origen];
        localStorage.setItem('codecpos_mesas_cuentas', JSON.stringify(cuentas));
        marcarCambioLocalMesa(origen);
        try {
          const meseros = JSON.parse(localStorage.getItem('codecpos_mesas_mesero') || '{}');
          delete meseros[origen];
          localStorage.setItem('codecpos_mesas_mesero', JSON.stringify(meseros));
        } catch { /* ignorar */ }
        setVersionCuentasMesas((version) => version + 1);
        // También libera la mesa en la nube para que no vuelva a aparecer en
        // el celular del mesero ni en otra caja después de facturarla.
        Promise.all([
          import('../../lib/supabase/tenantLink'),
          import('../../lib/supabase/panaderiaSyncService'),
        ]).then(async ([{ getLinkedClienteId }, { guardarCuentaMesa }]) => {
          const clienteId = getLinkedClienteId();
          if (!clienteId) return;
          // 🏪 La cuenta debe quedar liberada con la MISMA sucursal de la mesa
          // (si no, el upsert la reescribe con tienda_id=null y la RLS de esa
          // mesa deja de coincidir con la sucursal del mesero que la atiende).
          let tiendaId: string | null = null;
          try {
            const mesasConfig = JSON.parse(localStorage.getItem('codecpos_mesas_config') || '[]');
            tiendaId = (Array.isArray(mesasConfig) ? mesasConfig : []).find((m: any) => m.id === origen)?.tiendaId || null;
          } catch {}
          // Mesa cobrada: sus pedidos quedan entregados y desaparecen de los
          // celulares de los meseros y de las pantallas de estación.
          const { cerrarComandasDeMesa } = await import('../../lib/supabase/panaderiaSyncService');
          await cerrarComandasDeMesa(clienteId, origen).catch(() => {});
          return guardarCuentaMesa(clienteId, origen, [], 'electron', undefined, tiendaId);
        }).catch(() => {});
      }
      localStorage.removeItem('codecpos_panaderia_origen');
      localStorage.removeItem('codecpos_referencia_mesa');
    } catch {
      // no-op
    }
  };

  // Periféricos REALES
  const bascula = useSerialScale();
  const impresora = useThermalPrinter();
  const displayCliente = useCustomerDisplay();
  const cajon = useCashDrawer(impresora);

  // 🏪 QR de conexión de sucursal — acceso rápido desde Punto de Venta, para
  // la sucursal ACTIVA en este equipo ahora mismo (la misma que se elige en
  // Multi-Tienda), sin tener que ir a esa pantalla solo para esto.
  const { tiendaActual } = useMultitienda();
  const tiendaActivaId = tiendaActual && tiendaActual.id !== 'tienda_principal' ? tiendaActual.id : null;
  const [showModalQRTienda, setShowModalQRTienda] = useState(false);

  // Scanner de códigos de barras REAL (USB HID)
  // Sin useCallback: el hook useBarcodeScanner usa un ref interno, por lo que
  // siempre llama a la versión más reciente de esta función (con el estado actual de productos)
  const handleBarcodeScan = (codigo: string) => {
    setCodigoBarras(codigo);
    buscarYAgregarProducto(codigo);
  };

  useBarcodeScanner(handleBarcodeScan);

  // Lector sin Enter que escribe dentro del buscador: si el código existe, se suma solo.
  useCodigoSinEnter(codigoBarras, (codigo) => {
    if (!productos.some((p) => String(p.codigo || '').trim() === codigo)) return false;
    setShowSugerencias(false);
    void buscarYAgregarProducto(codigo);
    return true;
  });

  // Cargar configuración de fidelización (pesosXPunto) al montar
  useEffect(() => {
    obtenerConfiguracionFidelizacion()
      .then(cfg => setPesosXPunto(cfg.pesosXPunto))
      .catch(() => {});
  }, []);

  useEffect(() => {
    validarEstadoCaja();

    const onFocus = () => validarEstadoCaja();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') validarEstadoCaja();
    };

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);

    loadProductos();
    cargarMesas();
    
    // 🖼️ Cargar logo y nombre comercial de la empresa
    try {
      const config = leerConfigEmpresaCacheada();
      setLogoEmpresa(config.logoUrl || '');
      setNombreComercial(config.nombreComercial || '');
    } catch (error) {
      console.error('Error cargando configuración de empresa:', error);
    }
    
    // ⚡ NOTA: se removió el polling de antiFraudeService.iniciarEscucha() —
    // hacía fetch cada 5s a http://localhost:3001/confirmaciones-pendientes,
    // un servidor que nunca existió en el proyecto (nadie lo implementó),
    // así que era ruido de red constante en la pantalla de venta sin ningún
    // efecto real (confirmarTransaccion() solo se llamaba desde ahí). La
    // confirmación de pago real hoy corre por Codec Verify (Supabase
    // Realtime, ver CodecVerifyListener).

    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [usuarioActual?.id, validarEstadoCaja, cargarMesas]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_TRANSFER_CART);

      if (raw) {
        const transferCart = JSON.parse(raw);
        if (Array.isArray(transferCart) && transferCart.length > 0) {
          const cartItems: ItemCarrito[] = transferCart
            .filter((item: any) => item && item.producto && typeof item.cantidad !== 'undefined')
            .map((item: any) => ({
              producto: item.producto,
              cantidad: Number(item.cantidad) || 1,
              peso: item.peso,
              modifiersSeleccionados: Array.isArray(item.modifiersSeleccionados) ? item.modifiersSeleccionados.map((mod: any) => ({
                modifierOptionId: mod.modifierOptionId,
                nombre: mod.nombre,
                precioVenta: Number(mod.precioVenta) || 0,
                costo: Number(mod.costo) || 0,
                ingredientId: mod.ingredientId,
                consumoInventario: Number(mod.consumoInventario) || 0,
                unidadInventario: mod.unidadInventario,
              })) : undefined,
            }));

          if (cartItems.length > 0) {
            transferLoadedRef.current = true;
            // El render de este arranque aún tiene el carrito vacío: no se guarda.
            saltarGuardadoRef.current = true;
            setCarrito(cartItems);
            setTransferLoaded(true);
            setMostrarPago(true);
          }
        }
        const refMesa = localStorage.getItem('codecpos_referencia_mesa');
        if (refMesa) setReferenciaMesaTransfer(refMesa);
      }
    } catch (error) {
      console.error('Error cargando carrito transferido:', error);
    } finally {
      localStorage.removeItem(STORAGE_TRANSFER_CART);
      localStorage.removeItem('codecpos_referencia_mesa');
    }
  }, []);

  // 🧾 Al cerrar la factura (tocando afuera o la X): si el pedido vino de
  // Alimentos y Bebidas, la terminal vuelve sola a esa pantalla, lista para
  // el siguiente pedido, sin más toques.
  const cerrarTicketYVolver = () => {
    setMostrarTicket(false);
    try {
      if (localStorage.getItem('codecpos_volver_a_alimentos') === '1') {
        localStorage.removeItem('codecpos_volver_a_alimentos');
        navigate('/panaderia-onces');
      }
    } catch { /* sin almacenamiento */ }
  };

  // 🛒 Carrito protegido (Tierra Colombiana, 2026-11-23): un carrito con
  // productos solo se vacía al cobrar o cuando el cajero lo vacía o quita lo
  // último. Ni la nube, ni otra caja, ni un reinicio de la terminal lo dejan
  // vacío: hay una copia aparte que se repone si la cuenta de la mesa llega vacía.
  const STORAGE_CARRITO_RESPALDO = 'codecpos_pos_carrito_respaldo';
  const leerRespaldoCarrito = (mesaId: string): ItemCarrito[] => {
    try {
      const r = JSON.parse(localStorage.getItem(STORAGE_CARRITO_RESPALDO) || 'null');
      return r && r.mesaId === mesaId && Array.isArray(r.items) ? r.items.filter((it: any) => it?.producto && Number(it.cantidad) > 0) : [];
    } catch { return []; }
  };
  // Al cargar la cuenta de otra mesa, el carrito en pantalla todavía es el de
  // la mesa anterior: ese render NO se guarda (antes escribía la cuenta vieja,
  // o una vacía al abrir la caja, encima de la mesa nueva y la subía a la nube).
  const saltarGuardadoRef = useRef(false);

  useEffect(() => {
    if (transferLoadedRef.current || transferLoaded) {
      return;
    }

    let cartMesa = cargarCarritoMesa(mesaActivaId);
    if (cartMesa.length === 0) {
      const respaldo = leerRespaldoCarrito(mesaActivaId);
      if (respaldo.length > 0) cartMesa = respaldo;
    }
    saltarGuardadoRef.current = true;
    setCarrito(cartMesa);
  }, [mesaActivaId, cargarCarritoMesa, transferLoaded]);

  useEffect(() => {
    if (saltarGuardadoRef.current) {
      saltarGuardadoRef.current = false;
      return;
    }
    guardarCarritoMesa(mesaActivaId, carrito);
    try {
      if (carrito.length > 0) localStorage.setItem(STORAGE_CARRITO_RESPALDO, JSON.stringify({ mesaId: mesaActivaId, items: carrito, en: Date.now() }));
      else localStorage.removeItem(STORAGE_CARRITO_RESPALDO);
    } catch { /* sin almacenamiento */ }
  }, [carrito, mesaActivaId, guardarCarritoMesa]);

  // Cuando la comandera o cualquier otra caja actualiza una mesa, el POS
  // refresca los carritos de mesa sin que el cajero tenga que recargar.
  useEffect(() => {
    const alSincronizarCuentas = (evento: Event) => {
      const detalle = (evento as CustomEvent<{ mesaId?: string }>).detail;
      setVersionCuentasMesas((version) => version + 1);
      if (detalle?.mesaId === mesaActivaId && !transferLoadedRef.current) {
        const llegada = cargarCarritoMesa(mesaActivaId);
        // Si llega vacía y aquí hay productos sin cobrar, el carrito se queda
        // como está (y su copia vuelve a la cuenta de la mesa al guardarse).
        setCarrito((actual) => {
          if (llegada.length === 0 && actual.length > 0) {
            guardarCarritoMesa(mesaActivaId, actual);
            return actual;
          }
          return llegada;
        });
      }
    };
    window.addEventListener('codecpos:panaderia-cuentas-sincronizadas', alSincronizarCuentas);
    return () => window.removeEventListener('codecpos:panaderia-cuentas-sincronizadas', alSincronizarCuentas);
  }, [cargarCarritoMesa, guardarCarritoMesa, mesaActivaId]);

  // Estado de Cocina/Bar para resaltar el carrito que ya puede facturarse.
  useEffect(() => {
    let activo = true;
    let desuscribir: (() => void) | undefined;

    Promise.all([
      import('../../lib/supabase/tenantLink'),
      import('../../lib/supabase/panaderiaSyncService'),
    ]).then(([{ getLinkedClienteId }, { obtenerComandasActivas, suscribirComandas }]) => {
      const clienteId = getLinkedClienteId();
      if (!clienteId || !activo) return;
      const aplicar = (comanda: any) => {
        if (!activo) return;
        setEstadosMesasCocina((actuales) => {
          if (comanda.estado === 'entregado' || comanda.estado === 'cancelado') {
            const { [comanda.mesaLocalId]: _omitida, ...resto } = actuales;
            return resto;
          }
          const anterior = actuales[comanda.mesaLocalId];
          // Varias comandas pueden coexistir en una mesa: una lista siempre
          // debe mantener el carrito destacado hasta que caja lo facture.
          if (anterior?.estado === 'listo' && comanda.estado !== 'listo') return actuales;
          return { ...actuales, [comanda.mesaLocalId]: { estado: comanda.estado, updatedAt: comanda.updatedAt } };
        });
      };
      obtenerComandasActivas(clienteId, tiendaActivaId).then((comandas) => comandas.forEach(aplicar)).catch(() => {});
      desuscribir = suscribirComandas(clienteId, aplicar, tiendaActivaId);
    }).catch(() => {});

    return () => { activo = false; desuscribir?.(); };
  }, [tiendaActivaId]);

  const carritosMesas = useMemo(() => {
    if (!moduloPanaderiaOncesActivo) return [];
    return mesasDisponibles
      .filter((mesa) => mesa.id !== 'general')
      .map((mesa) => {
        const cuenta = cargarCarritoMesa(mesa.id);
        const estado = estadosMesasCocina[mesa.id]?.estado;
        return {
          id: mesa.id,
          nombre: mesa.nombre,
          itemsCount: cuenta.reduce((total, item) => total + (Number(item.cantidad) || 0), 0),
          total: cuenta.reduce((total, item) => total + (Number(item.producto.precio) || 0) * (Number(item.cantidad) || 0), 0),
          listo: estado === 'listo',
        };
      })
      .filter((mesa) => mesa.itemsCount > 0);
  }, [cargarCarritoMesa, estadosMesasCocina, mesasDisponibles, moduloPanaderiaOncesActivo, versionCuentasMesas]);

  useEffect(() => {
    // Actualizar display del cliente cuando cambia el total
    if (displayCliente.conectado) {
      displayCliente.mostrarTotal(calcularTotal());
    }
  }, [carrito, displayCliente.conectado]);

  // 🆕 REPORTAR CAMBIOS AL COMPONENTE PADRE (MultiFacturasPOS)
  // 🐛 FIX bucle de re-render: antes MultiFacturasPOS pasaba
  // `onUpdateInfo={(info) => actualizarInfoFactura(factura.id, info)}` — una
  // función NUEVA en cada render del padre. Como este efecto dependía de esa
  // identidad, cada cambio de carrito disparaba el efecto → onUpdateInfo →
  // setFacturas en el padre → el padre se re-renderiza → nueva identidad de
  // onUpdateInfo → este efecto se dispara OTRA VEZ aunque el carrito no haya
  // cambiado → vuelve a llamar setFacturas → bucle continuo consumiendo CPU
  // en segundo plano en cada factura abierta. Ahora onUpdateInfo es la
  // función `actualizarInfoFactura` estable (useCallback) y recibe el
  // facturaId como parámetro en vez de capturarlo en un closure por-render.
  useEffect(() => {
    if (onUpdateInfo && facturaId) {
      const totalItems = carrito.reduce((sum, item) => sum + item.cantidad, 0);
      const total = calcularTotal();
      onUpdateInfo(facturaId, { totalItems, total });
    }
  }, [carrito, onUpdateInfo, facturaId]);

  useEffect(() => {
    if (showProductoManualModal) {
      document.body.style.overflow = 'hidden';
      return;
    }

    document.body.style.overflow = '';
  }, [showProductoManualModal]);

  const loadProductos = async () => {
    console.log('[LOADING] loadProductos START', performance.now());
    try {
      setLoading(true);

      // ⚡ Antes intentaba primero un fetch a http://localhost:3001/productos
      // (un servidor que nunca existió en el proyecto) y solo caía a
      // localStorage cuando fallaba — es decir, siempre esperaba un fetch
      // condenado a fallar antes de cargar el catálogo real. Se quitó: se
      // lee directo de localStorage.
      const productosLocal = localStorage.getItem('pos-productos');
      if (productosLocal) {
        // 🚀 FIX rendimiento: getCached evita reparsear el catálogo completo
        // si nada lo modificó desde la última lectura (mismo patrón que
        // electronStore.ts) — loadProductos() se llama tras cada venta y en
        // cada navegación a /pos, así que este JSON.parse se repetía mucho.
        const productosParsed = getCached<any[]>('pos-productos', []);
        let modificadores: any[] = [];
        let opciones: any[] = [];
        try { modificadores = JSON.parse(localStorage.getItem('pos-modificadores-producto') || '[]'); } catch { modificadores = []; }
        try { opciones = JSON.parse(localStorage.getItem('pos-opciones-modificador') || '[]'); } catch { opciones = []; }

        // ⚡ Antes esto era O(productos × modificadores + productos × opciones):
        // por cada producto se recorría el arreglo COMPLETO de modificadores y
        // luego el arreglo COMPLETO de opciones. loadProductos() se llama tras
        // CADA venta (los 3 flujos de pago) — con un catálogo/modificadores
        // grandes, eso se sentía como una pausa perceptible entre cobrar y
        // quedar listo para el siguiente cliente. Agrupar una sola vez por
        // productoId/modificadorId lo baja a O(productos + modificadores + opciones).
        const opcionesPorModificador = new Map<string, any[]>();
        for (const o of (Array.isArray(opciones) ? opciones : [])) {
          if (o.activo === false) continue;
          const lista = opcionesPorModificador.get(o.modificadorId);
          if (lista) lista.push(o); else opcionesPorModificador.set(o.modificadorId, [o]);
        }
        const modificadoresPorProducto = new Map<string, any[]>();
        for (const m of (Array.isArray(modificadores) ? modificadores : [])) {
          if (m.activo === false) continue;
          const lista = modificadoresPorProducto.get(m.productoId);
          if (lista) lista.push(m); else modificadoresPorProducto.set(m.productoId, [m]);
        }

        const productosConModificadores = (Array.isArray(productosParsed) ? productosParsed : []).map((p: any) => {
          const modsProducto = modificadoresPorProducto.get(p.id) || [];
          const opcionesProducto = modsProducto.flatMap((m: any) =>
            (opcionesPorModificador.get(m.id) || []).map((o: any) => ({
              modifierOptionId: o.id,
              nombre: o.nombre,
              precioVenta: Number(o.precioVenta) || 0,
              costo: Number(o.costo) || 0,
              ingredientId: o.ingredientId,
              consumoInventario: Number(o.consumoInventario) || 0,
              unidadInventario: o.unidadInventario,
            }))
          );

          return {
            ...p,
            tipoInventario: p.tipoInventario || (p.recipeId ? 'receta' : 'directo'),
            modifiersConfig: opcionesProducto,
          };
        });

        const combos = (await electronStore.obtenerCombosOnces()).map((c: any) => ({
          id: c.id,
          codigo: c.codigo || c.keyword || c.nombre,
          keyword: c.keyword || '',
          nombre: c.nombre,
          precio: Number(c.precio) || 0,
          stock: 999999,
          categoria: 'Combos',
          costo: 0,
          pesable: false,
          aplicaIVA: true,
          tipoInventario: 'directo' as const,
          esComboOnces: true,
          comboComponents: Array.isArray(c.componentes) ? c.componentes : [],
        }));

        setCombosOnces(combos);
        // Inventario independiente (0153): en cada sede solo sus productos.
        const sedeActiva = getTiendaActivaId();
        const universal = inventarioUniversalGuardado();
        // Paca, sixpack o caja (0183): sus existencias son las del producto base ÷ sus unidades.
        const conPresentaciones = productosConModificadores.map((p: any) => (esPresentacion(p)
          ? { ...p, stock: stockDePresentacion(p, productosConModificadores) }
          : p));
        setProductos([...conPresentaciones.filter((p: any) => productoEnSede(p.sedeDuena, sedeActiva, universal)), ...combos]);
      } else {
        // Inventario vacío por defecto
        const combos = (await electronStore.obtenerCombosOnces()).map((c: any) => ({
          id: c.id,
          codigo: c.codigo || c.keyword || c.nombre,
          keyword: c.keyword || '',
          nombre: c.nombre,
          precio: Number(c.precio) || 0,
          stock: 999999,
          categoria: 'Combos',
          costo: 0,
          pesable: false,
          aplicaIVA: true,
          tipoInventario: 'directo' as const,
          esComboOnces: true,
          comboComponents: Array.isArray(c.componentes) ? c.componentes : [],
        }));
        setCombosOnces(combos);
        setProductos(combos);
      }
    } catch (error) {
      console.error('Error cargando productos:', error);
      toast.error('Error al cargar productos.');
    } finally {
      setLoading(false);
      console.log('[LOADING] loadProductos END', performance.now());
    }
  };

  // El mismo Enter del lector lo reciben la casilla de búsqueda y el lector
  // global: un mismo código que llega dos veces casi juntas cuenta una vez.
  const ultimoCodigoRef = useRef<{ codigo: string; en: number }>({ codigo: '', en: 0 });
  const buscarYAgregarProducto = async (codigo: string) => {
    const ahoraMs = Date.now();
    if (ultimoCodigoRef.current.codigo === codigo && ahoraMs - ultimoCodigoRef.current.en < 250) return;
    ultimoCodigoRef.current = { codigo, en: ahoraMs };
    console.log('📷 Código escaneado:', codigo);
    
    // Primero intenta buscar por código de barras exacto
    let producto = productos.find(p => p.codigo === codigo);

    if (!producto) {
      const needle = codigo.toLowerCase().trim();
      producto = combosOnces.find((c: any) =>
        String(c.codigo || '').toLowerCase() === needle ||
        String(c.keyword || '').toLowerCase() === needle ||
        String(c.nombre || '').toLowerCase() === needle
      );
    }
    
    // Si no encuentra, intenta buscar por nombre parcial (solo si hay UNA coincidencia exacta)
    if (!producto && codigo.trim().length > 0) {
      const coincidencias = productos.filter(p => 
        p.nombre.toLowerCase() === codigo.toLowerCase().trim()
      );
      
      if (coincidencias.length === 1) {
        producto = coincidencias[0];
      }
    }
    
    if (producto) {
      // ✅ PRODUCTO ENCONTRADO
      if (producto.pesable) {
        // Producto se vende por peso: la ventana de pesaje lee la báscula o deja escribir el peso.
        setProductoPesable(producto);
        toast.info(`Coloca ${producto.nombre} en la báscula...`, {
          icon: '⚖️',
          duration: 3000,
        });
      } else {
        agregarAlCarrito(producto);
        // Notificación exitosa con info del producto
        toast.success(`✅ ${producto.nombre}`, {
          description: `$${producto.precio.toLocaleString('es-CO')} - Código: ${codigo}`,
          duration: 2000,
          icon: '🛒',
        });
      }
      setCodigoBarras('');
      setShowSugerencias(false);
    } else {
      // ── Verificar si es código de promoción o combo activo ──────────────────
      try {
        const promoResult = await buscarPorCodigoBarras(codigo);
        if (promoResult) {
          const { tipo, data } = promoResult;
          const precio = tipo === 'combo'
            ? (data as any).precioCombo
            : ((data as any).valorDescuento || 0);
          const comps = tipo === 'combo'
            ? ((data as any).productos || []).map((p: any) => ({
                tipo: 'producto' as const,
                refId: p.productoId,
                nombre: p.productoNombre,
                cantidad: p.cantidad,
              }))
            : ((data as any).comboItems || []).map((p: any) => ({
                tipo: 'producto' as const,
                refId: p.productoId,
                nombre: p.productoNombre,
                cantidad: p.cantidad,
              }));
          const productoPromo: Producto = {
            id: data.id,
            codigo: (data as any).codigoPromo || data.id,
            nombre: data.nombre,
            precio,
            stock: 9999,
            categoria: tipo === 'combo' ? 'Combo' : 'Promoción',
            costo: 0,
            comboComponents: comps,
          };
          agregarAlCarrito(productoPromo);
          toast.success(`${data.nombre} agregado`, {
            description: `Precio especial: $${precio.toLocaleString('es-CO')}`,
            duration: 2000,
          });
          setCodigoBarras('');
          setShowSugerencias(false);
          return;
        }
      } catch { /* no es promoción/combo — continuar */ }

      // ── Verificar si es tarjeta de cliente fidelización ────────────────────
      try {
        const cli = await buscarClienteFidelizacion(codigo);
        if (cli) {
          setClienteFidelizacion(cli);
          toast.success(`Cliente: ${cli.nombre}`, {
            description: `${cli.puntos.toLocaleString('es-CO')} puntos · Nivel ${cli.nivelFidelidad}`,
            duration: 3000,
          });
          setCodigoBarras('');
          setShowSugerencias(false);
          return;
        }
      } catch { /* no es cliente — continuar */ }

      // Texto que no es un código de barras (p. ej. «pan»): se toma la primera sugerencia
      // en vez de abrir «producto nuevo» buscando en bases de datos.
      if (!/^\d{6,14}$/.test(codigo.trim())) {
        if (busquedaTimeoutRef.current) clearTimeout(busquedaTimeoutRef.current);
        const primera = calcularSugerencias(codigo)[0];
        setCodigoBarras('');
        setShowSugerencias(false);
        setSugerenciaActiva(-1);
        if (primera) {
          anotarElegido(primera.id);
          if (primera.pesable) setProductoPesable(primera);
          else agregarAlCarrito(primera);
        } else {
          toast.error(`No hay un producto «${codigo.trim()}»`);
        }
        return;
      }

      // ❌ PRODUCTO NO ENCONTRADO - Abrir modal de creación automática
      setCodigoNoEncontrado(codigo);
      setShowProductoNuevoModal(true);
      setCodigoBarras('');
      setShowSugerencias(false);
    }
  };

  // 📱 Escáner híbrido: un código escaneado con la cámara del celular (PWA)
  // llega aquí en tiempo real y se procesa exactamente igual que si lo
  // hubiera tecleado un lector de código de barras físico en esta caja.
  const buscarYAgregarProductoRef = useRef(buscarYAgregarProducto);
  buscarYAgregarProductoRef.current = buscarYAgregarProducto;

  useEffect(() => {
    const clienteId = getLinkedClienteId();
    if (!clienteId) return;
    const unsubscribe = suscribirCodigosEscaneados(clienteId, (codigo) => {
      buscarYAgregarProductoRef.current(codigo);
    });
    return unsubscribe;
  }, []);

  // 🔄 Refrescar productos en memoria cuando el motor de sync (Fase 2) aplica
  // cambios remotos a IndexedDB — si no, un producto nuevo/editado desde otro
  // dispositivo queda invisible en esta pantalla hasta recargar la app.
  useEffect(() => {
    const onProductosSincronizados = () => { loadProductos(); };
    window.addEventListener('codecpos:productos-sincronizados', onProductosSincronizados);
    return () => window.removeEventListener('codecpos:productos-sincronizados', onProductosSincronizados);
  }, []);

  // ⚡ Factura electrónica: perfil fiscal y numeración listos desde que se abre
  // la caja (y cada 2 minutos), así la factura no los espera al cobrar.
  useEffect(() => {
    if (modoFacturacionEfectivo(leerConfigEmpresaCacheada()) !== 'dian_directo') return;
    const calentar = () => precalentarEmisionDian(getLinkedClienteId());
    calentar();
    const intervalo = setInterval(calentar, 2 * 60_000);
    return () => clearInterval(intervalo);
  }, []);

  // 🔮 Lo que se vendió en esta caja los últimos 60 días: ordena las sugerencias.
  useEffect(() => {
    let vivo = true;
    dbManager.getVentasDesde(new Date(Date.now() - 60 * 86400_000).toISOString())
      .then((ventas) => { if (vivo) historialVentasRef.current = conteoDeVentas(ventas as any[]); })
      .catch(() => { /* sin historial: cuenta solo lo elegido en el buscador */ });
    return () => { vivo = false; };
  }, []);

  /** Sugerencias para lo escrito, en orden predictivo (ver lib/busquedaPredictiva). */
  const calcularSugerencias = (texto: string): Producto[] => {
    // Índice de texto armado una vez por catálogo (con 20.000 referencias antes se pasaban
    // a minúsculas 7 campos de cada producto en cada búsqueda).
    const indice = indiceBusquedaRef.current.productos === productos
      ? indiceBusquedaRef.current.textos
      : (indiceBusquedaRef.current = {
          productos,
          textos: productos.map(p => normalizar([p.codigo, p.nombre, p.keyword, p.categoria, p.marca, p.talla, p.color]
            .filter(Boolean).join(' '))),
        }).textos;
    return buscarPredictivo(productos, indice, texto, crearPuntaje(historialVentasRef.current), 12);
  };

  /** Buscador vacío: los más vendidos a esta hora, para tocarlos sin escribir. */
  const mostrarMasVendidos = () => {
    if (codigoBarras.trim()) return;
    const lista = masVendidos(productos, crearPuntaje(historialVentasRef.current), 8);
    if (lista.length === 0) return;
    setProductosSugeridos(lista);
    setSugerenciasPopulares(true);
    setSugerenciaActiva(-1);
    setShowSugerencias(true);
  };

  // Buscar productos mientras el usuario escribe
  const handleBuscarProducto = (texto: string) => {
    setCodigoBarras(texto); // el input sigue respondiendo al instante

    if (busquedaTimeoutRef.current) clearTimeout(busquedaTimeoutRef.current);

    if (texto.trim().length === 0) {
      setShowSugerencias(false);
      setProductosSugeridos([]);
      setSugerenciaActiva(-1);
      return;
    }

    // 🚀 El filtro sobre el catálogo completo se debounce ~120ms — imperceptible
    // al escribir, pero evita repetir el escaneo completo en cada tecla.
    busquedaTimeoutRef.current = setTimeout(() => {
      const coincidencias = calcularSugerencias(texto);
      setSugerenciasPopulares(false);
      setSugerenciaActiva(coincidencias.length > 0 ? 0 : -1);
      setProductosSugeridos(coincidencias);
      setShowSugerencias(coincidencias.length > 0);
    }, 120);
  };

  // Seleccionar producto de las sugerencias
  const seleccionarProductoSugerido = (producto: Producto) => {
    anotarElegido(producto.id);
    setSugerenciaActiva(-1);
    if (producto.pesable) {
      setProductoPesable(producto);
      toast.info(`Coloca ${producto.nombre} en la báscula...`);
    } else {
      agregarAlCarrito(producto);
    }
    setCodigoBarras('');
    setShowSugerencias(false);
    setProductosSugeridos([]);
  };

  // Cerrar sugerencias al hacer clic fuera
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        sugerenciasRef.current && 
        !sugerenciasRef.current.contains(event.target as Node) &&
        barcodeInputRef.current &&
        !barcodeInputRef.current.contains(event.target as Node)
      ) {
        setShowSugerencias(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const agregarProductoPesable = (pesoKg: number, producto: Producto | null = productoPesable, precioKgEditado?: number) => {
    const productoPesable = producto;
    if (!productoPesable) return;
    if (!(pesoKg > 0)) {
      toast.error('No se detectó peso en la báscula');
      return;
    }

    if (precioKgEditado != null) {
      // Precio cambiado en la ventana del peso: va en su propia línea con ese precio.
      setCarrito((prev) => [{ producto: productoPesable, cantidad: 1, peso: pesoKg, precioEditado: precioKgEditado }, ...prev]);
      if (precioKgEditado < (Number(productoPesable.precio) || 0)) {
        setPromoDesdePeso({ producto: productoPesable, pesoKg, precioKg: precioKgEditado });
      }
    } else {
      // Siempre sobre el carrito real del momento (nunca una copia vieja): agregar no borra lo que hay.
      const mismaLinea = (item: ItemCarrito) => item.producto.id === productoPesable.id && item.precioEditado == null;
      setCarrito((prev) => prev.some(mismaLinea)
        ? prev.map(item => mismaLinea(item) ? { ...item, peso: (item.peso || 0) + pesoKg } : item)
        : [{ producto: productoPesable, cantidad: 1, peso: pesoKg }, ...prev]);
    }

    toast.success(`${productoPesable.nombre} - ${formatoPeso(pesoKg)} agregado`);
    setProductoPesable(null);
    // Sin tarar aquí: con el producto todavía encima, la tara dejaba el
    // siguiente pesaje descontado (o en 0 al quitarlo).
  };

  // Cambiar en el carrito el total de una pesada: queda como precio por kilo de esa línea.
  const guardarTotalPeso = (index: number) => {
    const edicion = editandoTotalPeso;
    setEditandoTotalPeso(null);
    if (!edicion || edicion.index !== index) return;
    const item = carrito[index];
    const total = Number(edicion.valor) || 0;
    if (!item?.peso || !(total > 0)) return;
    const precioKg = Math.round((total / item.peso) * 100) / 100;
    const catalogo = precioCatalogoConMods(item);
    if (Math.round(total) === Math.round(precioFinalItem(item) * item.peso)) return;
    setCarrito((prev) => prev.map((c, i) => (i === index ? { ...c, precioEditado: Math.abs(precioKg - catalogo) < 0.01 ? undefined : precioKg } : c)));
    if (precioKg < catalogo - 0.01) setPromoDesdePeso({ producto: item.producto, pesoKg: item.peso, precioKg });
  };

  // Peso rápido (Dispositivos → Báscula): los productos a granel para el buscador.
  const productosPesoRapido = useMemo(
    () => productos.filter((p) => p.pesable || (p as any).tipoProducto === 'granel').map((p) => ({
      id: p.id, nombre: p.nombre, codigo: p.codigo, precioKg: p.precio, stockKg: p.stock > 0 ? p.stock : undefined,
      promo: promoCantidadDisponible(p.id, p.precio),
    })),
    [productos]
  );

  // Lo pesado desde otra pantalla (PesoRapidoGlobal) entra al carrito al llegar a la caja.
  useEffect(() => {
    if (loading || productos.length === 0) return;
    for (const { id, kg } of tomarPesosPendientes()) {
      const producto = productos.find((p) => p.id === id);
      if (producto) agregarProductoPesable(kg, producto);
      else toast.error('El producto pesado no está en esta sede');
    }
  }, [loading, productos]); // eslint-disable-line react-hooks/exhaustive-deps

  // Guardar nuevo producto desde el modal de auto-completado
  const handleGuardarProductoNuevo = (nuevoProducto: any) => {
    try {
      // Agregar a la lista de productos
      const productosActualizados = [...productos, nuevoProducto];
      setProductos(productosActualizados);
      
      // Guardar en localStorage
      localStorage.setItem('pos-productos', JSON.stringify(productosActualizados));
      
      // Agregar automáticamente al carrito
      agregarAlCarrito(nuevoProducto);
      
      console.log('✅ Producto creado y agregado al carrito:', nuevoProducto);
    } catch (error) {
      console.error('Error guardando producto:', error);
      toast.error('Error al guardar el producto');
    }
  };

  const agregarAlCarritoDirecto = (producto: Producto, modifiersElegidos?: ItemCarrito['modifiersSeleccionados'], cantidadInicial: number = 1) => {
    if (producto.stock <= 0 && !permiteVenderSinStock(producto)) {
      toast.error('Producto sin stock');
      return;
    }

    const itemExistente = carrito.find(item => item.producto.id === producto.id);
    const cantidadFinal = (itemExistente?.cantidad || 0) + cantidadInicial;
    if (cantidadFinal > producto.stock && !permiteVenderSinStock(producto)) {
      toast.error('No hay suficiente stock');
      return;
    }
    // 🛒 Siempre sobre el carrito real del momento (nunca una copia vieja):
    // escanear o tocar un producto SUMA a la cuenta, jamás la reemplaza.
    // El nuevo queda arriba: el último producto aparece primero.
    setCarrito((prev) => prev.some(item => item.producto.id === producto.id)
      ? prev.map(item => item.producto.id === producto.id ? { ...item, cantidad: item.cantidad + cantidadInicial } : item)
      : [{ producto, cantidad: cantidadInicial, modifiersSeleccionados: modifiersElegidos || (producto.modifiersConfig || []).map(m => ({ ...m, precioVenta: Number(m.precioVenta) || 0 })) }, ...prev]);

    toast.success(`${producto.nombre} agregado al carrito`);
  };

  // ⚡ Productos recientes: botoncitos con lo último que se vendió en este equipo.
  const CLAVE_RECIENTES = 'codecpos_pos_recientes';
  const [recientesIds, setRecientesIds] = useState<string[]>(() => {
    try { const v = JSON.parse(localStorage.getItem(CLAVE_RECIENTES) || '[]'); return Array.isArray(v) ? v.map(String) : []; } catch { return []; }
  });
  const recordarReciente = (producto: Producto) => {
    const id = String(producto.id || '');
    if (!id || /^(encargo-|manual-|temp-)/.test(id)) return;
    setRecientesIds((prev) => {
      const nuevo = [id, ...prev.filter((x) => x !== id)].slice(0, 12);
      try { localStorage.setItem(CLAVE_RECIENTES, JSON.stringify(nuevo)); } catch { /* sin espacio */ }
      return nuevo;
    });
  };
  // Se puede apagar en Configuración (por equipo); se aplica al instante.
  const leerRecientesActivo = () => { try { return localStorage.getItem('codecpos_pos_recientes_activo') !== 'false'; } catch { return true; } };
  const [recientesActivo, setRecientesActivo] = useState<boolean>(leerRecientesActivo);
  useEffect(() => {
    const alCambiar = () => setRecientesActivo(leerRecientesActivo());
    window.addEventListener('codecpos:recientes-config', alCambiar);
    window.addEventListener('storage', alCambiar);
    return () => { window.removeEventListener('codecpos:recientes-config', alCambiar); window.removeEventListener('storage', alCambiar); };
  }, []);
  const productosRecientes = useMemo(() => {
    const porId = new Map(productos.map((p) => [String(p.id), p]));
    return recientesIds.map((id) => porId.get(id)).filter((p): p is Producto => !!p).slice(0, 10);
  }, [recientesIds, productos]);

  const agregarAlCarrito = (producto: Producto) => {
    recordarReciente(producto);
    if ((producto.modifiersConfig || []).length > 0) {
      setProductoPendienteModifiers(producto);
      setModifiersSeleccionTemp((producto.modifiersConfig || []).map(m => ({ ...m, precioVenta: Number(m.precioVenta) || 0 })));
      setShowModifiersModal(true);
      return;
    }
    agregarAlCarritoDirecto(producto);
  };

  const agregarAlCarritoConCantidad = (producto: Producto, cantidad: number) => {
    const cantidadSolicitada = Math.max(1, Math.floor(Number(cantidad) || 1));

    if (producto.stock <= 0 && !permiteVenderSinStock(producto)) {
      toast.error('Producto sin stock');
      return;
    }

    const itemExistente = carrito.find(item => item.producto.id === producto.id);
    const cantidadFinal = (itemExistente?.cantidad || 0) + cantidadSolicitada;
    if (cantidadFinal > producto.stock && !permiteVenderSinStock(producto)) {
      toast.error('No hay suficiente stock');
      return;
    }
    // Siempre sobre el carrito real del momento: agregar nunca borra lo que hay.
    setCarrito((prev) => prev.some(item => item.producto.id === producto.id)
      ? prev.map(item => item.producto.id === producto.id ? { ...item, cantidad: item.cantidad + cantidadSolicitada } : item)
      : [{ producto, cantidad: cantidadSolicitada, modifiersSeleccionados: (producto.modifiersConfig || []).map(m => ({ ...m, precioVenta: Number(m.precioVenta) || 0 })) }, ...prev]);

    toast.success(`${producto.nombre} agregado al carrito`);
  };

  const generarCodigoManual = () => `MAN-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

  const cerrarModalProductoManual = () => {
    setShowProductoManualModal(false);
    setGuardandoProductoManual(false);
    setManualForm({
      nombre: '',
      precioVenta: '',
      precioCosto: '0',
      cantidadInicial: '1',
      categoria: 'Manuales',
    });

    setTimeout(() => {
      barcodeInputRef.current?.focus();
    }, 0);
  };

  const guardarProductoManual = async () => {
    const nombre = manualForm.nombre.trim();
    const precioVenta = Number(manualForm.precioVenta);
    const precioCosto = Math.max(0, Number(manualForm.precioCosto) || 0);
    const cantidadInicial = Math.max(1, Math.floor(Number(manualForm.cantidadInicial) || 1));
    const categoria = (manualForm.categoria || 'Manuales').trim() || 'Manuales';

    if (!nombre) {
      toast.error('El nombre del producto es obligatorio');
      return;
    }

    if (!(precioVenta > 0)) {
      toast.error('El precio de venta debe ser mayor a 0');
      return;
    }

    const codigoManual = generarCodigoManual();
    const productoManual: Producto = {
      id: codigoManual,
      codigo: codigoManual,
      nombre,
      precio: precioVenta,
      stock: cantidadInicial,
      categoria,
      costo: precioCosto,
      pesable: false,
      aplicaIVA: false,
    };

    try {
      setGuardandoProductoManual(true);
      const productoGuardado = await electronStore.addInventoryItem(productoManual);
      setProductos((prev) => [productoGuardado, ...prev]);
      agregarAlCarritoConCantidad(productoGuardado, cantidadInicial);
      toast.success('Producto manual guardado y agregado al carrito');
      cerrarModalProductoManual();
    } catch (error) {
      console.error('Error creando producto manual:', error);
      toast.error('No se pudo guardar el producto manual');
    } finally {
      setGuardandoProductoManual(false);
    }
  };

  const aumentarCantidad = (productoId: string) => {
    const item = carrito.find(i => i.producto.id === productoId);
    if (item && item.cantidad >= item.producto.stock && !permiteVenderSinStock(item.producto)) {
      toast.error('No hay más stock disponible');
      return;
    }

    setCarrito((prev) => prev.map(item =>
      item.producto.id === productoId
        ? { ...item, cantidad: item.cantidad + 1 }
        : item
    ));
  };

  const disminuirCantidad = (productoId: string) => {
    setCarrito((prev) => prev.map(item =>
      item.producto.id === productoId && item.cantidad > 1
        ? { ...item, cantidad: item.cantidad - 1 }
        : item
    ));
  };

  const eliminarDelCarrito = (productoId: string) => {
    setCarrito((prev) => prev.filter(item => item.producto.id !== productoId));
    toast.info('Producto eliminado del carrito');
  };

  // 🚀 FIX FLUIDEZ: MultiFacturasInline recibía estas dos funciones como
  // closures NUEVAS en cada render de POSPageNew (sin useCallback) — mismo
  // antipatrón estructural que causó el bucle de re-render real entre
  // MultiFacturasPOS/POSPageNew (ver comentario más abajo en el useEffect de
  // onUpdateInfo). Acá no llegaba a haber bucle infinito porque los efectos
  // internos de MultiFacturasInline no dependen de estas props, pero sí
  // forzaban su re-render completo (con animaciones de framer-motion) en
  // cada tecla o cambio de carrito. setCarrito/setSearchTerm son estables
  // (setters de useState), así que useCallback con deps vacías es seguro.
  const onRestaurarFacturaEstable = useCallback((nuevoCarrito: ItemCarrito[], nuevoSearchTerm: string) => {
    setCarrito(nuevoCarrito);
    setSearchTerm(nuevoSearchTerm);
  }, []);
  const onLimpiarCarritoEstable = useCallback(() => {
    setCarrito([]);
    setSearchTerm('');
  }, []);

  // Función para obtener configuración de IVA (DESACTIVADO POR DEFECTO)
  const obtenerConfigIVA = () => {
    const config = leerConfigEmpresaCacheada();
    return {
      ivaHabilitado: config.ivaHabilitado === true,
      porcentajeIVA: config.porcentajeIVA || 19,
      ivaIncluidoEnPrecio: config.ivaIncluidoEnPrecio === true,
      // El IVA va a todos los productos aunque el producto diga 0 (se edita también desde la web).
      ivaTodosLosProductos: config.ivaTodosLosProductos === true,
    };
  };
  const productoLlevaIVA = (producto: Producto) => {
    const cfg = obtenerConfigIVA();
    return cfg.ivaHabilitado && (cfg.ivaTodosLosProductos || producto.aplicaIVA === true);
  };

  // 🛡️ Un item de carrito corrupto/viejo (ej. cargado desde un
  // 'pos-cuentas-mesas' de una versión anterior, o con el producto ya
  // eliminado) hacía que cualquier cálculo del carrito lanzara una excepción
  // no capturada, tumbando toda la pantalla de pago en silencio. Se filtran
  // antes de operar en vez de asumir que siempre tienen la forma esperada.
  const carritoItemsValidos = () => {
    const validos = carrito.filter(item => item?.producto && typeof item.producto.precio === 'number' && !Number.isNaN(item.producto.precio));
    if (validos.length !== carrito.length) {
      console.warn(`⚠️ ${carrito.length - validos.length} item(s) del carrito descartado(s) por datos inválidos`);
    }
    return validos;
  };

  // 🚀 FIX FLUIDEZ: calcularSubtotal/calcularIVA/calcularTotal se llamaban
  // como funciones planas ~9 veces por render (varias en JSX que reevalúa en
  // cada tecla del input de efectivo recibido), cada una recorriendo el
  // carrito completo de nuevo — hasta 2x el trabajo por llamada porque
  // calcularIVA también filtra el carrito por su cuenta. Se memoiza el
  // resultado por `carrito` una sola vez por render real del carrito; las
  // funciones de abajo quedan como wrappers finos para no tener que tocar
  // cada punto de la UI que ya las llama como calcularSubtotal().
  // Suma de los precios tal como están en el catálogo (o editados).
  const brutoMemo = useMemo(() => {
    return carritoItemsValidos().reduce((total, item) => {
      const precioFinal = precioFinalItem(item);
      if (item.producto.pesable && item.peso) {
        return total + (precioFinal * item.peso);
      }
      return total + (precioFinal * item.cantidad);
    }, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carrito]);

  const ivaMemo = useMemo(() => {
    const { ivaHabilitado, porcentajeIVA, ivaIncluidoEnPrecio } = obtenerConfigIVA();
    if (!ivaHabilitado) return 0;

    // IVA incluido: el precio ya lo trae; se despeja de lo que se cobra.
    if (ivaIncluidoEnPrecio) {
      const cobradoConIVA = carritoItemsValidos().reduce((total, item) => {
        if (!productoLlevaIVA(item.producto)) return total;
        const precioFinal = precioFinalItem(item);
        return total + precioFinal * (item.producto.pesable && item.peso ? item.peso : item.cantidad);
      }, 0);
      return Math.round(cobradoConIVA * porcentajeIVA / (100 + porcentajeIVA) * 100) / 100;
    }

    const subtotalConIVA = carritoItemsValidos().reduce((total, item) => {
      if (!productoLlevaIVA(item.producto)) return total;
      if (item.producto.pesable && item.peso) {
        return total + (item.producto.precio * item.peso);
      }
      return total + (item.producto.precio * item.cantidad);
    }, 0);

    return subtotalConIVA * (porcentajeIVA / 100);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carrito]);

  // Con IVA incluido el subtotal es la base (precios menos el IVA de adentro),
  // así subtotal + IVA sigue siendo el total en todos los cálculos de abajo.
  const subtotalMemo = useMemo(
    () => (obtenerConfigIVA().ivaIncluidoEnPrecio ? brutoMemo - ivaMemo : brutoMemo),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [brutoMemo, ivaMemo],
  );
  const totalBaseMemo = useMemo(() => subtotalMemo + ivaMemo, [subtotalMemo, ivaMemo]);
  const propinaAplicada = useMemo(() => {
    if (!propinaActiva) return 0;
    if (propinaManual !== null) return Math.max(0, propinaManual);
    return Math.round(totalBaseMemo * (Math.max(0, Number(porcentajePropinaPredeterminado) || 0) / 100));
  }, [propinaActiva, propinaManual, porcentajePropinaPredeterminado, totalBaseMemo]);
  const totalMemo = useMemo(() => totalBaseMemo + propinaAplicada, [totalBaseMemo, propinaAplicada]);

  useEffect(() => {
    if (carrito.length === 0) setPropinaManual(null);
  }, [carrito.length]);

  // Calcular subtotal (sin IVA)
  const calcularSubtotal = () => subtotalMemo;

  // Calcular IVA - Solo de productos que aplican IVA
  const calcularIVA = () => ivaMemo;

  // Calcular total (subtotal + IVA)
  const calcularTotal = () => totalMemo;

  const calcularCambio = () => {
    const recibido = parseFloat(efectivoRecibido) || 0;
    const total = calcularTotal();
    return Math.max(0, recibido - total);
  };

  // Calcular utilidad neta de la venta
  const calcularUtilidadNeta = () => {
    return carritoItemsValidos().reduce((utilidad, item) => {
      const extraCosto = (item.modifiersSeleccionados || []).reduce((s, m) => s + (Number(m.costo) || 0), 0);
      const extraVenta = (item.modifiersSeleccionados || []).reduce((s, m) => s + (Number(m.precioVenta) || 0), 0);
      const costo = (item.producto.costo || 0) + extraCosto;
      const precioVenta = item.producto.precio + extraVenta;
      const cantidad = item.producto.pesable && item.peso ? item.peso : item.cantidad;
      return utilidad + ((precioVenta - costo) * cantidad);
    }, 0);
  };

  // Calcular tiempo transcurrido desde el inicio de sesión (en minutos)
  const calcularTiempoTrabajo = () => {
    return Math.floor((Date.now() - tiempoInicioSesion) / 60000); // Convertir a minutos
  };

  const getConfigFacturacion = () => {
    const config = leerConfigEmpresaCacheada();
    return {
      // «DIAN directo» no pasa por la prueba de conexión del proveedor externo
      // (que es la que prende esas dos banderas): con él elegido ya está activa.
      feActiva: modoFacturacionEfectivo(config) === 'dian_directo'
        || Boolean(config.facturacionElectronicaHabilitada && config.ecosistemaFacturacionActivo),
      endpointApiUrl: String(config.endpointApiUrl || '').trim(),
      apiKey: String(config.apiKey || '').trim(),
      apiSecret: String(config.apiSecret || '').trim(),
    };
  };

  const validarClienteFacturacion = () => {
    // DIAN directo: sin documento sale a consumidor final; con documento, el
    // nombre es lo único que la factura no puede llevar vacío.
    if (modoFacturacionEfectivo(leerConfigEmpresaCacheada()) === 'dian_directo') {
      if (clienteFE.nitCedula.trim() && !clienteFE.nombre.trim()) {
        toast.error('Escribe el nombre del cliente para la factura electrónica.');
        return false;
      }
      return true;
    }
    if (!clienteFE.nitCedula.trim() || !clienteFE.email.trim() || !clienteFE.direccion.trim()) {
      toast.error('Para facturación electrónica debes registrar NIT/Cédula, correo y dirección del cliente.');
      return false;
    }
    return true;
  };

  const procesarVenta = async (metodoPago: 'efectivo' | 'tarjeta' | 'transferencia' | 'nequi' | 'daviplata' | 'bancolombia' | 'bre_b' | 'rappi' | 'bonos' | 'fidelizacion') => {
    // 🛡️ Anti-doble-cobro: si ya hay una venta en curso, ignorar el clic repetido.
    // procesandoPagoRef es síncrono (a diferencia del state) por lo que bloquea
    // incluso el segundo clic disparado en el mismo tick antes del re-render.
    if (procesandoPagoRef.current) return;
    procesandoPagoRef.current = true;
    setProcesandoPago(true);

    // 🚀 Cede el hilo principal un tick antes de la validación/armado de la
    // venta (parseos de config, mapeo del carrito): así el navegador alcanza
    // a pintar el estado "procesando" / cierre del modal de método de pago
    // que se acaba de disparar en este mismo clic, en vez de que ese pintado
    // quede en cola detrás del cálculo síncrono. El candado de arriba ya
    // bloquea clics repetidos, así que ceder aquí no abre ventana de doble cobro.
    await new Promise(resolve => setTimeout(resolve, 0));

    try {
    // ✅ VALIDACIÓN CRÍTICA 1: Usuario autenticado
    if (!usuarioActual?.id) {
      toast.error('🔐 Sesión expirada - Por favor vuelve a hacer login');
      navigate('/login');
      return;
    }

    if (!usuarioActual?.nombreCompleto && !usuarioActual?.username) {
      toast.error('⚠️ Usuario no válido - Identidad desconocida');
      return;
    }

    // ✅ VALIDACIÓN CRÍTICA 2: Caja abierta (excepto admins)
    if (usuarioActual?.rol !== 'super_usuario') {
      const fechaOperativa = getFechaLocalISO();
      const sesionCajaCheck = cajaDiariaService.getSesionActiva(usuarioActual?.id, fechaOperativa);
      if (!sesionCajaCheck) {
        toast.error('💰 Debes abrir tu caja antes de realizar ventas');
        return;
      }
    }

    if (carrito.length === 0) {
      toast.error('El carrito está vacío');
      return;
    }

    const total = calcularTotal();
    // feActiva = el negocio tiene la facturación prendida Y el cajero dijo
    // «Sí» para esta venta.
    const feNegocio = getConfigFacturacion();
    const feConfig = { ...feNegocio, feActiva: feNegocio.feActiva && emitirFE };

    if (metodoPago === 'efectivo') {
      const recibido = parseFloat(efectivoRecibido) || 0;
      if (recibido < total) {
        toast.error('Efectivo insuficiente');
        return;
      }
    }

    // Validar pago con puntos de fidelización
    let puntosRequeridos = 0;
    if (metodoPago === 'fidelizacion') {
      if (!clienteFidelizacion) {
        toast.error('Selecciona un cliente de fidelización primero');
        return;
      }
      puntosRequeridos = Math.ceil(total / pesosXPunto);
      if (clienteFidelizacion.puntos < puntosRequeridos) {
        toast.error(
          `Puntos insuficientes — necesitas ${puntosRequeridos.toLocaleString('es-CO')} pts (disponibles: ${clienteFidelizacion.puntos.toLocaleString('es-CO')})`
        );
        return;
      }
    }

    if (feConfig.feActiva && !validarClienteFacturacion()) {
      return;
    }

    try {
      const fechaOperativa = getFechaLocalISO();
      const sesionCajaActiva = cajaDiariaService.getSesionActiva(usuarioActual?.id, fechaOperativa);
      const esAdmin = usuarioActual?.rol === 'super_usuario' || usuarioActual?.rol === 'tecnico'; // el técnico no maneja caja: no se le pide apertura
      const config: any = leerConfigEmpresaCacheada();
      // 🛡️ FIX: el número de factura salía SOLO de un contador en
      // localStorage, que puede desincronizarse de lo que realmente hay en
      // IndexedDB (backup/restore, migración de equipo, limpieza parcial).
      // Cuando eso pasa, la siguiente venta choca con un id ya existente y
      // se pierde en silencio. Se reconcilia con el máximo real guardado.
      const ultimaFacturaLS = parseInt(localStorage.getItem('pos-ultima-factura') || '0') || 0;
      let ultimoNumeroDB = 0;
      try { ultimoNumeroDB = await electronStore.getUltimoNumeroVenta(); } catch { /* usar solo localStorage si falla */ }
      const numeroFactura = Math.max(ultimaFacturaLS, ultimoNumeroDB) + 1;
      // Prefijo del negocio + letra de esta caja + consecutivo (FEA000123):
      // corto y sin repetirse entre cajas, ver numeracionCaja.ts.
      const numeroFacturaCompleto = armarNumeroFactura(numeroFactura, config.prefijoFactura);

      if (!sesionCajaActiva) {
        if (esAdmin) {
          toast.info('Venta procesada en modo Administrador (Sin apertura de caja activa).');
        } else if (!skipCajaCheckRef.current) {
          continuarSinCajaRef.current = () => { skipCajaCheckRef.current = true; procesarVenta(metodoPago); };
          setShowSinCajaModal(true);
          return;
        }
      }
      skipCajaCheckRef.current = false;

      const subtotal = calcularSubtotal();
      const iva = calcularIVA();
      const configIVA = obtenerConfigIVA();

      const venta = {
        numeroFactura: numeroFacturaCompleto,
        items: carrito.map(item => ({
          ...(function() {
            const cantidadVenta = item.producto.pesable ? (item.peso || 0) : item.cantidad;
            const precioFinal = precioFinalItem(item);
            return {
              id: item.producto.id,
              codigo: item.producto.codigo,
              nombre: item.producto.nombre,
              talla: item.producto.talla,
              color: item.producto.color,
              cantidad: cantidadVenta,
              precio: item.producto.precio,
              precioVenta: precioFinal,
              promocion: (() => { const pr = promoDeItem(item); return pr ? textoPromo(pr) : undefined; })(),
              precioCompra: item.producto.costo || 0,
              subtotal: precioFinal * cantidadVenta,
              categoria: item.producto.categoria,
              costo: (item.producto.costo || 0) + (item.modifiersSeleccionados || []).reduce((s, m) => s + (Number(m.costo) || 0), 0),
              productoTipo: item.producto.tipoInventario || 'directo',
              recipeId: item.producto.recipeId,
              comboComponents: item.producto.comboComponents,
              modifiers: (item.modifiersSeleccionados || []).map(mod => ({
                modifierOptionId: mod.modifierOptionId,
                nombre: mod.nombre,
                cantidad: 1,
                precioVenta: Number(mod.precioVenta || 0),
                costo: Number(mod.costo || 0),
                ingredientId: mod.ingredientId,
                consumoInventario: Number(mod.consumoInventario || 0),
                unidadInventario: mod.unidadInventario,
              })),
            };
          })(),
        })),
        subtotal: configIVA.ivaHabilitado ? subtotal : undefined,
        iva: configIVA.ivaHabilitado ? iva : undefined,
        porcentajeIVA: configIVA.ivaHabilitado ? configIVA.porcentajeIVA : undefined,
        descuento: carrito.reduce((s, item) => s + calcularDescuentoItem(item), 0),
        total,
        propina: propinaAplicada,
        porcentajePropinaSugerido: propinaActiva ? porcentajePropinaPredeterminado : 0,
        propinaModificada: propinaManual !== null,
        metodoPago,
        efectivoRecibido: metodoPago === 'efectivo' ? parseFloat(efectivoRecibido) : total,
        cambio: metodoPago === 'efectivo' ? calcularCambio() : 0,
        fecha: new Date().toISOString(),
        cliente: clienteFE,
        cajero: usuarioActual?.nombreCompleto || usuarioActual?.username || 'Cajero',
        facturacionElectronica: feConfig.feActiva,
        facturaEstado: feConfig.feActiva ? 'PENDIENTE_ENVIO' : 'NO_APLICA',
        mesa: mesasDisponibles.find(m => m.id === mesaActivaId)?.nombre || 'General',
        referencia_mesa: referenciaMesaTransfer ?? undefined,
        mesero: meseroDeMesaEnCobro(),
        ...ticketCompradorFactura(),
      };

      try {
        const validacionInventario = await electronStore.validarDisponibilidadVenta(venta.items as any);
        if (!validacionInventario.ok && validacionInventario.faltantes.length > 0) {
          const faltante = validacionInventario.faltantes[0];
          toast.warning(`Stock bajo: ${faltante.nombre} (disponible: ${faltante.disponible} ${faltante.unidad || ''})`, {
            description: 'La venta se registrará igualmente.',
          });
        }
      } catch { /* validación no crítica — continuar */ }

      try { localStorage.setItem('pos-ultima-factura', numeroFactura.toString()); } catch { /* storage lleno */ }

      let respuestaElectronica: any = null;
      let facturaEstado = venta.facturaEstado;

      // Este bloque es del stub de "proveedor externo" (webhook genérico) —
      // cuando el negocio eligió "DIAN directo" la emisión corre aparte, en
      // segundo plano y sin bloquear la venta (ver emitirFacturaDianDirecto
      // más abajo), así que aquí no debe intentar pegarle a un endpoint que
      // ni siquiera aplica en ese modo.
      if (feConfig.feActiva && modoFacturacionEfectivo(config) !== 'dian_directo') {
        const payloadElectronico = {
          documento: {
            numero: numeroFacturaCompleto,
            fecha: venta.fecha,
          },
          cliente: {
            nombre: clienteFE.nombre || 'Consumidor final',
            nitCedula: clienteFE.nitCedula,
            email: clienteFE.email,
            direccion: clienteFE.direccion,
          },
          totales: {
            subtotal: subtotal,
            iva,
            total,
            porcentajeIVA: configIVA.porcentajeIVA,
          },
          items: venta.items.map((it) => ({
            codigo: it.codigo,
            descripcion: it.nombre,
            cantidad: it.cantidad,
            precioUnitario: it.precio,
            subtotal: it.subtotal,
            iva: it.costo !== undefined && configIVA.ivaHabilitado ? Number((it.subtotal * (configIVA.porcentajeIVA / 100)).toFixed(2)) : 0,
            total: configIVA.ivaHabilitado ? Number((it.subtotal * (1 + configIVA.porcentajeIVA / 100)).toFixed(2)) : it.subtotal,
          })),
        };

        try {
          const feResponse = await fetch(feConfig.endpointApiUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${feConfig.apiKey}`,
              'x-api-key': feConfig.apiKey,
              'x-api-secret': feConfig.apiSecret,
            },
            body: JSON.stringify(payloadElectronico),
            // Evita que el punto de pago se congele si el proveedor de FE
            // no responde: sin esto, un endpoint caído podía dejar el
            // checkout colgado por decenas de segundos (timeout por defecto
            // del navegador) en vez de caer rápido a modo contingencia.
            signal: AbortSignal.timeout(15000),
          });

          if (!feResponse.ok) {
            throw new Error(`HTTP ${feResponse.status}`);
          }

          respuestaElectronica = await feResponse.json();
          facturaEstado = 'SINCRONIZADA';
        } catch (error) {
          facturaEstado = 'PENDIENTE_SINCRONIZAR';
          toast.error('Proveedor FE no responde. Se guarda como pendiente por sincronizar (contingencia).');
          console.error('Error FE proveedor:', error);
        }
      }

      // ✅ MOSTRAR ÉXITO Y LIMPIAR UI — siempre ocurre, independiente de persistencia
      toast.success('¡Venta procesada exitosamente!', {
        description: `Factura ${numeroFacturaCompleto} - Total: $${total.toLocaleString('es-CO')}`,
      });

      try {
        setVentaActual({
          ...venta,
          facturaEstado,
          folioElectronico: respuestaElectronica?.folio || respuestaElectronica?.folioFiscal || null,
          cufe: respuestaElectronica?.cufe || null,
          qrUrl: respuestaElectronica?.qrUrl || respuestaElectronica?.qr_url || null,
          contingencia: facturaEstado === 'PENDIENTE_SINCRONIZAR',
        });
        const conFE = feConfig.feActiva && modoFacturacionEfectivo(config) === 'dian_directo';
        setFeVisor(conFE ? { venta: numeroFacturaCompleto, estado: 'esperando' } : null);
        setTirillaSuelta(false);
        if (conFE) {
          // Con fila no se espera a la DIAN: a los 8 segundos se avisa que se
          // puede cerrar y seguir; la factura se sigue enviando sola por detrás
          // y aparece aquí (o en un aviso) apenas la DIAN la apruebe.
          window.setTimeout(() => {
            setFeVisor((f) => (f?.venta === numeroFacturaCompleto && f.estado === 'esperando'
              ? { ...f, estado: 'demorada', aviso: 'La DIAN está demorada. La factura se sigue enviando sola: puedes cerrar y seguir facturando. Cuando la apruebe aparece aquí o te aviso para imprimirla o enviarla al cliente.' }
              : f));
          }, 8000);
        }
        setFacturaDianVista(null);
        setCartaDianAbierta(false);
        setMostrarTicket(true);
      } catch { /* UI no crítica */ }
      setCarrito([]);
      try { guardarCarritoMesa(mesaActivaId, []); } catch { /* mesa no crítica */ }
      setEfectivoRecibido('');
      // Los datos del cliente eran de esta venta: la siguiente no los hereda.
      setClienteFE({ nombre: '', nitCedula: '', email: '', direccion: '' });
      setFacturaANombre(false);
      setDatosFacturaNombre({ nombre: '', documento: '', celular: '', correo: '', descripcion: '' });
      setEmitirFE(false);
      setClienteFERecordado(false);
      setTipoDocFE('13');
      setTelefonoFE('');
      setAvisoRetencionFE('');
      setRetencionesFE(retencionesIniciales());
      try { limpiarCuentaPanaderia(); } catch { /* panadería no crítica */ }
      try { if ((window as any).__eliminarFacturaActual) (window as any).__eliminarFacturaActual(); } catch {}
      setMostrarPago(false);
      // La ventana «Procesar Pago» se cierra con la venta hecha: si no, quedaba abierta
      // detrás de la factura (cobro en efectivo o bonos) y aparecía vacía al cerrarla.
      setShowPagoModal(false);
      setShowPagoConfig(false);

      // 🚀 FIX rendimiento (freeze de "Confirmar Pago"): ceder el hilo aquí
      // para que el navegador pinte el ticket de éxito ANTES de que corra
      // el descuento de inventario (que reescribe el catálogo completo en
      // localStorage y puede tardar varios segundos con catálogos grandes).
      // Sin este yield, React encola el render de éxito pero nunca llega a
      // pintarlo hasta que termina todo el trabajo síncrono de abajo — eso
      // es lo que se siente como "el sistema se congela al cobrar".
      await new Promise(resolve => setTimeout(resolve, 0));

      // 💾 PERSISTENCIA CRÍTICA — se espera porque de esto depende que la venta
      // realmente quede guardada; todo lo demás (estadísticas, LAN, webhooks,
      // fidelización, refresco de catálogo) es "best-effort" y antes se
      // esperaba igual con `await` en cadena, manteniendo el botón de pago
      // deshabilitado varios segundos de más después de que la venta ya
      // estaba guardada — la causa más probable de "el sistema se pone lento
      // al facturar". Ahora esos pasos corren en segundo plano sin bloquear.
      if (usuarioActual) {
        try {
          await electronStore.registrarVenta({
            id: numeroFacturaCompleto,
            numero: numeroFactura,
            numeroFactura: numeroFacturaCompleto,
            fecha: new Date().toISOString(),
            fechaOperativa,
            sesionCajaId: sesionCajaActiva?.id,
            items: venta.items,
            // 🛡️ FIX: aquí se guardaba `subtotal: total` (es decir, el total CON
            // IVA) y el IVA no se guardaba en absoluto. La tirilla que se
            // imprime en el momento de la venta sí mostraba el desglose (lo
            // tenía en memoria), pero cualquier REIMPRESIÓN posterior —desde
            // Ventas, desde Reportes, el PDF o el Excel— leía estos campos y
            // por eso salía sin línea de IVA y con "Subtotal" igual al total.
            // El export de Excel incluso rotula esa columna "Total sin IVA".
            subtotal: configIVA.ivaHabilitado ? subtotal : total,
            iva: configIVA.ivaHabilitado ? iva : 0,
            porcentajeIVA: configIVA.ivaHabilitado ? configIVA.porcentajeIVA : 0,
            descuento: carrito.reduce((s, item) => s + calcularDescuentoItem(item), 0),
            total,
            propina: propinaAplicada,
            porcentajePropinaSugerido: propinaActiva ? porcentajePropinaPredeterminado : 0,
            propinaModificada: propinaManual !== null,
            metodoPago,
            cajero: usuarioActual.nombreCompleto || usuarioActual.username || 'Cajero',
            cajeroId: usuarioActual.id || 'user-1',
            sincronizado: false,
            puntoVentaId: 'POS-001',
            tiendaId: tiendaActivaId,
            createdAt: Date.now(),
            syncStatus: 'pending',
            cliente: clienteFE.nombre || 'Consumidor final',
            facturaEstado,
            folioElectronico: respuestaElectronica?.folio || respuestaElectronica?.folioFiscal || null,
            cufe: respuestaElectronica?.cufe || null,
            qrUrl: respuestaElectronica?.qrUrl || respuestaElectronica?.qr_url || null,
            facturacionElectronica: feConfig.feActiva,
            mesa: mesasDisponibles.find(m => m.id === mesaActivaId)?.nombre || 'General',
            referencia_mesa: referenciaMesaTransfer ?? undefined,
        mesero: meseroDeMesaEnCobro(),
            ...datosCompradorFactura(),
          });
        } catch (persistError) {
          // 🚨 Esta venta ya se mostró como exitosa al cajero pero NO quedó guardada.
          // Debe quedar visible en la Caja Negra para poder auditar reclamos de "ventas perdidas".
          logger.critical(
            `Venta ${numeroFacturaCompleto} no se pudo persistir en la base de datos`,
            persistError as Error,
            { numeroFactura: numeroFacturaCompleto, total, metodoPago, cajero: usuarioActual.nombreCompleto || usuarioActual.username }
          );
        }
      }

      // 🚀 TAREAS EN SEGUNDO PLANO — no se esperan, para que el botón de pago
      // vuelva a habilitarse de inmediato y el cajero pueda cobrar la
      // siguiente venta sin esperar estadísticas, LAN, webhooks ni fidelización.
      (async () => {
        try {
          if (usuarioActual) {
            const utilidadNeta = calcularUtilidadNeta();
            const tiempoTrabajo = calcularTiempoTrabajo();

            try { await electronStore.calcularEstadisticasDelDia(); } catch { /* estadísticas no críticas */ }

            console.log(`💼 Cajero: ${usuarioActual.nombreCompleto || usuarioActual.username} | Tiempo: ${tiempoTrabajo} min | Utilidad: $${utilidadNeta.toLocaleString('es-CO')}`);

            emitLanEvent('VENTA_NUEVA', {
              total,
              metodoPago,
              cajero: usuarioActual.nombreCompleto || usuarioActual.username || 'Cajero',
              items: carrito.length,
              numeroFactura: numeroFacturaCompleto,
            });
          }

          // 🧾 DIAN directo: emitir factura electrónica (best-effort — nunca
          // bloquea la venta, ver emitirFacturaDian.ts). Solo corre cuando el
          // negocio eligió explícitamente "DIAN directo" en Configuración,
          // separado del stub de proveedor externo (feConfig.feActiva) que
          // ya se maneja arriba de forma síncrona.
          if (feConfig.feActiva && modoFacturacionEfectivo(config) === 'dian_directo') {
            const clienteIdVinculado = getLinkedClienteId();
            if (clienteFE.nitCedula.trim()) {
              const datosCliente = clienteParaGuardar(datosCobroFE);
              recordarClienteFactura(datosCliente);
              // Queda en Facturación › Clientes para todas las cajas (nuevo o completado).
              if (clienteIdVinculado) void registrarClienteDesdeCobro(clienteIdVinculado, datosCliente);
            }
            if (!clienteIdVinculado) {
              logger.warn(`[DIAN] ${numeroFacturaCompleto}: la caja no está vinculada a un negocio de la nube, no se emite`);
            }
            if (clienteIdVinculado) {
              emitirFacturaDianDirecto({
                clienteId: clienteIdVinculado,
                ventaReferencia: numeroFacturaCompleto,
                fecha: venta.fecha,
                adquirente: adquirenteDesdeCobro(datosCobroFE),
                items: venta.items.map((it) => {
                  // Solo los productos que llevan IVA (marcados «aplica IVA», o
                  // todos si así se configuró) llevan el impuesto: el mismo criterio con el que el POS calculó el total
                  // cobrado. Antes se le cargaba IVA a todos los ítems en el
                  // documento electrónico, aunque no se hubiera cobrado.
                  // Por el id, no por el código: servicios, manuales y combos
                  // comparten o no tienen código y salían sin IVA aunque el
                  // negocio cobre IVA a todos los productos.
                  const productoLinea = carrito.find((c) => String(c.producto.id) === String(it.id))?.producto;
                  const llevaIVA = productoLinea
                    ? productoLlevaIVA(productoLinea)
                    : obtenerConfigIVA().ivaHabilitado && obtenerConfigIVA().ivaTodosLosProductos;
                  const linea = { codigo: it.codigo, descripcion: it.nombre, cantidad: it.cantidad };
                  // IVA incluido: lo cobrado de la línea ya trae el impuesto.
                  if (llevaIVA && configIVA.ivaIncluidoEnPrecio) {
                    return lineaConIvaIncluido(linea, it.cantidad > 0 ? it.subtotal / it.cantidad : it.subtotal, configIVA.porcentajeIVA);
                  }
                  return {
                    ...linea,
                    precioUnitario: it.precioVenta,
                    subtotal: it.subtotal,
                    impuestos: llevaIVA
                      ? [{ codigo: '01' as const, porcentaje: configIVA.porcentajeIVA, valor: Number((it.subtotal * (configIVA.porcentajeIVA / 100)).toFixed(2)) }]
                      : undefined,
                  };
                }),
                subtotal: configIVA.ivaHabilitado ? subtotal : total,
                totalImpuestos: configIVA.ivaHabilitado ? iva : 0,
                total,
                pago: { metodo: metodoPago },
                retenciones: clienteFE.nitCedula.trim() ? retencionesParaEmitir(retencionesFE) : {},
              }).then(async (r) => {
                if (r.estado === 'accepted') {
                  // ⚡ La emisión ya trae el documento aprobado: no se vuelve a pedir a la nube.
                  const factura = r.factura ?? await obtenerFacturaPorVenta(clienteIdVinculado, numeroFacturaCompleto).catch(() => null);
                  const visor = feVisorRef.current;
                  if (factura && visor?.venta === numeroFacturaCompleto && (visor.estado === 'esperando' || visor.estado === 'demorada')) {
                    setFacturaDianVista(factura);
                    setFeVisor({ ...visor, estado: 'lista' });
                  } else if (factura?.id) {
                    // Llegó tarde: el cajero ya siguió. Se ofrece, no se impone.
                    const id = factura.id;
                    toast.success(`Factura ${r.numero} lista`, {
                      description: 'La DIAN la aprobó. Toca para imprimirla o enviarla al cliente.',
                      duration: 20000,
                      action: { label: 'Ver factura', onClick: () => { void verTirillaElectronica(id); } },
                    });
                  }
                  return;
                }
                const pendiente = r.estado === 'en_cola' || r.estado === 'contingency' || r.estado === 'sent';
                // Queda en el registro de la caja: el soporte remoto lo lee sin pedir fotos de la pantalla.
                logger.warn(`[DIAN] ${numeroFacturaCompleto}: ${r.estado}${r.numero ? ` ${r.numero}` : ''}`, { motivo: r.motivo || null });
                setFeVisor((f) => (f?.venta === numeroFacturaCompleto
                  ? {
                    ...f,
                    estado: pendiente ? 'demorada' : 'fallida',
                    aviso: pendiente
                      ? `Factura electrónica${r.numero ? ` ${r.numero}` : ''} en contingencia: la DIAN no respondió y se enviará sola apenas responda. Cuando quede aprobada te aviso para imprimirla o enviarla al cliente.`
                      : `La factura electrónica no salió: ${r.motivo || 'revisa Facturación'}. La venta sí quedó registrada.`,
                  }
                  : f));
                if (pendiente) {
                  toast.warning(`Factura electrónica${r.numero ? ` ${r.numero}` : ''} pendiente`, {
                    description: r.motivo || 'Se reintenta sola. Revísela en Facturación › Historial.',
                    duration: 10000,
                  });
                } else {
                  toast.error(`La factura electrónica de ${numeroFacturaCompleto} no salió`, {
                    description: r.motivo || 'Revise Configuración › Facturación electrónica.',
                    duration: 15000,
                  });
                }
              }).catch((e) => {
                logger.warn(`[DIAN] ${numeroFacturaCompleto}: error`, { motivo: (e as Error)?.message || String(e) });
                setFeVisor((f) => (f?.venta === numeroFacturaCompleto
                  ? { ...f, estado: 'fallida', aviso: `La factura electrónica no salió: ${(e as Error)?.message || 'revisa Facturación'}. La venta sí quedó registrada.` }
                  : f));
                toast.error('La factura electrónica no salió', { description: (e as Error)?.message, duration: 15000 });
              });
            } else {
              console.warn('[DIAN] Negocio no vinculado a la nube — no se puede emitir factura DIAN directa (necesita cliente_id de nuestra base de datos).');
              toast.error('La factura electrónica no salió', {
                description: 'Este computador no está vinculado a la nube del negocio.',
                duration: 15000,
              });
            }
          }

          // 🔔 NOTIFICACIONES AUTOMÁTICAS A INTEGRACIONES
          onVentaCompletada({
            total,
            metodoPago,
            productos: carrito.reduce((s, i) => s + i.cantidad, 0),
            cajero: usuarioActual?.nombreCompleto || usuarioActual?.username || 'Cajero',
          }).catch(() => {});

          // 🔐 SISTEMA ANTI-FRAUDE
          if (metodoPago === 'nequi' || metodoPago === 'daviplata' || metodoPago === 'transferencia' || metodoPago === 'bancolombia' || metodoPago === 'bre_b') {
            try {
              await antiFraudeService.registrarTransaccionPendiente(
                numeroFacturaCompleto,
                metodoPago as 'nequi' | 'daviplata' | 'transferencia' | 'bancolombia' | 'bre_b',
                total
              );
            } catch { /* anti-fraude no crítico */ }
          }

          // El cajón se abre en efectivo y también en los pagos por transferencia (Bre-B, Nequi…):
          // el cajero suele dar vuelto o guardar el comprobante.
          if (['efectivo', 'nequi', 'daviplata', 'transferencia', 'bancolombia', 'bre_b'].includes(metodoPago)) {
            try { openCashDrawer(); } catch { /* cajón no crítico */ }
          }

          try { await loadProductos(); } catch { /* refresco no crítico */ }
          try { triggerRefresh(); } catch { /* refresh no crítico */ }

          // ── Fidelización: acumular o redimir puntos ─────────────────────────────
          if (clienteFidelizacion) {
            try {
              if (metodoPago === 'fidelizacion') {
                await redimirPuntos(clienteFidelizacion.id, puntosRequeridos, numeroFacturaCompleto);
                toast.success(`${puntosRequeridos.toLocaleString('es-CO')} puntos redimidos`, {
                  description: clienteFidelizacion.nombre,
                  duration: 3000,
                });
              } else {
                const ganados = await acumularPuntos(clienteFidelizacion.id, total, numeroFacturaCompleto);
                if (ganados > 0) {
                  toast.success(`+${ganados} puntos acumulados`, {
                    description: `${clienteFidelizacion.nombre} · Nivel ${clienteFidelizacion.nivelFidelidad}`,
                    duration: 3000,
                  });
                }
              }
            } catch { /* fidelización no crítica */ }
            setClienteFidelizacion(null);
            setPuntosARedimirFidel(0);
          }
        } catch (bgError) {
          console.error('Error en tareas en segundo plano de procesarVenta:', bgError);
        }
      })();
    } catch (error) {
      // 🚨 Este catch interno cubre la lógica de persistencia/envío (más abajo).
      // Se relanza para que el catch exterior — que también cubre las
      // validaciones previas, ver más abajo — sea el único punto que decide
      // cómo informar al usuario y auditar el fallo.
      console.error('Error en la lógica interna de procesarVenta:', error);
      throw error;
    }
    } catch (error) {
      // 🚨 FIX: este bloque exterior antes NO tenía `catch`, solo `finally` —
      // cualquier error en las validaciones previas (sesión, caja, carrito
      // vacío, facturación electrónica, cálculo del carrito, etc.) se
      // propagaba sin capturar y el botón "Confirmar Pago" simplemente no
      // hacía nada, sin toast ni registro. Esto es lo más probable detrás de
      // "el sistema no deja registrar ventas" en instalaciones con datos más
      // variados que la máquina de pruebas. Ahora todo error de
      // procesarVenta queda visible al cajero y auditado en la Caja Negra.
      console.error('Error inesperado en procesarVenta:', error);
      toast.error('No se pudo procesar la venta. Intenta de nuevo; si el problema persiste, contacta a soporte.');
      logger.critical(
        'Error inesperado (no manejado previamente) en procesarVenta()',
        error as Error,
        { usuario: usuarioActual?.nombreCompleto || usuarioActual?.username }
      );
    } finally {
      procesandoPagoRef.current = false;
      setProcesandoPago(false);
    }
  };

  // Función para procesar pago mixto
  const handlePagoMixto = async (detalles: any[]) => {
    // 🛡️ Anti-doble-cobro: mismo mecanismo que procesarVenta().
    if (procesandoPagoRef.current) return;
    procesandoPagoRef.current = true;
    setProcesandoPago(true);

    // 🚀 Ver comentario equivalente en procesarVenta(): cede el hilo un tick
    // antes del cálculo síncrono para no bloquear el pintado del cierre del
    // modal de pago mixto.
    await new Promise(resolve => setTimeout(resolve, 0));

    if (carrito.length === 0) {
      toast.error('El carrito está vacío');
      procesandoPagoRef.current = false;
      setProcesandoPago(false);
      return;
    }

    try {
      // 🚨 FIX: calcularTotal() antes se ejecutaba ANTES de este `try` — si un
      // item corrupto del carrito lo hacía lanzar, procesandoPagoRef quedaba
      // en `true` para siempre (el finally nunca se alcanzaba) y el checkout
      // se congelaba de forma permanente hasta reiniciar la app.
      const total = calcularTotal();
      const fechaOperativa = getFechaLocalISO();
      const sesionCajaActiva = cajaDiariaService.getSesionActiva(usuarioActual?.id, fechaOperativa);
      const esAdmin = usuarioActual?.rol === 'super_usuario' || usuarioActual?.rol === 'tecnico'; // el técnico no maneja caja: no se le pide apertura
      // 🚨 FIX: usaba la clave legacy 'pos-config-empresa' — el resto de la app
      // (incluida procesarVenta) usa 'codec_pos_config' como fuente única de
      // verdad, así que el prefijo de factura configurado nunca se aplicaba aquí.
      const config: any = leerConfigEmpresaCacheada();
      // 🛡️ FIX: ver comentario equivalente en procesarVenta() — se reconcilia
      // el contador local con el máximo real en IndexedDB para evitar
      // colisiones de número de factura que pierden la venta en silencio.
      const ultimaFacturaLS = parseInt(localStorage.getItem('pos-ultima-factura') || '0') || 0;
      let ultimoNumeroDB = 0;
      try { ultimoNumeroDB = await electronStore.getUltimoNumeroVenta(); } catch { /* usar solo localStorage si falla */ }
      const numeroFactura = Math.max(ultimaFacturaLS, ultimoNumeroDB) + 1;
      // Prefijo del negocio + letra de esta caja + consecutivo (FEA000123):
      // corto y sin repetirse entre cajas, ver numeracionCaja.ts.
      const numeroFacturaCompleto = armarNumeroFactura(numeroFactura, config.prefijoFactura);

      if (!sesionCajaActiva) {
        if (esAdmin) {
          toast.info('Pago mixto procesado en modo Administrador (Sin apertura de caja activa).');
        } else if (!skipCajaCheckRef.current) {
          continuarSinCajaRef.current = () => { skipCajaCheckRef.current = true; handlePagoMixto(detalles); };
          setShowSinCajaModal(true);
          return;
        }
      }
      skipCajaCheckRef.current = false;

      const subtotal = calcularSubtotal();
      const iva = calcularIVA();
      const configIVA = obtenerConfigIVA();

      const venta = {
        numeroFactura: numeroFacturaCompleto,
        items: carrito.map(item => ({
          ...(function() {
            const cantidadVenta = item.producto.pesable ? (item.peso || 0) : item.cantidad;
            const precioFinal = precioFinalItem(item);
            return {
              id: item.producto.id,
              codigo: item.producto.codigo,
              nombre: item.producto.nombre,
              talla: item.producto.talla,
              color: item.producto.color,
              cantidad: cantidadVenta,
              precio: item.producto.precio,
              precioVenta: precioFinal,
              promocion: (() => { const pr = promoDeItem(item); return pr ? textoPromo(pr) : undefined; })(),
              precioCompra: item.producto.costo || 0,
              subtotal: precioFinal * cantidadVenta,
              categoria: item.producto.categoria,
              costo: (item.producto.costo || 0) + (item.modifiersSeleccionados || []).reduce((s, m) => s + (Number(m.costo) || 0), 0),
              productoTipo: item.producto.tipoInventario || 'directo',
              recipeId: item.producto.recipeId,
              comboComponents: item.producto.comboComponents,
              modifiers: (item.modifiersSeleccionados || []).map(mod => ({
                modifierOptionId: mod.modifierOptionId,
                nombre: mod.nombre,
                cantidad: 1,
                precioVenta: Number(mod.precioVenta || 0),
                costo: Number(mod.costo || 0),
                ingredientId: mod.ingredientId,
                consumoInventario: Number(mod.consumoInventario || 0),
                unidadInventario: mod.unidadInventario,
              })),
            };
          })(),
        })),
        subtotal: configIVA.ivaHabilitado ? subtotal : undefined,
        iva: configIVA.ivaHabilitado ? iva : undefined,
        porcentajeIVA: configIVA.ivaHabilitado ? configIVA.porcentajeIVA : undefined,
        descuento: carrito.reduce((s, item) => s + calcularDescuentoItem(item), 0),
        total,
        propina: propinaAplicada,
        porcentajePropinaSugerido: propinaActiva ? porcentajePropinaPredeterminado : 0,
        propinaModificada: propinaManual !== null,
        metodoPago: 'mixto' as any,
        pagoMixtoDetalles: detalles,
        fecha: new Date().toISOString(),
        cajero: usuarioActual?.nombreCompleto || usuarioActual?.username || 'Cajero',
        mesa: mesasDisponibles.find(m => m.id === mesaActivaId)?.nombre || 'General',
        referencia_mesa: referenciaMesaTransfer ?? undefined,
        mesero: meseroDeMesaEnCobro(),
        ...ticketCompradorFactura(),
      };

      try {
        const validacionInventario = await electronStore.validarDisponibilidadVenta(venta.items as any);
        if (!validacionInventario.ok && validacionInventario.faltantes.length > 0) {
          const faltante = validacionInventario.faltantes[0];
          toast.warning(`Stock bajo: ${faltante.nombre} (disponible: ${faltante.disponible} ${faltante.unidad || ''})`, {
            description: 'La venta se registrará igualmente.',
          });
        }
      } catch { /* validación no crítica — continuar */ }

      try { localStorage.setItem('pos-ultima-factura', numeroFactura.toString()); } catch { /* storage lleno */ }

      // ✅ MOSTRAR ÉXITO Y LIMPIAR UI — siempre ocurre, independiente de persistencia
      toast.success('¡Venta con Pago Mixto procesada exitosamente!', {
        description: `Factura ${numeroFacturaCompleto} - Total: $${total.toLocaleString('es-CO')}`,
      });

      try { setVentaActual(venta); setMostrarTicket(true); } catch { /* UI no crítica */ }
      setPagoMixtoTotal(0);
      setShowPagoModal(false);
      try { if ((window as any).__eliminarFacturaActual) (window as any).__eliminarFacturaActual(); } catch {}
      setCarrito([]);
      try { guardarCarritoMesa(mesaActivaId, []); } catch { /* mesa no crítica */ }
      setEfectivoRecibido('');
      // Los datos del cliente eran de esta venta: la siguiente no los hereda.
      setClienteFE({ nombre: '', nitCedula: '', email: '', direccion: '' });
      setFacturaANombre(false);
      setDatosFacturaNombre({ nombre: '', documento: '', celular: '', correo: '', descripcion: '' });
      setEmitirFE(false);
      setClienteFERecordado(false);
      setTipoDocFE('13');
      setTelefonoFE('');
      setAvisoRetencionFE('');
      setRetencionesFE(retencionesIniciales());
      try { limpiarCuentaPanaderia(); } catch { /* panadería no crítica */ }
      setMostrarPago(false);

      // 🚀 FIX rendimiento: ver comentario equivalente en procesarVenta() —
      // cede el hilo para pintar el ticket de éxito antes del descuento de
      // inventario síncrono.
      await new Promise(resolve => setTimeout(resolve, 0));

      // 💾 PERSISTENCIA CRÍTICA — ver comentario equivalente en procesarVenta().
      const pagoMixtoObj: any = {};
      detalles.forEach((detalle: any) => { pagoMixtoObj[detalle.metodo] = detalle.monto; });

      if (usuarioActual) {
        try {
          await electronStore.registrarVenta({
            id: numeroFacturaCompleto,
            numero: numeroFactura,
            numeroFactura: numeroFacturaCompleto,
            fecha: new Date().toISOString(),
            fechaOperativa,
            sesionCajaId: sesionCajaActiva?.id,
            items: venta.items,
            // 🛡️ FIX: ver comentario equivalente en procesarVenta() — se
            // persiste la base gravable y el IVA para que la reimpresión y los
            // exportes muestren el mismo desglose que la tirilla original.
            subtotal: configIVA.ivaHabilitado ? subtotal : total,
            iva: configIVA.ivaHabilitado ? iva : 0,
            porcentajeIVA: configIVA.ivaHabilitado ? configIVA.porcentajeIVA : 0,
            descuento: carrito.reduce((s, item) => s + calcularDescuentoItem(item), 0),
            total,
            propina: propinaAplicada,
            porcentajePropinaSugerido: propinaActiva ? porcentajePropinaPredeterminado : 0,
            propinaModificada: propinaManual !== null,
            metodoPago: 'mixto',
            pagoMixto: pagoMixtoObj,
            cajero: usuarioActual.nombreCompleto || usuarioActual.username || 'Cajero',
            cajeroId: usuarioActual.id || 'user-1',
            sincronizado: false,
            puntoVentaId: 'POS-001',
            tiendaId: tiendaActivaId,
            createdAt: Date.now(),
            syncStatus: 'pending',
            mesa: mesasDisponibles.find(m => m.id === mesaActivaId)?.nombre || 'General',
            referencia_mesa: referenciaMesaTransfer ?? undefined,
        mesero: meseroDeMesaEnCobro(),
            ...datosCompradorFactura(),
          });
        } catch (persistError) {
          // 🚨 Ver comentario equivalente en procesarVenta(): venta mostrada como exitosa
          // pero no persistida — debe quedar registrada en la Caja Negra.
          logger.critical(
            `Venta mixta ${numeroFacturaCompleto} no se pudo persistir en la base de datos`,
            persistError as Error,
            { numeroFactura: numeroFacturaCompleto, total, metodoPago: 'mixto', cajero: usuarioActual.nombreCompleto || usuarioActual.username }
          );
        }
      }

      // 🚀 TAREAS EN SEGUNDO PLANO — ver comentario equivalente en procesarVenta().
      (async () => {
        try {
          if (usuarioActual) {
            const utilidadNeta = calcularUtilidadNeta();
            const tiempoTrabajo = calcularTiempoTrabajo();

            try { await electronStore.calcularEstadisticasDelDia(); } catch { /* estadísticas no críticas */ }

            console.log(`💼 Cajero: ${usuarioActual.nombreCompleto || usuarioActual.username} | Tiempo: ${tiempoTrabajo} min | Utilidad: $${utilidadNeta.toLocaleString('es-CO')}`);

            emitLanEvent('VENTA_NUEVA', {
              total,
              metodoPago: 'mixto',
              cajero: usuarioActual.nombreCompleto || usuarioActual.username || 'Cajero',
              items: carrito.length,
              numeroFactura: numeroFacturaCompleto,
            });
          }

          // 🔐 SISTEMA ANTI-FRAUDE
          for (const detalle of detalles) {
            if (detalle.metodo === 'nequi' || detalle.metodo === 'daviplata' || detalle.metodo === 'transferencia') {
              try {
                await antiFraudeService.registrarTransaccionPendiente(
                  numeroFacturaCompleto,
                  detalle.metodo as 'nequi' | 'daviplata' | 'transferencia',
                  detalle.monto
                );
              } catch { /* anti-fraude no crítico */ }
            }
          }

          const tieneEfectivo = detalles.some(d => d.metodo === 'efectivo');
          if (tieneEfectivo) { try { openCashDrawer(); } catch { /* cajón no crítico */ } }

          try { await loadProductos(); } catch { /* refresco no crítico */ }
          try { triggerRefresh(); } catch { /* refresh no crítico */ }
        } catch (bgError) {
          console.error('Error en tareas en segundo plano de handlePagoMixto:', bgError);
        }
      })();
    } catch (error) {
      console.error('Error inesperado en handlePagoMixto:', error);
      toast.error('No se pudo procesar el pago mixto. Intenta de nuevo; si el problema persiste, contacta a soporte.');
      logger.critical(
        'Error inesperado (no manejado previamente) en handlePagoMixto()',
        error as Error,
        { usuario: usuarioActual?.nombreCompleto || usuarioActual?.username }
      );
    } finally {
      procesandoPagoRef.current = false;
      setProcesandoPago(false);
    }
  };

  // Venta a Cartera (crédito a cliente) — mismo patrón que handlePagoMixto:
  // función propia en vez de reusar procesarVenta(), porque necesita datos
  // extra (cliente, abono inicial, días de crédito) que no aplican a los
  // demás métodos de pago.
  const handleVentaCartera = async (datosCartera: DatosVentaCartera) => {
    if (procesandoPagoRef.current) return;
    procesandoPagoRef.current = true;
    setProcesandoPago(true);

    if (carrito.length === 0) {
      toast.error('El carrito está vacío');
      procesandoPagoRef.current = false;
      setProcesandoPago(false);
      return;
    }

    try {
      const total = calcularTotal();
      const fechaOperativa = getFechaLocalISO();
      const sesionCajaActiva = cajaDiariaService.getSesionActiva(usuarioActual?.id, fechaOperativa);
      const esAdmin = usuarioActual?.rol === 'super_usuario' || usuarioActual?.rol === 'tecnico'; // el técnico no maneja caja: no se le pide apertura
      const config: any = leerConfigEmpresaCacheada();
      const ultimaFacturaLS = parseInt(localStorage.getItem('pos-ultima-factura') || '0') || 0;
      let ultimoNumeroDB = 0;
      try { ultimoNumeroDB = await electronStore.getUltimoNumeroVenta(); } catch { /* usar solo localStorage si falla */ }
      const numeroFactura = Math.max(ultimaFacturaLS, ultimoNumeroDB) + 1;
      // Prefijo del negocio + letra de esta caja + consecutivo (FEA000123):
      // corto y sin repetirse entre cajas, ver numeracionCaja.ts.
      const numeroFacturaCompleto = armarNumeroFactura(numeroFactura, config.prefijoFactura);

      if (!sesionCajaActiva) {
        if (esAdmin) {
          toast.info('Venta a Cartera procesada en modo Administrador (Sin apertura de caja activa).');
        } else if (!skipCajaCheckRef.current) {
          continuarSinCajaRef.current = () => { skipCajaCheckRef.current = true; handleVentaCartera(datosCartera); };
          setShowSinCajaModal(true);
          return;
        }
      }
      skipCajaCheckRef.current = false;

      const subtotal = calcularSubtotal();
      const iva = calcularIVA();
      const configIVA = obtenerConfigIVA();

      const itemsVenta = carrito.map(item => ({
        ...(function() {
          const cantidadVenta = item.producto.pesable ? (item.peso || 0) : item.cantidad;
          const precioFinal = precioFinalItem(item);
          return {
            id: item.producto.id,
            codigo: item.producto.codigo,
            nombre: item.producto.nombre,
            talla: item.producto.talla,
            color: item.producto.color,
            cantidad: cantidadVenta,
            precio: item.producto.precio,
            precioVenta: precioFinal,
            promocion: (() => { const pr = promoDeItem(item); return pr ? textoPromo(pr) : undefined; })(),
            precioCompra: item.producto.costo || 0,
            subtotal: precioFinal * cantidadVenta,
            categoria: item.producto.categoria,
            costo: (item.producto.costo || 0) + (item.modifiersSeleccionados || []).reduce((s, m) => s + (Number(m.costo) || 0), 0),
            productoTipo: item.producto.tipoInventario || 'directo',
            recipeId: item.producto.recipeId,
            comboComponents: item.producto.comboComponents,
            modifiers: (item.modifiersSeleccionados || []).map(mod => ({
              modifierOptionId: mod.modifierOptionId,
              nombre: mod.nombre,
              cantidad: 1,
              precioVenta: Number(mod.precioVenta || 0),
              costo: Number(mod.costo || 0),
              ingredientId: mod.ingredientId,
              consumoInventario: Number(mod.consumoInventario || 0),
              unidadInventario: mod.unidadInventario,
            })),
          };
        })(),
      }));

      try {
        const validacionInventario = await electronStore.validarDisponibilidadVenta(itemsVenta as any);
        if (!validacionInventario.ok && validacionInventario.faltantes.length > 0) {
          const faltante = validacionInventario.faltantes[0];
          toast.warning(`Stock bajo: ${faltante.nombre} (disponible: ${faltante.disponible} ${faltante.unidad || ''})`, {
            description: 'La venta se registrará igualmente.',
          });
        }
      } catch { /* validación no crítica — continuar */ }

      try { localStorage.setItem('pos-ultima-factura', numeroFactura.toString()); } catch { /* storage lleno */ }

      const fechaVencimientoCartera = new Date();
      fechaVencimientoCartera.setDate(fechaVencimientoCartera.getDate() + datosCartera.diasCredito);
      const carteraCuentaId = `CART-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      const saldoPendiente = Math.max(0, total - datosCartera.montoAbonoInicial);

      toast.success('¡Venta a Cartera registrada!', {
        description: `Factura ${numeroFacturaCompleto} - Saldo pendiente: $${saldoPendiente.toLocaleString('es-CO')}`,
      });

      const ventaParaTicket = {
        numeroFactura: numeroFacturaCompleto,
        items: itemsVenta,
        subtotal: configIVA.ivaHabilitado ? subtotal : undefined,
        iva: configIVA.ivaHabilitado ? iva : undefined,
        porcentajeIVA: configIVA.ivaHabilitado ? configIVA.porcentajeIVA : undefined,
        descuento: carrito.reduce((s, item) => s + calcularDescuentoItem(item), 0),
        total,
        propina: propinaAplicada,
        porcentajePropinaSugerido: propinaActiva ? porcentajePropinaPredeterminado : 0,
        propinaModificada: propinaManual !== null,
        metodoPago: 'cartera' as any,
        fecha: new Date().toISOString(),
        cliente: datosCartera.clienteNombre,
        cajero: usuarioActual?.nombreCompleto || usuarioActual?.username || 'Cajero',
        mesa: mesasDisponibles.find(m => m.id === mesaActivaId)?.nombre || 'General',
        referencia_mesa: referenciaMesaTransfer ?? undefined,
        mesero: meseroDeMesaEnCobro(),
        ...ticketCompradorFactura(),
      };

      try { setVentaActual(ventaParaTicket); setMostrarTicket(true); } catch { /* UI no crítica */ }
      setShowVentaCarteraModal(false);
      setCarrito([]);
      try { guardarCarritoMesa(mesaActivaId, []); } catch { /* mesa no crítica */ }
      setEfectivoRecibido('');
      // Los datos del cliente eran de esta venta: la siguiente no los hereda.
      setClienteFE({ nombre: '', nitCedula: '', email: '', direccion: '' });
      setFacturaANombre(false);
      setDatosFacturaNombre({ nombre: '', documento: '', celular: '', correo: '', descripcion: '' });
      setEmitirFE(false);
      setClienteFERecordado(false);
      setTipoDocFE('13');
      setTelefonoFE('');
      setAvisoRetencionFE('');
      setRetencionesFE(retencionesIniciales());
      try { limpiarCuentaPanaderia(); } catch { /* panadería no crítica */ }
      try { if ((window as any).__eliminarFacturaActual) (window as any).__eliminarFacturaActual(); } catch {}
      setMostrarPago(false);
      // La ventana «Procesar Pago» se cierra con la venta hecha: si no, quedaba abierta
      // detrás de la factura (cobro en efectivo o bonos) y aparecía vacía al cerrarla.
      setShowPagoModal(false);
      setShowPagoConfig(false);

      // 🚀 FIX rendimiento (freeze de "Confirmar Pago"): ceder el hilo aquí
      // para que el navegador pinte el ticket de éxito ANTES de que corra
      // el descuento de inventario (que reescribe el catálogo completo en
      // localStorage y puede tardar varios segundos con catálogos grandes).
      // Sin este yield, React encola el render de éxito pero nunca llega a
      // pintarlo hasta que termina todo el trabajo síncrono de abajo — eso
      // es lo que se siente como "el sistema se congela al cobrar".
      await new Promise(resolve => setTimeout(resolve, 0));

      // 💾 PERSISTENCIA CRÍTICA — ver comentario equivalente en procesarVenta().
      if (usuarioActual) {
        try {
          await electronStore.registrarVenta({
            id: numeroFacturaCompleto,
            numero: numeroFactura,
            numeroFactura: numeroFacturaCompleto,
            fecha: new Date().toISOString(),
            fechaOperativa,
            sesionCajaId: sesionCajaActiva?.id,
            items: itemsVenta,
            subtotal: configIVA.ivaHabilitado ? subtotal : total,
            iva: configIVA.ivaHabilitado ? iva : 0,
            porcentajeIVA: configIVA.ivaHabilitado ? configIVA.porcentajeIVA : 0,
            descuento: carrito.reduce((s, item) => s + calcularDescuentoItem(item), 0),
            total,
            propina: propinaAplicada,
            porcentajePropinaSugerido: propinaActiva ? porcentajePropinaPredeterminado : 0,
            propinaModificada: propinaManual !== null,
            metodoPago: 'cartera',
            cajero: usuarioActual.nombreCompleto || usuarioActual.username || 'Cajero',
            cajeroId: usuarioActual.id || 'user-1',
            sincronizado: false,
            puntoVentaId: 'POS-001',
            tiendaId: tiendaActivaId,
            createdAt: Date.now(),
            syncStatus: 'pending',
            cliente: datosCartera.clienteNombre,
            clienteId: datosCartera.clienteId,
            carteraCuentaId,
            carteraSaldoPendiente: saldoPendiente,
            carteraFechaVencimiento: fechaVencimientoCartera.toISOString(),
            mesa: mesasDisponibles.find(m => m.id === mesaActivaId)?.nombre || 'General',
            referencia_mesa: referenciaMesaTransfer ?? undefined,
        mesero: meseroDeMesaEnCobro(),
            ...datosCompradorFactura(),
          });

          // La cuenta de cartera es lo que hace cobrable el saldo — si esto
          // falla, la venta ya quedó guardada pero SIN forma de cobrarla
          // después, así que se marca como crítico igual que un fallo de
          // persistencia de la venta misma.
          try {
            await crearCuentaCartera({
              id: carteraCuentaId,
              ventaId: numeroFacturaCompleto,
              numeroFactura: numeroFacturaCompleto,
              clienteId: datosCartera.clienteId,
              clienteNombre: datosCartera.clienteNombre,
              clienteTelefono: datosCartera.clienteTelefono,
              clienteDocumento: datosCartera.clienteDocumento,
              total,
              abonoInicial: datosCartera.montoAbonoInicial,
              metodoAbonoInicial: datosCartera.metodoAbonoInicial,
              diasCredito: datosCartera.diasCredito,
              sesionCajaId: sesionCajaActiva?.id,
              usuarioCreador: usuarioActual.nombreCompleto || usuarioActual.username || 'Cajero',
            });
          } catch (carteraError) {
            logger.critical(
              `Venta ${numeroFacturaCompleto} se guardó pero la cuenta de Cartera no se pudo crear`,
              carteraError as Error,
              { numeroFactura: numeroFacturaCompleto, cliente: datosCartera.clienteNombre, total, saldoPendiente }
            );
            toast.error('La venta se guardó pero hubo un error creando la cuenta de cartera — repórtalo a soporte.');
          }
        } catch (persistError) {
          logger.critical(
            `Venta a Cartera ${numeroFacturaCompleto} no se pudo persistir en la base de datos`,
            persistError as Error,
            { numeroFactura: numeroFacturaCompleto, total, metodoPago: 'cartera', cajero: usuarioActual.nombreCompleto || usuarioActual.username }
          );
        }
      }

      // 🚀 TAREAS EN SEGUNDO PLANO — ver comentario equivalente en procesarVenta().
      (async () => {
        try {
          if (usuarioActual) {
            try { await electronStore.calcularEstadisticasDelDia(); } catch { /* estadísticas no críticas */ }
            emitLanEvent('VENTA_NUEVA', {
              total,
              metodoPago: 'cartera',
              cajero: usuarioActual.nombreCompleto || usuarioActual.username || 'Cajero',
              items: carrito.length,
              numeroFactura: numeroFacturaCompleto,
            });
          }
          try { await loadProductos(); } catch { /* refresco no crítico */ }
          try { triggerRefresh(); } catch { /* refresh no crítico */ }
        } catch (bgError) {
          console.error('Error en tareas en segundo plano de handleVentaCartera:', bgError);
        }
      })();
    } catch (error) {
      console.error('Error inesperado en handleVentaCartera:', error);
      toast.error('No se pudo procesar la venta a cartera. Intenta de nuevo; si el problema persiste, contacta a soporte.');
      logger.critical(
        'Error inesperado (no manejado previamente) en handleVentaCartera()',
        error as Error,
        { usuario: usuarioActual?.nombreCompleto || usuarioActual?.username }
      );
    } finally {
      procesandoPagoRef.current = false;
      setProcesandoPago(false);
    }
  };

  // 🚀 FIX rendimiento: 'productosFiltrados' se calculaba filtrando TODO el
  // catálogo (hasta 20,000 productos) en cada render, pero no se usaba en
  // ningún lugar del componente (confirmado por búsqueda completa) — trabajo
  // puro desperdiciado en cada tecla/click. Eliminado.

  const esTiendaRopa = tipoNegocio === 'ropa';
  const boutiqueProducts = useMemo(() => productos.filter(producto => !producto.esComboOnces).map((producto) => ({
    ...producto,
    // Compatibilidad con inventarios donde la talla vino incluida en el nombre.
    talla: producto.talla || (producto.nombre.match(/\b(XXXL|XXL|XL|XS|S|M|L)\b/i)?.[1]?.toUpperCase() || undefined),
  })) as BoutiqueProduct[], [productos]);
  const cambiarVarianteCarrito = useCallback((nuevaVariante: BoutiqueProduct, qty: number) => {
    if (boutiqueEditingProductoId === null) {
      // Nuevo producto elegido desde el catálogo boutique (no edición de una
      // línea existente) — se agrega con la cantidad elegida en el modal.
      agregarAlCarritoDirecto(nuevaVariante as Producto, undefined, qty);
      return;
    }
    // 🐛 FIX: `boutiqueEditingProductoId` (antes un índice crudo) identifica la
    // línea del carrito por `producto.id`, no por posición — una mutación
    // concurrente del carrito (escaneo, báscula) ya no apunta a la línea
    // equivocada. El resultado se calcula contra el `carrito` actual (no un
    // updater funcional) para poder decidir de forma determinista qué toast
    // mostrar, sin arriesgar un "Variante actualizada" falso cuando no hubo
    // ningún cambio real.
    const editingIndex = carrito.findIndex(item => item.producto.id === boutiqueEditingProductoId);
    const actualItem = editingIndex >= 0 ? carrito[editingIndex] : undefined;
    setBoutiqueEditingProductoId(null);
    if (!actualItem || actualItem.producto.id === nuevaVariante.id) return;

    const cantidadPermitida = Math.min(actualItem.cantidad, Math.max(1, Number(nuevaVariante.stock) || 0));
    const destinoIndex = carrito.findIndex((item, index) => index !== editingIndex && item.producto.id === nuevaVariante.id);
    if (destinoIndex >= 0) {
      const destino = carrito[destinoIndex];
      const capacidad = Math.max(0, Number(nuevaVariante.stock) - destino.cantidad);
      if (capacidad < cantidadPermitida) {
        toast.error('No hay stock suficiente para mover toda la cantidad a esa variante');
        return;
      }
      const movida = cantidadPermitida;
      setCarrito(carrito.filter((_, index) => index !== editingIndex).map((item, index) =>
        index === (destinoIndex > editingIndex ? destinoIndex - 1 : destinoIndex)
          ? { ...item, cantidad: item.cantidad + movida }
          : item
      ));
    } else {
      setCarrito(carrito.map((item, index) => index === editingIndex ? { ...item, producto: nuevaVariante as Producto, cantidad: cantidadPermitida } : item));
    }
    toast.success('Variante actualizada');
  }, [boutiqueEditingProductoId, carrito, agregarAlCarritoDirecto]);

  const total = calcularTotal();

  // 🛍️ Datos para el modo fácil de la tienda (mismo carrito y mismo cobro).
  const productosModoFacil = useMemo(
    () => (modoFacilTienda ? productos.filter((x: any) => x && x.activo !== false && String(x.nombre || '').trim()) : []),
    [modoFacilTienda, productos],
  );
  const carritoModoFacil = modoFacilTienda
    ? carrito.map((it) => {
      const precioLinea = precioFinalItem(it);
      const unidades = it.peso ? it.peso : it.cantidad;
      const promo = promoDeItem(it);
      const ahorro = promo ? Math.max(0, (precioCatalogoConMods(it) - precioLinea) * unidades) : 0;
      return {
        producto: it.producto, cantidad: it.cantidad, subtotal: precioLinea * unidades,
        promo: promo ? textoPromo(promo) : undefined, ahorro: ahorro > 0 ? Math.round(ahorro) : undefined,
      };
    })
    : [];
  const ventanaDeCajaAbierta = showPagoModal || !!metodoPagoSimple || mostrarTicket || showModifiersModal
    || showFidelBusqueda || showVerificacionPagoModal || showPagoConfig || showProductoManualModal;

  return (
    <div className={`h-screen flex flex-col ${esTiendaRopa ? 'boutique-pos-mode' : ''}`}>
      {modoFacilTienda && (
        <ModoFacilTienda
          productos={productosModoFacil as any}
          carrito={carritoModoFacil as any}
          total={total}
          historial={historialVentasRef.current}
          puedeVender={(x: any) => Number(x.stock) > 0 || permiteVenderSinStock(x)}
          onAgregar={(x: any) => { anotarElegido(x.id); agregarAlCarrito(x as Producto); }}
          onMas={aumentarCantidad}
          onMenos={disminuirCantidad}
          onQuitar={eliminarDelCarrito}
          onCobrar={() => { setMetodoPagoSimple(null); setShowPagoModal(true); }}
          onSalir={() => cambiarModoFacilTienda(false)}
          oscuro={darkMode}
          oculto={ventanaDeCajaAbierta}
          nombreTienda={tiendaActual?.nombre}
        />
      )}
      <AvisoPagoPorRegistrar className="fixed top-14 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-xl" />
      {/* Barra de Periféricos Compacta con Logo */}
      <div className={`px-3 py-2 border-b flex-shrink-0 ${
        darkMode ? 'bg-slate-800/30 border-slate-700' : 'bg-gray-50/50 border-gray-200'
      }`}>
        <div className="flex items-center gap-1.5 flex-wrap">
          {/* Logo de la Empresa — marco 3D sutil */}
          <div className={`flex items-center gap-3 pr-4 mr-3 border-r ${
            darkMode ? 'border-slate-700' : 'border-gray-300'
          }`}>
            <div className="relative h-12 w-12 flex-shrink-0">
              {/* Capa de profundidad (sombra desplazada) */}
              <div
                className={`absolute inset-0 rounded-lg ${darkMode ? 'bg-black/50' : 'bg-gray-400/40'}`}
                style={{ transform: 'translate(2px, 2.5px)', borderRadius: 10 }}
              />
              {/* Superficie principal */}
              <div
                className="relative h-full w-full rounded-lg overflow-hidden flex items-center justify-center"
                style={{
                  background: darkMode
                    ? 'linear-gradient(145deg, #334155 0%, #1e293b 100%)'
                    : 'linear-gradient(145deg, #ffffff 0%, #e2e8f0 100%)',
                  boxShadow: darkMode
                    ? '2px 2px 5px rgba(0,0,0,0.55), -1px -1px 3px rgba(255,255,255,0.06), inset 0 1px 0 rgba(255,255,255,0.08)'
                    : '2px 2px 5px rgba(0,0,0,0.18), -1px -1px 3px rgba(255,255,255,0.95), inset 0 1px 0 rgba(255,255,255,0.9)',
                }}
              >
                {/* Reflejo superior (vidrio) */}
                <div
                  className="absolute inset-x-0 top-0 h-2/5 pointer-events-none rounded-t-lg"
                  style={{ background: darkMode ? 'rgba(255,255,255,0.07)' : 'rgba(255,255,255,0.75)' }}
                />
                <img
                  src={logoEmpresa || '/logo.png'}
                  alt={nombreComercial || 'Logo empresa'}
                  className="h-full w-full object-contain p-1 relative z-10"
                  onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                />
              </div>
            </div>
            {nombreComercial && (
              <span className={`text-base font-bold hidden lg:inline max-w-[160px] truncate ${
                darkMode ? 'text-white' : 'text-gray-900'
              }`}>
                {nombreComercial}
              </span>
            )}
            {esTiendaRopa && (
              <div className="hidden items-center gap-1.5 rounded-full border border-blue-300 bg-blue-50 px-3 py-1 text-[10px] font-black tracking-wide text-blue-700 shadow-sm lg:flex dark:border-blue-700 dark:bg-blue-950/40 dark:text-blue-200">
                <Sparkles className="h-3.5 w-3.5 text-emerald-500" /> MODO ROPA
              </div>
            )}
          </div>
          
          <Button
            size="sm"
            variant={bascula.conectado ? 'default' : 'outline'}
            onClick={bascula.conectado ? bascula.desconectarBascula : bascula.conectarBascula}
            className={`rounded-lg text-[10px] h-7 px-2 transition-colors ${bascula.conectado ? 'bg-emerald-600 hover:bg-emerald-700 border-emerald-600 text-white' : ''}`}
          >
            <Scale className="w-3 h-3 mr-1" />
            {bascula.conectado ? <PesoEnVivo /> : 'Báscula'}
          </Button>

          <Button
            size="sm"
            variant={impresora.conectado ? 'default' : 'outline'}
            onClick={impresora.conectado ? impresora.desconectarImpresora : impresora.conectarImpresora}
            className={`rounded-lg text-[10px] h-7 px-2 transition-colors ${impresora.conectado ? 'bg-emerald-600 hover:bg-emerald-700 border-emerald-600 text-white' : ''}`}
          >
            <Printer className="w-3 h-3 mr-1" />
            Impresora
          </Button>

          <Button
            size="sm"
            variant={cajon.conectado ? 'default' : 'outline'}
            onClick={cajon.abrirCajon}
            disabled={!impresora.conectado}
            className={`rounded-lg text-[10px] h-7 px-2 transition-colors ${cajon.conectado ? 'bg-emerald-600 hover:bg-emerald-700 border-emerald-600 text-white' : ''}`}
            title={!impresora.conectado ? 'Conecta la impresora primero' : 'Abrir cajón monedero'}
          >
            <Vault className="w-3 h-3 mr-1" />
            Cajón
          </Button>

          <Button
            size="sm"
            variant={displayCliente.conectado ? 'default' : 'outline'}
            onClick={displayCliente.conectarDisplay}
            className={`rounded-lg text-[10px] h-7 px-2 transition-colors ${displayCliente.conectado ? 'bg-emerald-600 hover:bg-emerald-700 border-emerald-600 text-white' : ''}`}
          >
            <Monitor className="w-3 h-3 mr-1" />
            Display
          </Button>

          <Button
            size="sm"
            variant="outline"
            onClick={() => setShowModalQRTienda(true)}
            className="rounded-lg text-[10px] h-7 px-2 border-violet-400 text-violet-600 hover:bg-violet-50 hover:border-violet-500 dark:border-violet-600 dark:text-violet-400 dark:hover:bg-violet-900/30"
            title={`Generar QR de conexión de "${tiendaActual?.nombre || 'Tienda Principal'}"`}
          >
            <QrCode className="w-3 h-3 mr-1" />
            QR
          </Button>

          <Button
            size="sm"
            onClick={() => cambiarModoFacilTienda(true)}
            className="rounded-lg text-[10px] h-7 px-2 bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-700 hover:to-fuchsia-700 text-white border-0"
            title="Pantalla completa con imágenes y botones grandes para vender más rápido"
          >
            <ShoppingBag className="w-3 h-3 mr-1" />
            Modo fácil
          </Button>

          <Button
            size="sm"
            variant="outline"
            onClick={() => { setCarritosRecientes(listarCarritosRecientes()); setShowCarritosRecientes(true); }}
            className="rounded-lg text-[10px] h-7 px-2"
            title="Recuperar un carrito que se haya borrado sin querer"
          >
            <History className="w-3 h-3 mr-1" />
            Carritos
          </Button>

          <Button
            size="sm"
            variant="outline"
            onClick={() => setShowZoomPanel(true)}
            className={`rounded-lg text-[10px] h-7 px-2 transition-colors border-violet-400 text-violet-600 hover:bg-violet-50 hover:border-violet-500 ${darkMode ? 'border-violet-600 text-violet-400 hover:bg-violet-900/30' : ''}`}
            title="Ajustar escala de pantalla"
          >
            <ScanEye className="w-3 h-3 mr-1" />
            {Math.round(uiScale * 100)}%
          </Button>

          {bascula.conectado && (
            <Button
              size="sm"
              variant="outline"
              onClick={bascula.tarar}
              className="rounded-lg text-[10px] h-7 px-2"
            >
              Tarar
            </Button>
          )}

          <div className="ml-auto flex items-center gap-1.5">
            <SyncStatusIndicator />
            
            <div className={`flex items-center gap-1 px-2 py-0.5 rounded-md ${
              darkMode ? 'bg-slate-700/50 text-gray-400' : 'bg-white text-gray-500'
            } text-[10px]`}>
              <Barcode className="w-3 h-3" />
              Scanner
            </div>
          </div>
        </div>
      </div>

      {/* CONTENEDOR CON SCROLL GENERAL */}
      <div className="flex-1 overflow-y-auto">
        <div className="flex min-h-full">
          {/* Panel Izquierdo - CARRITO DE COMPRAS */}
          <div className={`w-2/5 p-6 border-r flex flex-col ${
            darkMode ? 'border-slate-700' : 'border-gray-200'
          }`}>
            {/* Header del Carrito */}
            <div className="mb-4 flex-shrink-0">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-12 h-12 bg-gradient-to-br from-emerald-500 to-emerald-600 rounded-2xl flex items-center justify-center shadow-lg">
                  <ShoppingBag className="w-6 h-6 text-white" />
                </div>
                <div className="flex-1">
                  <h2 className={`text-2xl font-bold ${darkMode ? 'text-white' : 'text-gray-900'}`}>
                    Productos en Carrito
                  </h2>
                  <p className={`text-sm ${darkMode ? 'text-gray-400' : 'text-gray-600'}`}>
                    {carrito.length} {carrito.length === 1 ? 'producto' : 'productos'}
                  </p>
                </div>
              </div>

              {/* 🆕 BOTONES DE FACTURAS INLINE */}
              <div className="mb-3">
                <MultiFacturasInline
                  carritoActual={carrito}
                  searchTermActual={searchTerm}
                  onRestaurarFactura={onRestaurarFacturaEstable}
                  onLimpiarCarrito={onLimpiarCarritoEstable}
                  carritosMesas={carritosMesas}
                  onAbrirCarritoMesa={abrirCarritoMesa}
                />
              </div>
            </div>

            {/* Lista de Productos en Carrito - EXPANDIDA */}
            <div className="flex-1 overflow-y-auto">
              <AnimatePresence>
                {carrito.length === 0 ? (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="h-full flex flex-col items-center justify-center py-12"
                  >
                    <ShoppingBag className={`w-24 h-24 mb-4 ${darkMode ? 'text-slate-700' : 'text-gray-300'}`} />
                    <h3 className={`text-xl font-bold mb-2 ${darkMode ? 'text-gray-500' : 'text-gray-400'}`}>
                      Carrito vacío
                    </h3>
                    <p className={`text-sm ${darkMode ? 'text-gray-600' : 'text-gray-500'}`}>
                      Escanea productos para comenzar
                    </p>
                  </motion.div>
                ) : (
                  <div className="space-y-2 pb-2">
                    {carrito.map((item, index) => {
                      const precioCatalogo = precioCatalogoConMods(item);
                      const precioLinea = precioFinalItem(item);
                      const promoLinea = promoDeItem(item);
                      const ahorroLinea = promoLinea ? calcularDescuentoItem(item) : 0;
                      const subtotal = item.peso
                        ? precioLinea * item.peso
                        : precioLinea * item.cantidad;

                      return (
                        <motion.div
                          // 🚀 FIX rendimiento: la key incluía `index` — al agregar/quitar
                          // un producto que no fuera el último, TODOS los ítems posteriores
                          // cambiaban de key y Framer Motion los trataba como elementos
                          // nuevos, reanimando el carrito COMPLETO en cada acción. Cada
                          // producto solo puede tener una línea en el carrito (agregarAlCarrito*
                          // y agregarProductoPesable siempre mezclan por producto.id antes de
                          // insertar una línea nueva), así que `producto.id` ya es único aquí.
                          // Una pesada con precio cambiado va en su propia línea: misma id de producto.
                          key={item.precioEditado != null && item.peso ? `${item.producto.id}-p${index}` : item.producto.id}
                          initial={{ opacity: 0, x: -20 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: -20 }}
                          className={`border-2 rounded-2xl p-3 ${
                            darkMode 
                              ? 'bg-slate-800/50 border-slate-700' 
                              : 'bg-white border-gray-200'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex-1 min-w-0">
                              <h4 className={`font-bold text-sm mb-1 truncate ${
                                darkMode ? 'text-white' : 'text-gray-900'
                              }`}>
                                {item.producto.nombre}
                              </h4>
                              <p className={`text-xs mb-2 ${darkMode ? 'text-gray-400' : 'text-gray-600'}`}>
                                {item.producto.codigo}
                              </p>
                              {esTiendaRopa && (item.producto.talla || item.producto.color) && (
                                <button
                                  type="button"
                                  onClick={() => setBoutiqueEditingProductoId(item.producto.id)}
                                  className={`mb-2 flex flex-wrap items-center gap-1.5 rounded-lg border px-2 py-1 text-[10px] font-bold transition hover:border-[#b9537d] hover:bg-[#f9e8ef] ${darkMode ? 'border-fuchsia-400/25 bg-fuchsia-500/10 text-fuchsia-200 hover:bg-fuchsia-500/20' : 'border-[#ead1dc] bg-[#fff8fa] text-[#7b3657]'}`}
                                  title="Cambiar talla o color"
                                >
                                  {item.producto.talla && <span className="rounded bg-[#7c3b5c] px-1.5 py-0.5 text-white">{item.producto.talla}</span>}
                                  {item.producto.color && <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full border border-black/15" style={{ backgroundColor: colorDePrenda(item.producto.color) }} />{item.producto.color}</span>}
                                  <span className="ml-0.5 text-[#b04f78]">Cambiar</span>
                                </button>
                              )}
                              
                              {item.peso ? (
                                <div className="flex items-center gap-2">
                                  <Scale className="w-4 h-4 text-blue-500" />
                                  <span className={`text-sm font-semibold ${darkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                                    {formatoPeso(item.peso)} × {(promoLinea || (item.precioEditado != null && item.precioEditado !== precioCatalogo)) && <span className="line-through opacity-60 mr-1">${precioCatalogo.toLocaleString('es-CO')}</span>}${precioLinea.toLocaleString('es-CO')}/kg
                                  </span>
                                  {puedeCambiarPrecioPeso && (
                                    editandoTotalPeso?.index === index ? (
                                      <input
                                        autoFocus
                                        inputMode="numeric"
                                        value={editandoTotalPeso.valor ? Number(editandoTotalPeso.valor).toLocaleString('es-CO') : ''}
                                        onChange={(e) => setEditandoTotalPeso({ index, valor: e.target.value.replace(/\D/g, '') })}
                                        onFocus={(e) => e.target.select()}
                                        onBlur={() => guardarTotalPeso(index)}
                                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); guardarTotalPeso(index); } if (e.key === 'Escape') setEditandoTotalPeso(null); }}
                                        title="Total de esta pesada"
                                        className="w-24 text-sm font-bold bg-transparent border-2 border-amber-500 rounded-lg px-1.5 py-0.5 focus:outline-none"
                                      />
                                    ) : (
                                      <button type="button"
                                        onClick={() => setEditandoTotalPeso({ index, valor: String(Math.round(precioLinea * (item.peso || 0))) })}
                                        className="text-xs font-bold text-amber-600 underline">
                                        Cambiar precio
                                      </button>
                                    )
                                  )}
                                </div>
                              ) : (
                                <div className="flex items-center gap-2">
                                  <div className="flex items-center gap-1">
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() => {
                                        if (item.cantidad > 1) {
                                          setCarrito(carrito.map((c, i) => 
                                            i === index ? { ...c, cantidad: c.cantidad - 1 } : c
                                          ));
                                        }
                                      }}
                                      className={`w-7 h-7 p-0 rounded-lg ${
                                        darkMode ? 'border-slate-600' : ''
                                      }`}
                                    >
                                      <Minus className="w-3 h-3" />
                                    </Button>
                                    
                                    <input
                                      type="text"
                                      inputMode="numeric"
                                      value={item.cantidad}
                                      onChange={(e) => {
                                        const soloDigitos = e.target.value.replace(/[^0-9]/g, '');
                                        const valor = soloDigitos === '' ? 0 : parseInt(soloDigitos, 10);
                                        setCarrito(carrito.map((c, i) =>
                                          i === index ? { ...c, cantidad: valor } : c
                                        ));
                                      }}
                                      onBlur={() => {
                                        const maxima = permiteVenderSinStock(item.producto) ? Infinity : item.producto.stock;
                                        const corregida = Math.max(1, Math.min(item.cantidad, maxima));
                                        if (item.cantidad > maxima) toast.error('Stock insuficiente');
                                        if (corregida !== item.cantidad) {
                                          setCarrito(carrito.map((c, i) =>
                                            i === index ? { ...c, cantidad: corregida } : c
                                          ));
                                        }
                                      }}
                                      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                                      onFocus={(e) => e.target.select()}
                                      className={`w-14 text-center font-bold bg-transparent border rounded-lg py-1 focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                                        darkMode ? 'text-white border-slate-600' : 'text-gray-900 border-gray-300'
                                      }`}
                                    />

                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() => {
                                        if (item.cantidad < item.producto.stock || permiteVenderSinStock(item.producto)) {
                                          setCarrito(carrito.map((c, i) =>
                                            i === index ? { ...c, cantidad: c.cantidad + 1 } : c
                                          ));
                                        } else {
                                          toast.error('Stock insuficiente');
                                        }
                                      }}
                                      className={`w-7 h-7 p-0 rounded-lg ${
                                        darkMode ? 'border-slate-600' : ''
                                      }`}
                                    >
                                      <Plus className="w-3 h-3" />
                                    </Button>
                                  </div>
                                  
                                  {permitirModificarPrecio ? (
                                    <div className="flex items-center gap-1.5">
                                      {item.precioEditado != null && item.precioEditado !== precioCatalogo && (
                                        <span className={`text-xs line-through ${darkMode ? 'text-gray-500' : 'text-gray-400'}`}>
                                          ${precioCatalogo.toLocaleString('es-CO')}
                                        </span>
                                      )}
                                      <span className={darkMode ? 'text-gray-400' : 'text-gray-600'}>×</span>
                                      <input
                                        type="number"
                                        min={0}
                                        value={item.precioEditado ?? precioCatalogo}
                                        onChange={(e) => {
                                          const valor = e.target.value === '' ? 0 : Number(e.target.value);
                                          setCarrito(carrito.map((c, i) => i === index ? {
                                            ...c,
                                            precioEditado: valor === precioCatalogo ? undefined : Math.max(0, valor),
                                          } : c));
                                        }}
                                        onFocus={(e) => e.target.select()}
                                        title="Modificar precio manualmente"
                                        className={`w-24 text-sm font-semibold bg-transparent border rounded-lg px-1.5 py-0.5 focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                                          item.precioEditado != null && item.precioEditado !== precioCatalogo
                                            ? 'border-amber-500 text-amber-500'
                                            : darkMode ? 'border-slate-600 text-gray-300' : 'border-gray-300 text-gray-600'
                                        }`}
                                      />
                                    </div>
                                  ) : (
                                    <span className={`text-sm ${darkMode ? 'text-gray-400' : 'text-gray-600'}`}>
                                      {promoLinea && <span className="line-through opacity-60 mr-1">${precioCatalogo.toLocaleString('es-CO')}</span>}
                                      × ${precioLinea.toLocaleString('es-CO')}
                                    </span>
                                  )}
                                </div>
                              )}

                              {promoLinea && (
                                <div className={`mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${darkMode ? 'bg-emerald-500/15 text-emerald-300' : 'bg-emerald-50 text-emerald-700'}`}>
                                  <Tag className="w-3 h-3" /> Promo {textoPromo(promoLinea)} · ahorra ${ahorroLinea.toLocaleString('es-CO')}
                                </div>
                              )}
                              {(item.modifiersSeleccionados || []).length > 0 && (
                                <div className={`mt-1 text-[11px] ${darkMode ? 'text-amber-300' : 'text-amber-700'}`}>
                                  + {item.modifiersSeleccionados?.map(m => m.nombre).join(', ')}
                                </div>
                              )}
                            </div>

                            <div className="flex flex-col items-end gap-2">
                              <p className="text-lg font-black bg-gradient-to-r from-emerald-500 to-emerald-600 bg-clip-text text-transparent whitespace-nowrap">
                                ${subtotal.toLocaleString('es-CO')}
                              </p>
                              
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setCarrito(carrito.filter((_, i) => i !== index));
                                  toast.success('Producto eliminado del carrito');
                                }}
                                className={`w-8 h-8 p-0 rounded-lg ${
                                  darkMode 
                                    ? 'border-red-500/50 text-red-400 hover:bg-red-500/20' 
                                    : 'border-red-300 text-red-500 hover:bg-red-50'
                                }`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </Button>
                            </div>
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>
                )}
              </AnimatePresence>
            </div>

            {/* Botón Limpiar Carrito - 16px de margen */}
            {carrito.length > 0 && (
              <Button
                variant="outline"
                onClick={() => {
                  // Vaciar es a propósito: la cuenta de la mesa también se libera en la
                  // nube y se marca como cambio de esta caja, para que la recuperación
                  // automática (useSyncModulosNube › pullCuentas) no la vuelva a traer.
                  // Cobro de una sola persona de una cuenta dividida: vaciar el carrito
                  // solo cancela ese cobro; la mesa queda igual, con lo de todos.
                  if (localStorage.getItem('codecpos_cobro_parcial')) {
                    localStorage.removeItem('codecpos_cobro_parcial');
                    localStorage.removeItem('codecpos_volver_a_division');
                    localStorage.removeItem('codecpos_panaderia_origen');
                    localStorage.removeItem('codecpos_referencia_mesa');
                    setCarrito([]);
                    toast.success('Cobro de la persona cancelado; la mesa sigue igual');
                    return;
                  }
                  const origen = localStorage.getItem('codecpos_panaderia_origen')
                    || (mesaActivaId && mesaActivaId !== 'general' ? mesaActivaId : null);
                  if (origen) {
                    localStorage.setItem('codecpos_panaderia_origen', origen);
                    limpiarCuentaPanaderia();
                  }
                  setCarrito([]);
                  toast.success('Carrito limpiado');
                }}
                className={`w-full rounded-xl h-10 flex-shrink-0 mt-4 mb-6 ${
                  darkMode 
                    ? 'border-red-500/50 text-red-400 hover:bg-red-500/20' 
                    : 'border-red-300 text-red-500 hover:bg-red-50'
                }`}
              >
                <Trash2 className="w-4 h-4 mr-2" />
                Limpiar Todo el Carrito
              </Button>
            )}
          </div>

          {/* Panel Derecho - RESUMEN Y COBRO */}
          <div className={`w-3/5 flex flex-col p-6 ${
            darkMode ? 'bg-gradient-to-br from-slate-900 to-slate-800' : 'bg-gradient-to-br from-gray-50 to-white'
          }`}>
            {/* Scanner Manual con Buscador Inteligente */}
            <Card className={`backdrop-blur-xl border mb-3 flex-shrink-0 relative z-50 ${
              darkMode ? 'bg-gradient-to-br from-blue-500/10 to-blue-600/10 border-blue-500/30' : 'bg-blue-50 border-blue-200'
            } rounded-2xl`}>
              <CardContent className="p-2.5">
                <div className="flex items-center gap-2 mb-2">
                  <div className="w-7 h-7 bg-gradient-to-br from-blue-500 to-blue-600 rounded-lg flex items-center justify-center">
                    <Search className="w-4 h-4 text-white" />
                  </div>
                  <div>
                    <h3 className={`text-sm font-bold ${darkMode ? 'text-white' : 'text-gray-900'}`}>
                      Buscador Inteligente de Productos
                    </h3>
                    <p className={`text-[10px] ${darkMode ? 'text-gray-400' : 'text-gray-600'}`}>
                      Escribe código de barras o nombre del producto
                    </p>
                  </div>
                </div>
                {recientesActivo && productosRecientes.length > 0 && (
                  <div className="flex items-center gap-1.5 mb-2 overflow-x-auto [scrollbar-width:none]">
                    <span className={`text-[10px] font-bold uppercase tracking-wide shrink-0 ${darkMode ? 'text-gray-500' : 'text-gray-400'}`}>Recientes</span>
                    {productosRecientes.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => { if (p.pesable) setProductoPesable(p); else agregarAlCarrito(p); }}
                        className={`shrink-0 h-8 px-3 rounded-full text-xs font-bold border transition-colors max-w-[180px] truncate ${
                          darkMode ? 'bg-slate-800 border-slate-600 text-gray-200 hover:bg-slate-700' : 'bg-amber-50 border-amber-200 text-amber-900 hover:bg-amber-100'
                        }`}
                        title={`${p.nombre} · $${Number(p.precio || 0).toLocaleString('es-CO')}`}
                      >
                        {p.nombre}
                      </button>
                    ))}
                  </div>
                )}
                <div className="relative">
                  <div className="flex items-center gap-2">
                    <Input
                      ref={barcodeInputRef}
                      value={codigoBarras}
                      onChange={(e) => handleBuscarProducto(e.target.value)}
                      onFocus={mostrarMasVendidos}
                      onClick={mostrarMasVendidos}
                      onKeyDown={(e) => {
                        // Flechas para elegir la sugerencia y Enter para agregarla. Con un
                        // código escrito y la primera marcada, Enter sigue buscando el código
                        // (lector de barras y clientes de fidelización).
                        const hayLista = showSugerencias && productosSugeridos.length > 0;
                        if (e.key === 'Enter' && hayLista && sugerenciaActiva >= 0 && (sugerenciasPopulares || sugerenciaActiva > 0)) {
                          e.preventDefault();
                          const elegido = productosSugeridos[sugerenciaActiva];
                          if (elegido) seleccionarProductoSugerido(elegido);
                        } else if (e.key === 'Enter' && codigoBarras.trim()) {
                          buscarYAgregarProducto(codigoBarras);
                        } else if (e.key === 'Escape') {
                          setShowSugerencias(false);
                          setCodigoBarras('');
                          setSugerenciaActiva(-1);
                        } else if (e.key === 'ArrowDown' && productosSugeridos.length > 0) {
                          e.preventDefault();
                          setShowSugerencias(true);
                          setSugerenciaActiva((i) => Math.min(productosSugeridos.length - 1, i + 1));
                        } else if (e.key === 'ArrowUp' && productosSugeridos.length > 0) {
                          e.preventDefault();
                          setSugerenciaActiva((i) => Math.max(0, i - 1));
                        }
                      }}
                      placeholder="Busca por código, nombre o categoría..."
                      className={`rounded-xl text-base h-10 ${
                        darkMode ? 'bg-slate-800 border-slate-600 text-white placeholder:text-gray-500' : 'bg-white placeholder:text-gray-400'
                      }`}
                    />
                    <Button
                      type="button"
                      onClick={() => setShowProductoManualModal(true)}
                      className={`h-10 px-3 rounded-xl font-bold text-sm whitespace-nowrap ${
                        darkMode
                          ? 'bg-gradient-to-r from-emerald-500 to-emerald-600 text-white hover:from-emerald-600 hover:to-emerald-700'
                          : 'bg-gradient-to-r from-emerald-500 to-emerald-600 text-white hover:from-emerald-600 hover:to-emerald-700'
                      }`}
                    >
                      + Manual
                    </Button>
                  </div>
                  
                  {/* Dropdown de Sugerencias */}
                  <AnimatePresence>
                    {showSugerencias && productosSugeridos.length > 0 && (
                      <motion.div
                        ref={sugerenciasRef}
                        initial={{ opacity: 0, y: -10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -10 }}
                        className={`absolute top-full left-0 right-0 mt-1.5 rounded-xl border shadow-xl z-[100] max-h-[300px] overflow-y-auto ${
                          darkMode 
                            ? 'bg-slate-800 border-slate-600' 
                            : 'bg-white border-gray-200'
                        }`}
                      >
                        <div className={`p-1.5 border-b sticky top-0 ${
                          darkMode ? 'bg-slate-800 border-slate-700' : 'bg-gray-50 border-gray-200'
                        }`}>
                          <p className={`text-[10px] font-semibold px-2 py-0.5 ${
                            darkMode ? 'text-gray-400' : 'text-gray-600'
                          }`}>
                            {sugerenciasPopulares
                              ? 'Lo más vendido a esta hora · usa ↑ ↓ y Enter'
                              : `${productosSugeridos.length} ${productosSugeridos.length === 1 ? 'resultado' : 'resultados'}, lo más vendido primero · usa ↑ ↓ y Enter`}
                          </p>
                        </div>
                        
                        <div className="p-1 space-y-0.5">
                          {productosSugeridos.map((producto, indiceSugerencia) => (
                            <motion.button
                              key={producto.id}
                              ref={indiceSugerencia === sugerenciaActiva ? (el: HTMLButtonElement | null) => el?.scrollIntoView({ block: 'nearest' }) : undefined}
                              onMouseEnter={() => setSugerenciaActiva(indiceSugerencia)}
                              initial={{ opacity: 0, x: -10 }}
                              animate={{ opacity: 1, x: 0 }}
                              // 🚀 FIX rendimiento: el delay escalonado por índice hacía que,
                              // al escribir rápido en el buscador, cada tecla re-disparara una
                              // "cascada" de animación en los resultados nuevos — se sentía
                              // como parpadeo. Se quita el escalonado, no la animación en sí.
                              onClick={() => seleccionarProductoSugerido(producto)}
                              className={`w-full text-left p-2 rounded-lg transition-all border ${indiceSugerencia === sugerenciaActiva ? (darkMode ? 'bg-blue-500/20 border-blue-500/50' : 'bg-blue-50 border-blue-200') : 'border-transparent'}`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-1.5 mb-0.5">
                                    {producto.pesable && (
                                      <Scale className="w-3 h-3 text-blue-500 flex-shrink-0" />
                                    )}
                                    <h4 className={`font-bold text-xs truncate ${
                                      darkMode ? 'text-white' : 'text-gray-900'
                                    }`}>
                                      {producto.nombre}
                                    </h4>
                                  </div>
                                  <div className="flex items-center gap-1.5">
                                    <p className={`text-[10px] font-mono ${
                                      darkMode ? 'text-gray-400' : 'text-gray-600'
                                    }`}>
                                      {producto.codigo}
                                    </p>
                                    <span className={`text-[9px] px-1.5 py-0.5 rounded-full ${
                                      producto.stock > 10 
                                        ? darkMode ? 'bg-green-500/20 text-green-400' : 'bg-green-100 text-green-700'
                                        : producto.stock > 0
                                          ? darkMode ? 'bg-yellow-500/20 text-yellow-400' : 'bg-yellow-100 text-yellow-700'
                                          : darkMode ? 'bg-red-500/20 text-red-400' : 'bg-red-100 text-red-700'
                                    }`}>
                                      Stock: {producto.stock}
                                    </span>
                                  </div>
                                </div>
                                <div className="text-right flex-shrink-0">
                                  <p className="text-sm font-black bg-gradient-to-r from-emerald-500 to-emerald-600 bg-clip-text text-transparent">
                                    ${producto.precio.toLocaleString('es-CO')}
                                  </p>
                                  {producto.pesable && (
                                    <p className={`text-[9px] ${darkMode ? 'text-gray-500' : 'text-gray-500'}`}>
                                      por kg
                                    </p>
                                  )}
                                </div>
                              </div>
                            </motion.button>
                          ))}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </CardContent>
            </Card>

            {esTiendaRopa && (
              <BoutiqueCatalog
                products={boutiqueProducts}
                darkMode={darkMode}
                openFor={boutiqueEditingProductoId === null ? null : carrito.find(i => i.producto.id === boutiqueEditingProductoId)?.producto ?? null}
                onCloseVariantRequest={() => setBoutiqueEditingProductoId(null)}
                onSelect={cambiarVarianteCarrito}
              />
            )}

            {/* DISPLAY GIGANTE DEL TOTAL - FIJO Y SIEMPRE VISIBLE */}
            <div className="flex-shrink-0 flex flex-col items-center justify-center relative z-0 py-6">
              <motion.div
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className="text-center mb-6"
              >
                <p className={`text-2xl font-semibold mb-4 ${
                  darkMode ? 'text-gray-400' : 'text-gray-600'
                }`}>
                  TOTAL A PAGAR
                </p>

                {/* Mostrar desglose SOLO cuando IVA esté activado */}
                {carrito.length > 0 && obtenerConfigIVA().ivaHabilitado && (
                  <motion.div
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`mb-4 p-5 rounded-2xl border-2 ${
                      darkMode 
                        ? 'bg-gradient-to-br from-slate-800/80 to-slate-900/80 border-slate-700/50 backdrop-blur-xl' 
                        : 'bg-gradient-to-br from-white to-gray-50 border-gray-200 shadow-lg'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex justify-between items-center">
                        <span className={`text-lg font-semibold ${darkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                          💰 Subtotal:
                        </span>
                        <span className={`text-2xl font-black ${darkMode ? 'text-white' : 'text-gray-900'}`}>
                          ${calcularSubtotal().toLocaleString('es-CO')}
                        </span>
                      </div>
                      
                      <div className={`h-px ${darkMode ? 'bg-slate-700' : 'bg-gray-200'}`} />
                      
                      <div className="flex justify-between items-center">
                        <span className={`text-base font-semibold ${darkMode ? 'text-emerald-400' : 'text-emerald-600'}`}>
                          + IVA ({obtenerConfigIVA().porcentajeIVA}%):
                        </span>
                        <span className={`text-xl font-bold ${darkMode ? 'text-emerald-400' : 'text-emerald-600'}`}>
                          ${calcularIVA().toLocaleString('es-CO')}
                        </span>
                      </div>
                      
                      <div className={`text-xs ${darkMode ? 'text-slate-500' : 'text-gray-500'}`}>
                        ℹ️ Solo productos con IVA aplicable
                      </div>
                    </div>
                  </motion.div>
                )}

                {carrito.length > 0 && propinaActiva && (
                  <div className={`mb-4 p-4 rounded-2xl border ${darkMode ? 'bg-slate-800/80 border-slate-700' : 'bg-white border-gray-200 shadow-sm'}`}>
                    <p className={`font-semibold mb-2 text-left ${darkMode ? 'text-gray-200' : 'text-gray-800'}`}>Propina</p>
                    {/* El cliente decide: si no quiere pagar la propina, un toque la quita. */}
                    <div className="grid grid-cols-2 gap-2 mb-2">
                      <button
                        type="button"
                        onClick={() => setPropinaManual(null)}
                        className={`h-11 rounded-xl font-bold text-sm border-2 transition-all ${propinaManual === null ? 'bg-emerald-600 border-emerald-600 text-[#fff]' : darkMode ? 'border-slate-600 text-gray-300' : 'border-gray-300 text-gray-700'}`}
                      >
                        Con propina {porcentajePropinaPredeterminado}%
                      </button>
                      <button
                        type="button"
                        onClick={() => setPropinaManual(0)}
                        className={`h-11 rounded-xl font-bold text-sm border-2 transition-all ${propinaManual === 0 ? 'bg-red-600 border-red-600 text-[#fff]' : darkMode ? 'border-slate-600 text-gray-300' : 'border-gray-300 text-gray-700'}`}
                      >
                        Sin propina
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <span className={`text-xs ${darkMode ? 'text-gray-400' : 'text-gray-500'}`}>Otro valor</span>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        aria-label="Valor de propina"
                        value={propinaManual === null ? propinaAplicada : propinaManual}
                        onChange={(e) => setPropinaManual(Math.max(0, Number(e.target.value) || 0))}
                        className={`w-36 px-3 py-2 rounded-lg border text-right font-bold ${darkMode ? 'bg-slate-900 border-slate-600 text-white' : 'bg-white border-gray-300 text-gray-900'}`}
                      />
                    </div>
                  </div>
                )}
                
                <motion.div
                  key={total}
                  initial={{ scale: 1.1 }}
                  animate={{ scale: 1 }}
                  className="relative"
                >
                  {/* 🚀 FIX rendimiento: `animate-pulse` sobre un `blur-3xl` obligaba a
                      Chromium a repintar esta capa desenfocada en CADA frame, todo el
                      tiempo que el cajero está en la pantalla de venta (compite por
                      tiempo de compositor con el buscador, dropdowns, etc.). El brillo
                      estático detrás del total se mantiene igual visualmente. */}
                  <div className="absolute inset-0 bg-gradient-to-r from-emerald-500 to-emerald-600 blur-3xl opacity-20" />
                  <h1 className="relative text-9xl font-black bg-gradient-to-r from-emerald-400 to-emerald-600 bg-clip-text text-transparent tracking-tight">
                    ${total.toLocaleString('es-CO')}
                  </h1>
                </motion.div>

                <div className={`mt-6 text-xl font-semibold ${
                  darkMode ? 'text-gray-500' : 'text-gray-400'
                }`}>
                  {carrito.length} {carrito.length === 1 ? 'producto' : 'productos'}
                </div>
              </motion.div>
            </div>

            {/* Widget Fidelización */}
            <div className="flex-shrink-0 mb-3">
              {clienteFidelizacion ? (
                <div className={`rounded-2xl border px-4 py-4 ${
                  darkMode ? 'bg-purple-900/40 border-purple-600/60' : 'bg-purple-50 border-purple-300'
                }`}>
                  <div className="flex items-center gap-4">
                    {/* Avatar +30% */}
                    <div className={`w-14 h-14 flex-shrink-0 rounded-full flex items-center justify-center text-white font-black text-2xl ${
                      darkMode ? 'bg-purple-600' : 'bg-purple-500'
                    }`}>
                      {clienteFidelizacion.nombre.charAt(0).toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className={`text-xl font-black truncate leading-tight ${darkMode ? 'text-purple-200' : 'text-purple-800'}`}>
                        {clienteFidelizacion.nombre}
                      </p>
                      <p className={`text-sm mt-0.5 ${darkMode ? 'text-purple-400' : 'text-purple-500'}`}>
                        {clienteFidelizacion.puntos.toLocaleString('es-CO')} pts · {clienteFidelizacion.nivelFidelidad}
                        {' '}· ${(clienteFidelizacion.puntos * pesosXPunto).toLocaleString('es-CO')} en puntos
                      </p>
                    </div>
                    <button
                      onClick={() => { setClienteFidelizacion(null); setPuntosARedimirFidel(0); }}
                      className={`flex-shrink-0 p-2 rounded-full transition-colors ${darkMode ? 'text-purple-400 hover:text-white hover:bg-purple-700' : 'text-purple-400 hover:text-purple-700 hover:bg-purple-100'}`}
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  onClick={() => setShowFidelBusqueda(true)}
                  className={`w-full py-3.5 rounded-2xl border-2 border-dashed text-sm font-semibold transition-all ${
                    darkMode
                      ? 'border-purple-700/50 text-purple-400 hover:bg-purple-900/20 hover:border-purple-600'
                      : 'border-purple-200 text-purple-600 hover:bg-purple-50 hover:border-purple-400'
                  }`}
                >
                  + Asociar cliente fidelización
                </button>
              )}
            </div>

            {/* Botón COBRAR Gigante */}
            <div className="flex-shrink-0">
              <Button
                onClick={() => setShowPagoModal(true)}
                disabled={carrito.length === 0}
                className="w-full h-24 rounded-3xl text-3xl font-black bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-700 shadow-2xl hover:shadow-emerald-500/50 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <DollarSign className="w-10 h-10 mr-4" />
                COBRAR
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Modal Producto Pesable */}
      <AnimatePresence>
        {showModifiersModal && productoPendienteModifiers && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[70] bg-black/50 flex items-center justify-center p-4"
            onClick={() => setShowModifiersModal(false)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className={`w-full max-w-2xl rounded-2xl border p-5 ${darkMode ? 'bg-slate-900 border-slate-700' : 'bg-white border-gray-200'}`}
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className={`text-xl font-bold mb-1 ${darkMode ? 'text-white' : 'text-gray-900'}`}>Seleccionar adiciones</h3>
              <p className={`text-sm mb-4 ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>{productoPendienteModifiers.nombre}</p>

              <div className="space-y-2 max-h-72 overflow-y-auto">
                {(productoPendienteModifiers.modifiersConfig || []).map((m) => {
                  const checked = modifiersSeleccionTemp.some(x => x.modifierOptionId === m.modifierOptionId);
                  return (
                    <label key={m.modifierOptionId} className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer ${darkMode ? 'border-slate-700 bg-slate-800/40' : 'border-gray-200 bg-gray-50'}`}>
                      <div className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setModifiersSeleccionTemp(prev => [...prev, { ...m, precioVenta: Number(m.precioVenta) || 0 }]);
                            } else {
                              setModifiersSeleccionTemp(prev => prev.filter(x => x.modifierOptionId !== m.modifierOptionId));
                            }
                          }}
                        />
                        <span className={`font-medium ${darkMode ? 'text-white' : 'text-gray-900'}`}>{m.nombre}</span>
                      </div>
                      <span className="font-bold text-emerald-500">+${Number(m.precioVenta || 0).toLocaleString('es-CO')}</span>
                    </label>
                  );
                })}
              </div>

              <div className="flex items-center justify-between mt-4">
                <p className={`text-sm ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                  Extra: <span className="font-bold text-emerald-500">${modifiersSeleccionTemp.reduce((s, m) => s + (Number(m.precioVenta) || 0), 0).toLocaleString('es-CO')}</span>
                </p>
                <div className="flex gap-2">
                  <Button variant="outline" onClick={() => setShowModifiersModal(false)}>Cancelar</Button>
                  <Button onClick={() => {
                    if (!productoPendienteModifiers) return;
                    agregarAlCarritoDirecto(productoPendienteModifiers, modifiersSeleccionTemp);
                    setShowModifiersModal(false);
                    setProductoPendienteModifiers(null);
                  }}>
                    Confirmar
                  </Button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}

        {showProductoManualModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[120] flex items-center justify-center p-4"
            onClick={cerrarModalProductoManual}
          >
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className={`w-full max-w-lg rounded-3xl p-6 ${
                darkMode ? 'bg-slate-900 border border-slate-700' : 'bg-white border border-gray-200'
              }`}
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className={`text-xl font-bold ${darkMode ? 'text-white' : 'text-gray-900'}`}>
                  Producto Manual
                </h3>
                <Button type="button" size="icon" variant="ghost" className="rounded-xl" onClick={cerrarModalProductoManual}>
                  <X className="w-5 h-5" />
                </Button>
              </div>

              <div className="space-y-3">
                <div>
                  <label className={`text-sm font-semibold mb-1 block ${darkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                    Nombre del producto *
                  </label>
                  <Input
                    value={manualForm.nombre}
                    onChange={(e) => setManualForm((prev) => ({ ...prev, nombre: e.target.value }))}
                    className={darkMode ? 'bg-slate-800 border-slate-600 text-white' : ''}
                    placeholder="Ej: Camiseta promoción"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className={`text-sm font-semibold mb-1 block ${darkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                      Precio de venta *
                    </label>
                    <Input
                      type="number"
                      min="1"
                      step="0.01"
                      value={manualForm.precioVenta}
                      onChange={(e) => setManualForm((prev) => ({ ...prev, precioVenta: e.target.value }))}
                      className={darkMode ? 'bg-slate-800 border-slate-600 text-white' : ''}
                      placeholder="0"
                    />
                  </div>
                  <div>
                    <label className={`text-sm font-semibold mb-1 block ${darkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                      Precio de costo
                    </label>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={manualForm.precioCosto}
                      onChange={(e) => setManualForm((prev) => ({ ...prev, precioCosto: e.target.value }))}
                      className={darkMode ? 'bg-slate-800 border-slate-600 text-white' : ''}
                      placeholder="0"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className={`text-sm font-semibold mb-1 block ${darkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                      Cantidad inicial
                    </label>
                    <Input
                      type="number"
                      min="1"
                      step="1"
                      value={manualForm.cantidadInicial}
                      onChange={(e) => setManualForm((prev) => ({ ...prev, cantidadInicial: e.target.value }))}
                      className={darkMode ? 'bg-slate-800 border-slate-600 text-white' : ''}
                    />
                  </div>
                  <div>
                    <label className={`text-sm font-semibold mb-1 block ${darkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                      Categoría
                    </label>
                    <select
                      value={manualForm.categoria}
                      onChange={(e) => setManualForm((prev) => ({ ...prev, categoria: e.target.value }))}
                      className={`w-full h-10 rounded-xl px-3 text-sm ${
                        darkMode
                          ? 'bg-slate-800 border border-slate-600 text-white'
                          : 'bg-white border border-gray-300 text-gray-900'
                      }`}
                    >
                      <option value="Manuales">Manuales</option>
                      <option value="General">General</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 mt-5">
                <Button type="button" variant="outline" onClick={cerrarModalProductoManual}>
                  Cancelar
                </Button>
                <Button type="button" onClick={guardarProductoManual} disabled={guardandoProductoManual} className="bg-emerald-600 hover:bg-emerald-700 text-white">
                  {guardandoProductoManual ? 'Guardando...' : 'Agregar'}
                </Button>
              </div>
            </motion.div>
          </motion.div>
        )}

        {productoPesable && (
          // La misma ventana de pesaje de la web (ModalPesaje): báscula en vivo, tara,
          // peso a mano en kg, g o mg, y funciona aunque la báscula no esté conectada.
          <ModalPesaje
            claro={!darkMode}
            nombre={productoPesable.nombre}
            precioPorKg={productoPesable.precio}
            stockKg={productoPesable.stock > 0 ? productoPesable.stock : undefined}
            pesoBultoKg={(productoPesable as any).pesoBultoKg}
            promo={promoCantidadDisponible(productoPesable.id, productoPesable.precio)}
            editarPrecio={puedeCambiarPrecioPeso}
            onConfirmar={(kg, precioKg) => agregarProductoPesable(kg, productoPesable, precioKg)}
            onCerrar={() => setProductoPesable(null)}
          />
        )}
      </AnimatePresence>

      {promoDesdePeso && (() => {
        // Se rebajó el precio en la báscula: ¿queda como oferta o como promoción?
        const { producto, pesoKg, precioKg } = promoDesdePeso;
        const precioLb = precioKg * KILOS_POR_LIBRA;
        const normalLb = (Number(producto.precio) || 0) * KILOS_POR_LIBRA;
        const libras = Math.round((pesoKg / KILOS_POR_LIBRA) * 100) / 100;
        const pesos = (n: number) => `$${Math.round(n).toLocaleString('es-CO')}`;
        const crearPromoCualquierPeso = async () => {
          try {
            await crearPromocion({
              nombre: `${producto.nombre}: ${pesos(precioLb)} la libra`,
              descripcion: `Cualquier peso, cada libra a ${pesos(precioLb)} (normal ${pesos(normalLb)}). Creada desde la báscula.`,
              tipo: 'precio_cantidad',
              aplicaA: 'productos',
              productos: [producto.id],
              cantidadMinima: CANTIDAD_CUALQUIER_PESO_KG,
              unidadCantidad: 'libra',
              valorDescuento: precioKg * CANTIDAD_CUALQUIER_PESO_KG,
              fechaInicio: new Date(new Date().setHours(0, 0, 0, 0)).toISOString(),
              fechaFin: new Date(new Date().getFullYear() + 10, 11, 31).toISOString(),
              activa: true,
              prioridad: 5,
            });
            toast.success('Promoción creada', { description: `${producto.nombre} a ${pesos(precioLb)} la libra en todas las ventas. Se apaga en Promociones.` });
          } catch (e: any) {
            toast.error('No se pudo crear la promoción', { description: e?.message });
          }
          setPromoDesdePeso(null);
        };
        return (
          <div className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setPromoDesdePeso(null)}>
            <div className={`w-full max-w-md rounded-3xl p-5 shadow-2xl space-y-3 ${darkMode ? 'bg-slate-900 text-white' : 'bg-white text-gray-900'}`} onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center gap-3">
                <span className="h-11 w-11 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0"><Tag className="w-5 h-5" /></span>
                <div>
                  <p className="text-lg font-black">Le bajaste el precio</p>
                  <p className={`text-sm ${darkMode ? 'text-gray-400' : 'text-gray-600'}`}>{producto.nombre}: {pesos(precioLb)} la libra (normal {pesos(normalLb)})</p>
                </div>
              </div>
              <p className={`text-sm ${darkMode ? 'text-gray-300' : 'text-gray-700'}`}>Esta venta ya quedó con ese precio. ¿Quieres guardarlo para las próximas?</p>
              <button onClick={() => { setOfertaDesdePeso({ productoId: producto.id, cantidad: libras, precioUnidad: Math.round(precioLb) }); setPromoDesdePeso(null); }}
                className="w-full rounded-2xl border-2 border-emerald-500 p-3 text-left hover:bg-emerald-500/10">
                <p className="font-bold">Agregar a Ofertas por cantidad</p>
                <p className={`text-xs ${darkMode ? 'text-gray-400' : 'text-gray-600'}`}>Desde {libras.toLocaleString('es-CO')} lb, cada libra a {pesos(precioLb)}. Con el + puedes sumar más escalas.</p>
              </button>
              <button onClick={() => { void crearPromoCualquierPeso(); }}
                className="w-full rounded-2xl border-2 border-teal-500 p-3 text-left hover:bg-teal-500/10">
                <p className="font-bold">Agregar a Promociones</p>
                <p className={`text-xs ${darkMode ? 'text-gray-400' : 'text-gray-600'}`}>A cualquier peso, cada libra a {pesos(precioLb)}, hasta que la apagues.</p>
              </button>
              <button onClick={() => setPromoDesdePeso(null)} className={`w-full h-11 rounded-xl font-semibold ${darkMode ? 'bg-slate-800 text-gray-300' : 'bg-gray-100 text-gray-700'}`}>Solo esta venta</button>
            </div>
          </div>
        );
      })()}

      {ofertaDesdePeso && (
        <ModalPromoCantidad
          inicial={{ ...ofertaDesdePeso, unidad: 'libra' }}
          onCerrar={() => setOfertaDesdePeso(null)}
          onGuardada={() => setOfertaDesdePeso(null)}
        />
      )}

      <PesoRapido
        claro={!darkMode}
        libras={tipoNegocio === 'salsamentaria'}
        productos={productosPesoRapido}
        bloqueado={!!productoPesable || mostrarPago || showPagoModal || showPagoMixtoModal || mostrarTicket || showProductoNuevoModal || showProductoManualModal}
        onAgregar={(id, kg) => agregarProductoPesable(kg, productos.find((p) => p.id === id) || null)}
      />

      {/* Modal de Pago */}
      <AnimatePresence>
        {showPagoModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            style={{ willChange: 'opacity' }}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 overflow-y-auto py-6 flex items-start justify-center px-4"
            onClick={() => { setShowPagoModal(false); setShowPagoConfig(false); }}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              // La pantalla va escalada con el zoom (POSLayoutSidebar): 100vh
              // solo llenaba ese porcentaje y dejaba una franja vacía abajo.
              style={{ willChange: 'transform, opacity', maxHeight: `calc(${100 / uiScale}vh - 48px)` }}
              onClick={(e) => e.stopPropagation()}
              className={`max-w-2xl w-full rounded-3xl flex flex-col ${
                darkMode ? 'bg-slate-900 border-2 border-slate-700' : 'bg-white'
              }`}
            >
              {/* Cabecera fija — siempre visible */}
              <div className="flex items-center justify-between px-8 pt-8 pb-4 flex-shrink-0">
                <h2 className={`text-3xl font-bold ${darkMode ? 'text-white' : 'text-gray-900'}`}>
                  Procesar Pago
                </h2>
                <div className="flex items-center gap-2">
                  {esSuperUsuario && (
                    <Button
                      onClick={() => setShowPagoConfig(v => !v)}
                      size="icon"
                      variant="ghost"
                      className={`rounded-xl ${showPagoConfig ? 'text-amber-400 bg-amber-500/10' : ''}`}
                      title="Configurar métodos de pago"
                    >
                      <Settings className="w-5 h-5" />
                    </Button>
                  )}
                  <Button
                    onClick={() => { setShowPagoModal(false); setShowPagoConfig(false); }}
                    size="icon"
                    variant="ghost"
                    className="rounded-xl"
                  >
                    <X className="w-6 h-6" />
                  </Button>
                </div>
              </div>

              {/* Cuerpo scrollable — config + total + botones */}
              <div className="overflow-y-auto flex-1 px-8 pb-8">

              {/* Panel de configuración de métodos de pago */}
              <AnimatePresence>
                {showPagoConfig && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className={`mb-5 rounded-2xl border p-4 ${darkMode ? 'bg-slate-800 border-slate-600' : 'bg-amber-50 border-amber-200'}`}
                  >
                    <label className={`flex items-center justify-between gap-3 mb-4 pb-4 border-b cursor-pointer ${darkMode ? 'border-slate-600' : 'border-amber-200'}`}>
                      <span>
                        <span className={`block text-sm font-bold ${darkMode ? 'text-white' : 'text-gray-900'}`}>Modo táctil para efectivo</span>
                        <span className={`block text-xs ${darkMode ? 'text-gray-400' : 'text-gray-600'}`}>
                          Encendido: billetes y teclado numérico al tocar «Efectivo» (pantallas táctiles). Apagado: casilla para escribir con el teclado del computador.
                        </span>
                      </span>
                      <input
                        type="checkbox"
                        checked={modoTactilEfectivo}
                        onChange={(e) => cambiarModoTactilEfectivo(e.target.checked)}
                        className="w-6 h-6 shrink-0 accent-amber-500"
                      />
                    </label>
                    <p className={`text-xs font-bold uppercase tracking-wider mb-3 ${darkMode ? 'text-amber-400' : 'text-amber-700'}`}>
                      Configurar métodos de pago
                    </p>
                    <div className="space-y-2">
                      {metodosPago.map((m, i) => (
                        <div key={m.id} className={`flex items-center gap-3 p-2 rounded-xl ${darkMode ? 'bg-slate-700/50' : 'bg-white'}`}>
                          <button
                            onClick={() => guardarMetodosPago(metodosPago.map((x, j) => j === i ? { ...x, enabled: !x.enabled } : x))}
                            className={`w-9 h-5 rounded-full relative transition-colors flex-shrink-0 ${m.enabled ? 'bg-emerald-500' : 'bg-slate-400'}`}
                          >
                            <span className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-all ${m.enabled ? 'right-0.5' : 'left-0.5'}`} />
                          </button>
                          <input
                            value={m.label}
                            onChange={e => guardarMetodosPago(metodosPago.map((x, j) => j === i ? { ...x, label: e.target.value } : x))}
                            className={`flex-1 text-sm px-2 py-1 rounded-lg border ${darkMode ? 'bg-slate-600 border-slate-500 text-white' : 'bg-white border-gray-200 text-gray-900'}`}
                          />
                          <input
                            type="color"
                            value={m.color}
                            onChange={e => guardarMetodosPago(metodosPago.map((x, j) => j === i ? { ...x, color: e.target.value } : x))}
                            className="w-8 h-8 rounded-lg cursor-pointer border-0 p-0.5"
                            title="Color del botón"
                          />
                        </div>
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <div className={`p-6 rounded-2xl mb-6 ${
                darkMode ? 'bg-slate-800' : 'bg-gray-50'
              }`}>
                <div className="text-center">
                  <p className={`text-xl mb-2 ${darkMode ? 'text-gray-400' : 'text-gray-600'}`}>
                    Total a Pagar:
                  </p>
                  <div className="text-6xl font-bold bg-gradient-to-r from-emerald-500 to-emerald-600 bg-clip-text text-transparent">
                    ${calcularTotal().toLocaleString('es-CO')}
                  </div>
                </div>
              </div>

              <div className="space-y-4 mb-6">
                {(() => {
                  // IVA a todos los productos, pero alguno tiene IVA 0 % en su ficha: se le cobra igual; avisar para corregir la ficha.
                  const cfgIva = obtenerConfigIVA();
                  const aviso = avisoProductosSinIva(
                    { habilitado: cfgIva.ivaHabilitado, todosLosProductos: cfgIva.ivaTodosLosProductos, porcentaje: cfgIva.porcentajeIVA },
                    carrito.filter((c) => !String(c.producto.id).startsWith('srv-') && c.producto.aplicaIVA !== true).map((c) => c.producto.nombre),
                  );
                  return aviso && (
                    <div className={`px-3 py-2 rounded-xl border text-xs ${darkMode ? 'bg-amber-500/10 border-amber-500/40 text-amber-300' : 'bg-amber-50 border-amber-300 text-amber-800'}`}>
                      ⚠️ {aviso} <span className="opacity-80">Para corregir todas de una vez: Configuración › IVA › «IVA en la ficha de los productos» › «Poner {cfgIva.porcentajeIVA} % en los productos».</span>
                    </div>
                  );
                })()}
                {getConfigFacturacion().feActiva && (
                  <div className={`p-4 rounded-2xl border-2 ${darkMode ? 'bg-slate-800 border-orange-500' : 'bg-orange-50 border-orange-300'}`}>
                    <div className="flex items-center justify-between gap-3">
                      <p className={`text-sm font-bold ${darkMode ? 'text-orange-200' : 'text-orange-700'}`}>
                        ¿Factura electrónica para esta venta?
                      </p>
                      <div className="flex gap-2">
                        {([[false, 'No'], [true, 'Sí']] as const).map(([valor, texto]) => (
                          <button
                            key={texto}
                            type="button"
                            onClick={() => setEmitirFE(valor)}
                            className={`h-9 px-4 rounded-xl text-sm font-bold border-2 transition-colors ${emitirFE === valor
                              ? 'bg-orange-500 border-orange-500 text-white'
                              : darkMode ? 'border-slate-500 text-slate-300' : 'border-orange-300 text-orange-700'}`}
                          >
                            {texto}
                          </button>
                        ))}
                      </div>
                    </div>
                    {emitirFE && modoFacturacionEfectivo(leerConfigEmpresaCacheada()) === 'dian_directo' && (<div className="mt-3 space-y-2">
                      <ClienteFacturaCobro
                        clienteId={getLinkedClienteId()}
                        datos={datosCobroFE}
                        onChange={cambiarDatosCobroFE}
                        onReconocido={alReconocerClienteFE}
                        oscuro={darkMode}
                      />
                      {avisoRetencionFE && (
                        <p className={`text-xs font-semibold ${darkMode ? 'text-amber-300' : 'text-amber-700'}`}>{avisoRetencionFE}</p>
                      )}
                      {clienteFE.nitCedula.trim() && (
                        <RetencionesCobro
                          estado={retencionesFE}
                          onChange={setRetencionesFE}
                          base={total - (calcularIVA() || 0)}
                          total={total}
                          oscuro={darkMode}
                        />
                      )}
                    </div>)}
                    {emitirFE && modoFacturacionEfectivo(leerConfigEmpresaCacheada()) !== 'dian_directo' && (<>
                    <p className={`text-xs mt-3 mb-3 ${darkMode ? 'text-orange-200/80' : 'text-orange-700/80'}`}>
                      {modoFacturacionEfectivo(leerConfigEmpresaCacheada()) === 'dian_directo'
                        ? 'Sin NIT o cédula sale a nombre de consumidor final.'
                        : 'Todos los datos del cliente son obligatorios.'}
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <Input
                        value={clienteFE.nitCedula}
                        onChange={(e) => { setClienteFERecordado(false); setClienteFE((p) => ({ ...p, nitCedula: e.target.value })); }}
                        onBlur={(e) => { void autocompletarClienteFE(e.target.value); }}
                        onKeyDown={(e) => { if (e.key === 'Enter') void autocompletarClienteFE((e.target as HTMLInputElement).value); }}
                        placeholder="Cédula / NIT"
                        className={darkMode ? 'bg-slate-900 border-slate-500 text-white' : ''}
                      />
                      <Input
                        value={clienteFE.nombre}
                        onChange={(e) => setClienteFE((p) => ({ ...p, nombre: e.target.value }))}
                        placeholder="Nombre cliente"
                        className={darkMode ? 'bg-slate-900 border-slate-500 text-white' : ''}
                      />
                      {/* DIAN directo: correo (para entregarle la factura) y dirección
                          opcional, apenas hay cédula o NIT. Sin documento es consumidor final. */}
                      {(modoFacturacionEfectivo(leerConfigEmpresaCacheada()) !== 'dian_directo' || clienteFE.nitCedula.trim()) && (<>
                      <Input
                        value={clienteFE.email}
                        onChange={(e) => setClienteFE((p) => ({ ...p, email: e.target.value }))}
                        placeholder={modoFacturacionEfectivo(leerConfigEmpresaCacheada()) === 'dian_directo' ? 'Correo (para enviarle la factura)' : 'Correo electrónico'}
                        type="email"
                        className={darkMode ? 'bg-slate-900 border-slate-500 text-white' : ''}
                      />
                      <Input
                        value={clienteFE.direccion}
                        onChange={(e) => setClienteFE((p) => ({ ...p, direccion: e.target.value }))}
                        placeholder={modoFacturacionEfectivo(leerConfigEmpresaCacheada()) === 'dian_directo' ? 'Dirección (opcional)' : 'Dirección'}
                        className={darkMode ? 'bg-slate-900 border-slate-500 text-white' : ''}
                      />
                      </>)}
                    </div>
                    {clienteFERecordado && (
                      <p className={`text-xs mt-2 font-semibold ${darkMode ? 'text-emerald-300' : 'text-emerald-700'}`}>
                        Cliente conocido: sus datos se llenaron solos. Revísalos antes de cobrar.{avisoRetencionFE && ` ${avisoRetencionFE}`}
                      </p>
                    )}
                    </>)}
                  </div>
                )}

                {/* Factura a nombre de alguien, sin facturación electrónica: opcional. */}
                {!(getConfigFacturacion().feActiva && emitirFE) && (
                  <div className={`p-3 rounded-2xl border ${darkMode ? 'bg-slate-800/60 border-slate-600' : 'bg-slate-50 border-slate-200'}`}>
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={facturaANombre}
                        onChange={(e) => setFacturaANombre(e.target.checked)}
                        className="w-4 h-4 accent-emerald-500"
                      />
                      <span className={`text-sm font-semibold ${darkMode ? 'text-slate-200' : 'text-slate-700'}`}>
                        Factura a nombre de un cliente (opcional)
                      </span>
                    </label>
                    {facturaANombre && (
                      <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2">
                        <Input
                          value={datosFacturaNombre.nombre}
                          onChange={(e) => setDatosFacturaNombre((d) => ({ ...d, nombre: e.target.value }))}
                          placeholder="Nombre"
                          className={darkMode ? 'bg-slate-900 border-slate-500 text-white' : ''}
                        />
                        <Input
                          value={datosFacturaNombre.documento}
                          onChange={(e) => setDatosFacturaNombre((d) => ({ ...d, documento: e.target.value }))}
                          placeholder="Cédula o NIT"
                          className={darkMode ? 'bg-slate-900 border-slate-500 text-white' : ''}
                        />
                        <Input
                          value={datosFacturaNombre.celular}
                          onChange={(e) => setDatosFacturaNombre((d) => ({ ...d, celular: e.target.value }))}
                          placeholder="Celular"
                          inputMode="tel"
                          className={darkMode ? 'bg-slate-900 border-slate-500 text-white' : ''}
                        />
                        <Input
                          value={datosFacturaNombre.correo}
                          onChange={(e) => setDatosFacturaNombre((d) => ({ ...d, correo: e.target.value }))}
                          placeholder="Correo"
                          type="email"
                          className={darkMode ? 'bg-slate-900 border-slate-500 text-white' : ''}
                        />
                        <textarea
                          value={datosFacturaNombre.descripcion}
                          onChange={(e) => setDatosFacturaNombre((d) => ({ ...d, descripcion: e.target.value }))}
                          placeholder="Descripción (sale en la factura)"
                          rows={3}
                          className={`md:col-span-2 w-full rounded-md border px-3 py-2 text-sm ${darkMode ? 'bg-slate-900 border-slate-500 text-white placeholder:text-slate-400' : 'bg-white border-gray-300 text-gray-900'}`}
                        />
                        <p className={`md:col-span-2 text-xs ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                          Todos los campos son opcionales. No es factura electrónica: no se envía a la DIAN.
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {/* Billetes y teclado numérico: solo después de tocar «Efectivo». */}
                {(mostrarEfectivo || !modoTactilEfectivo) && (<>
                <div>
                  <label className={`block mb-2 font-semibold ${darkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                    Efectivo Recibido:
                  </label>
                  <Input
                    type="text"
                    // Pantalla táctil: no se abre el teclado del sistema (se usan los billetes
                    // y el teclado numérico de abajo). Con teclado físico se escribe normal.
                    inputMode={modoTactilEfectivo && esPantallaTactil ? 'none' : 'numeric'}
                    pattern="[0-9]*"
                    value={efectivoRecibido ? Number(efectivoRecibido).toLocaleString('es-CO') : ''}
                    onChange={(e) => setEfectivoRecibido(e.target.value.replace(/\D/g, '').slice(0, 9))}
                    placeholder="0"
                    // Enmarcado con una línea verde fina que se ilumina al pasar el
                    // mouse o al estar escribiendo, para que se vea dónde va el efectivo.
                    className={`text-3xl font-black text-right h-16 rounded-2xl border-2 shadow-sm transition-all duration-200 outline-none focus-visible:ring-4 hover:border-emerald-500 hover:shadow-[0_0_0_4px_rgba(16,185,129,0.15),0_8px_24px_-6px_rgba(16,185,129,0.45)] focus-visible:border-emerald-500 focus-visible:ring-emerald-500/20 focus-visible:shadow-[0_8px_24px_-6px_rgba(16,185,129,0.45)] ${
                      darkMode ? 'bg-slate-800 border-emerald-500/40 text-white placeholder:text-slate-500' : 'bg-white border-emerald-300 text-slate-900 placeholder:text-slate-300'
                    }`}
                  />
                  {/* ⚡ Billetes con los que el cliente puede pagar: un toque y queda el
                      efectivo recibido con su cambio (igual que Vender en la web). */}
                  {calcularTotal() > 0 && (
                    <div className="grid grid-cols-5 gap-2 mt-3">
                      {billetesSugeridos(calcularTotal()).map((b) => {
                        const elegido = Math.round(parseFloat(efectivoRecibido) || 0) === b;
                        return (
                          <button
                            key={b}
                            type="button"
                            onClick={() => setEfectivoRecibido(String(b))}
                            className={`h-14 rounded-xl text-base font-black border-2 transition-all active:scale-95 ${
                              elegido
                                ? 'bg-amber-500 border-amber-500 text-slate-950'
                                : darkMode ? 'bg-slate-800 border-slate-600 text-white' : 'bg-white border-gray-300 text-gray-900'
                            }`}
                          >
                            {b === Math.round(calcularTotal()) ? 'Exacto' : `$${b.toLocaleString('es-CO')}`}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {/* Teclado numérico grande, como un datáfono (solo en modo táctil). */}
                  {modoTactilEfectivo && <div className="grid grid-cols-3 gap-2 mt-3">
                    {['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0', 'borrar'].map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setEfectivoRecibido((v) => (t === 'borrar' ? v.slice(0, -1) : (v + t).replace(/^0+/, '').slice(0, 9)))}
                        onDoubleClick={() => { if (t === 'borrar') setEfectivoRecibido(''); }}
                        className={`h-14 rounded-xl text-2xl font-black border transition-all active:scale-95 ${
                          t === 'borrar'
                            ? 'bg-red-500/15 border-red-500/40 text-red-500 text-base'
                            : darkMode ? 'bg-slate-800 border-slate-600 text-white' : 'bg-gray-50 border-gray-300 text-gray-900'
                        }`}
                      >
                        {t === 'borrar' ? '⌫ Borrar' : t}
                      </button>
                    ))}
                  </div>}
                </div>

                {efectivoRecibido && parseFloat(efectivoRecibido) >= calcularTotal() && (
                  <motion.div
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`p-4 rounded-2xl ${
                      darkMode ? 'bg-emerald-500/20 border-2 border-emerald-500' : 'bg-emerald-50 border-2 border-emerald-500'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className={`text-xl font-semibold ${darkMode ? 'text-white' : 'text-gray-900'}`}>
                        Cambio:
                      </span>
                      <span className="text-3xl font-bold text-emerald-500">
                        ${calcularCambio().toLocaleString('es-CO')}
                      </span>
                    </div>
                  </motion.div>
                )}
                </>)}
              </div>

              <div className="grid grid-cols-3 gap-3">
                {metodosPago.filter(m => m.enabled).map(m => {
                  const style = estiloBotonPago(m.color);
                  const cls = 'h-20 rounded-2xl flex flex-col items-center justify-center text-white font-bold text-sm border border-white/20 transition-all duration-150 hover:-translate-y-0.5 hover:brightness-110 active:translate-y-0 active:brightness-95 disabled:hover:translate-y-0 disabled:hover:brightness-100';
                  if (m.id === 'efectivo') return (
                    <button key={m.id} style={style}
                      // Primer toque: muestra billetes y teclado. Segundo: cobra.
                      onClick={() => { if (modoTactilEfectivo && !mostrarEfectivo) { setMostrarEfectivo(true); return; } procesarVenta('efectivo'); }}
                      disabled={procesandoPago || ((mostrarEfectivo || !modoTactilEfectivo) && (!efectivoRecibido || parseFloat(efectivoRecibido) < calcularTotal()))}
                      className={`${cls} disabled:opacity-40 ${modoTactilEfectivo && mostrarEfectivo ? 'ring-4 ring-amber-400' : ''}`}>
                      <Banknote className="w-7 h-7 mb-1" />{modoTactilEfectivo && mostrarEfectivo ? 'Cobrar efectivo' : m.label}
                    </button>
                  );
                  if (m.id === 'tarjeta') return (
                    <button key={m.id} style={style} onClick={() => { setShowPagoModal(false); setMetodoPagoSimple('tarjeta'); }} className={cls}>
                      <CreditCard className="w-7 h-7 mb-1" />{m.label}
                    </button>
                  );
                  if (m.id === 'transferencia') return (
                    <button key={m.id} style={style} onClick={() => { setShowPagoModal(false); setEntidadVerificacion('transferencia'); setShowVerificacionPagoModal(true); }} className={cls}>
                      <Wallet className="w-7 h-7 mb-1" />{m.label}
                    </button>
                  );
                  if (m.id === 'rappi') return (
                    <button key={m.id} style={style} onClick={() => { setShowPagoModal(false); setMetodoPagoSimple('rappi'); }} className={cls}>
                      <Bike className="w-7 h-7 mb-1" />{m.label}
                    </button>
                  );
                  if (m.id === 'nequi') return (
                    <button key={m.id} style={style} onClick={() => { setShowPagoModal(false); setEntidadVerificacion('nequi'); setShowVerificacionPagoModal(true); }} className={cls}>
                      <DollarSign className="w-7 h-7 mb-1" />{m.label}
                    </button>
                  );
                  if (m.id === 'daviplata') return (
                    <button key={m.id} style={style} onClick={() => { setShowPagoModal(false); setEntidadVerificacion('daviplata'); setShowVerificacionPagoModal(true); }} className={cls}>
                      <DollarSign className="w-7 h-7 mb-1" />{m.label}
                    </button>
                  );
                  if (m.id === 'bancolombia') return (
                    <button key={m.id} style={style} onClick={() => { setShowPagoModal(false); setEntidadVerificacion('bancolombia'); setShowVerificacionPagoModal(true); }} className={cls}>
                      <Landmark className="w-7 h-7 mb-1" />{m.label}
                    </button>
                  );
                  if (m.id === 'bre_b') return (
                    <button key={m.id} style={style} onClick={() => { setShowPagoModal(false); setEntidadVerificacion('bre_b'); setShowVerificacionPagoModal(true); }} className={cls}>
                      <Landmark className="w-7 h-7 mb-1" />{m.label}
                    </button>
                  );
                  if (m.id === 'pago_mixto') return (
                    <button key={m.id} style={style} onClick={() => { setShowPagoModal(false); setShowPagoMixtoModal(true); }} className={cls}>
                      <Zap className="w-7 h-7 mb-1" />{m.label}
                    </button>
                  );
                  if (m.id === 'bonos') return (
                    <button key={m.id} style={style} onClick={() => procesarVenta('bonos')} disabled={procesandoPago} className={`${cls} disabled:opacity-40`}>
                      <Wallet className="w-7 h-7 mb-1" />{m.label}
                    </button>
                  );
                  if (m.id === 'fidelizacion') return (
                    <button key={m.id} style={style} disabled={procesandoPago} onClick={() => {
                      if (!clienteFidelizacion) {
                        toast.error('Primero asocia un cliente de fidelización');
                        return;
                      }
                      const puntosNecesarios = Math.ceil(calcularTotal() / pesosXPunto);
                      if (clienteFidelizacion.puntos < puntosNecesarios) {
                        toast.error(`Puntos insuficientes — necesitas ${puntosNecesarios.toLocaleString('es-CO')} pts`);
                        return;
                      }
                      setShowPagoModal(false);
                      procesarVenta('fidelizacion');
                    }} className={`${cls} disabled:opacity-40`}>
                      <Wallet className="w-7 h-7 mb-1" />{m.label}
                    </button>
                  );
                  if (m.id === 'cartera') return (
                    <button key={m.id} style={style} disabled={procesandoPago} onClick={() => {
                      setShowPagoModal(false);
                      setShowVentaCarteraModal(true);
                    }} className={`${cls} disabled:opacity-40`}>
                      <Wallet className="w-7 h-7 mb-1" />{m.label}
                    </button>
                  );
                  return null;
                })}
              </div>

              </div>{/* fin cuerpo scrollable */}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal Búsqueda Cliente Fidelización */}
      <AnimatePresence>
        {showFidelBusqueda && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[70] flex items-center justify-center p-4"
            onClick={() => { setShowFidelBusqueda(false); setFidelBusquedaTexto(''); setFidelResultados([]); }}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              onClick={e => e.stopPropagation()}
              className={`w-full max-w-sm rounded-3xl p-6 shadow-2xl ${darkMode ? 'bg-slate-800 border border-slate-700' : 'bg-white'}`}
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className={`text-lg font-bold ${darkMode ? 'text-white' : 'text-gray-900'}`}>
                  Buscar Cliente
                </h3>
                <button
                  onClick={() => { setShowFidelBusqueda(false); setFidelBusquedaTexto(''); setFidelResultados([]); }}
                  className={`p-1 rounded-lg ${darkMode ? 'hover:bg-slate-700' : 'hover:bg-gray-100'}`}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <input
                autoFocus
                value={fidelBusquedaTexto}
                onChange={async e => {
                  setFidelBusquedaTexto(e.target.value);
                  if (e.target.value.length >= 2) {
                    const res = await buscarClientesPorTexto(e.target.value).catch(() => []);
                    setFidelResultados(res);
                  } else {
                    setFidelResultados([]);
                  }
                }}
                placeholder="Nombre, cédula o teléfono..."
                className={`w-full px-4 py-2.5 rounded-xl border text-sm mb-3 outline-none focus:ring-2 focus:ring-purple-500 ${
                  darkMode ? 'bg-slate-700 border-slate-600 text-white placeholder:text-slate-400' : 'border-gray-200 placeholder:text-gray-400'
                }`}
              />
              <div className="space-y-1 max-h-52 overflow-y-auto">
                {fidelResultados.map(c => (
                  <button
                    key={c.id}
                    className={`w-full text-left px-4 py-2.5 rounded-xl transition-colors ${
                      darkMode ? 'hover:bg-purple-900/30 text-white' : 'hover:bg-purple-50 text-gray-900'
                    }`}
                    onClick={() => {
                      setClienteFidelizacion(c);
                      setShowFidelBusqueda(false);
                      setFidelBusquedaTexto('');
                      setFidelResultados([]);
                      toast.success(`Cliente: ${c.nombre}`, {
                        description: `${c.puntos.toLocaleString('es-CO')} puntos · Nivel ${c.nivelFidelidad}`,
                        duration: 3000,
                      });
                    }}
                  >
                    <div className="font-medium text-sm">{c.nombre}</div>
                    <div className={`text-xs ${darkMode ? 'text-slate-400' : 'text-gray-500'}`}>
                      {c.documento} · {c.puntos.toLocaleString('es-CO')} pts · ${(c.puntos * pesosXPunto).toLocaleString('es-CO')}
                    </div>
                  </button>
                ))}
                {fidelBusquedaTexto.length >= 2 && fidelResultados.length === 0 && (
                  <p className={`text-sm text-center py-4 ${darkMode ? 'text-slate-400' : 'text-gray-500'}`}>
                    Sin resultados
                  </p>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal Ticket — sin animación de entrada/salida a propósito: este
          popup se abre en el momento más caliente del flujo (justo después
          de cobrar), así que aparece instantáneo en vez de esperar la
          transición de framer-motion. */}
      {mostrarTicket && ventaActual && (
        <div
          className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={cerrarTicketYVolver}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`${isPapelAngosto() ? 'max-w-md' : 'max-w-2xl'} w-full rounded-3xl p-8 ${
              darkMode ? 'bg-slate-900 border-2 border-slate-700' : 'bg-white'
            } max-h-[92vh] overflow-y-auto`}
          >
            <div className="flex items-center justify-between mb-6">
              <h2 className={`text-2xl font-bold ${darkMode ? 'text-white' : 'text-gray-900'}`}>
                {feVisor?.venta === ventaActual.numeroFactura && feVisor.estado !== 'normal' ? 'Factura electrónica' : 'Factura de Venta'}
              </h2>
              <Button
                onClick={cerrarTicketYVolver}
                size="icon"
                variant="ghost"
                className="rounded-xl"
              >
                <X className="w-5 h-5" />
              </Button>
            </div>

            {feVisor?.venta === ventaActual.numeroFactura && (feVisor.estado === 'esperando' || feVisor.estado === 'demorada') ? (
              // La tirilla normal sale de una vez; la electrónica la reemplaza sola cuando
              // la DIAN la aprueba. Antes el cajero miraba un "Enviando…" en blanco varios segundos.
              <>
                <div className={`mb-4 rounded-2xl border px-4 py-3 text-sm flex items-start gap-3 ${darkMode ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-200' : 'bg-emerald-50 border-emerald-300 text-emerald-800'}`}>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0 mt-0.5" />
                  <span>
                    {feVisor.estado === 'demorada' && feVisor.aviso
                      ? feVisor.aviso
                      : 'Enviando la factura electrónica a la DIAN. Cuando la apruebe, aquí aparece con el CUFE y el QR. Puedes seguir vendiendo.'}
                  </span>
                </div>
                {ticketContenidoListo && <TicketReceipt venta={ventaActual} />}
              </>
            ) : feVisor?.venta === ventaActual.numeroFactura && feVisor.estado === 'fallida' ? (
              <div className="flex flex-col items-center justify-center text-center py-10 gap-3">
                <AlertTriangle className="w-9 h-9 text-red-500" />
                <p className={`font-bold ${darkMode ? 'text-white' : 'text-gray-900'}`}>La factura electrónica no salió</p>
                <p className={`text-sm ${darkMode ? 'text-gray-400' : 'text-gray-500'}`}>{feVisor.aviso || 'Revisa Facturación. La venta sí quedó registrada.'}</p>
                <button
                  onClick={() => setFeVisor((f) => (f ? { ...f, estado: 'normal', aviso: undefined } : f))}
                  className={`mt-2 text-sm underline ${darkMode ? 'text-gray-300' : 'text-gray-600'}`}
                >
                  Ver la tirilla normal de la venta
                </button>
              </div>
            ) : feVisor?.venta === ventaActual.numeroFactura && feVisor.estado === 'lista' && facturaDianVista ? (
              <TirillaFacturaElectronica embebida factura={facturaDianVista} onVerCarta={() => setCartaDianAbierta(true)}
                ahorro={Number(ventaActual?.descuento) || 0}
                promociones={Object.fromEntries((ventaActual?.items || []).filter((i: any) => i.promocion).map((i: any) => [i.nombre, i.promocion]))} />
            ) : ticketContenidoListo ? (
              <>
                {feVisor?.venta === ventaActual.numeroFactura && feVisor.aviso && (
                  <div className={`mb-4 rounded-2xl border px-4 py-3 text-sm ${darkMode ? 'bg-amber-500/10 border-amber-500/40 text-amber-200' : 'bg-amber-50 border-amber-300 text-amber-800'}`}>
                    {feVisor.aviso}
                  </div>
                )}
                <TicketReceipt venta={ventaActual} />
              </>
            ) : (
              <div className="animate-pulse space-y-3 py-2">
                <div className={`h-24 rounded-xl ${darkMode ? 'bg-slate-800' : 'bg-gray-100'}`} />
                <div className={`h-4 rounded ${darkMode ? 'bg-slate-800' : 'bg-gray-100'} w-3/4 mx-auto`} />
                <div className={`h-4 rounded ${darkMode ? 'bg-slate-800' : 'bg-gray-100'} w-1/2 mx-auto`} />
                <div className={`h-40 rounded-xl ${darkMode ? 'bg-slate-800' : 'bg-gray-100'}`} />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Factura electrónica aceptada: su tirilla para la térmica, el envío al
          cliente y, desde ahí, la factura carta en el visor. Reemplaza a la
          tirilla normal del cobro. */}
      {/* La tirilla electrónica aparece dentro del visor del cobro; si el cajero
          ya lo había cerrado cuando la DIAN contestó, sale en su propia ventana. */}
      {facturaDianVista && tirillaSuelta && !cartaDianAbierta && (
        <TirillaFacturaElectronica
          factura={facturaDianVista}
          onCerrar={() => { setTirillaSuelta(false); setFacturaDianVista(null); }}
          onVerCarta={() => setCartaDianAbierta(true)}
        />
      )}
      <ModalVistaFactura
        abierta={!!facturaDianVista && cartaDianAbierta}
        onCerrar={() => setCartaDianAbierta(false)}
        titulo={facturaDianVista?.numeroFactura || ''}
        obtenerDatos={() => datosPdfFacturaDianCompletos(facturaDianVista!)}
      />

      {/* Modal de Confirmación para Métodos de Pago Simples */}
      <AnimatePresence>
        {metodoPagoSimple && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            style={{ willChange: 'opacity' }}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[60] flex items-center justify-center p-4"
            onClick={() => { setMetodoPagoSimple(null); setShowPagoModal(true); }}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              style={{ willChange: 'transform, opacity' }}
              onClick={(e) => e.stopPropagation()}
              className={`max-w-md w-full rounded-3xl p-8 ${
                darkMode ? 'bg-slate-900 border-2 border-slate-700' : 'bg-white'
              }`}
            >
              <div className="text-center mb-6">
                {metodoPagoSimple === 'tarjeta' && (
                  <>
                    <div className="w-20 h-20 bg-gradient-to-br from-blue-500 to-blue-600 rounded-full flex items-center justify-center mx-auto mb-4">
                      <CreditCard className="w-10 h-10 text-white" />
                    </div>
                    <h3 className={`text-2xl font-bold mb-2 ${darkMode ? 'text-white' : 'text-gray-900'}`}>
                      Confirmar Pago con Tarjeta
                    </h3>
                  </>
                )}
                {metodoPagoSimple === 'rappi' && (
                  <>
                    <div className="w-20 h-20 bg-gradient-to-br from-orange-500 to-orange-600 rounded-full flex items-center justify-center mx-auto mb-4">
                      <Bike className="w-10 h-10 text-white" />
                    </div>
                    <h3 className={`text-2xl font-bold mb-2 ${darkMode ? 'text-white' : 'text-gray-900'}`}>
                      Confirmar Pago con Rappi
                    </h3>
                  </>
                )}
                <p className={`text-lg ${darkMode ? 'text-gray-400' : 'text-gray-600'}`}>
                  ¿Confirmas que la transacción se realizará por {metodoPagoSimple === 'tarjeta' ? 'tarjeta' : metodoPagoSimple}?
                </p>
              </div>

              <div className={`p-6 rounded-2xl mb-6 ${
                darkMode ? 'bg-slate-800' : 'bg-gray-50'
              }`}>
                <div className="text-center">
                  <p className={`text-sm mb-2 ${darkMode ? 'text-gray-400' : 'text-gray-600'}`}>
                    Total a cobrar:
                  </p>
                  <div className="text-5xl font-bold bg-gradient-to-r from-emerald-500 to-emerald-600 bg-clip-text text-transparent">
                    ${calcularTotal().toLocaleString('es-CO')}
                  </div>
                </div>
              </div>

              <div className="flex gap-3">
                <Button
                  onClick={() => { setMetodoPagoSimple(null); setShowPagoModal(true); }}
                  variant="outline"
                  className="flex-1 rounded-2xl h-14 text-lg"
                >
                  Cancelar
                </Button>
                <Button
                  onClick={() => {
                    procesarVenta(metodoPagoSimple);
                    setMetodoPagoSimple(null);
                    setShowPagoModal(false);
                  }}
                  disabled={procesandoPago}
                  className="flex-1 rounded-2xl h-14 text-lg bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-700 disabled:opacity-40"
                >
                  Confirmar Pago
                </Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal de verificación de pago (Nequi/Daviplata/Transferencia) con CODEC Verify
          — montado solo mientras está visible, ver comentario de FIX rendimiento arriba. */}
      {showVerificacionPagoModal && (
        <Suspense fallback={null}>
          <NequiVerifyModal
            visible={showVerificacionPagoModal}
            entidad={entidadVerificacion}
            monto={calcularTotal()}
            darkMode={darkMode}
            cajeroNombre={usuarioActual?.nombreCompleto || usuarioActual?.username || 'Cajero'}
            numeroFactura={facturaId}
            onPagoDetectado={(pago) => {
              if (onUpdateInfo && facturaId) {
                onUpdateInfo(facturaId, { pagoListo: true, pagoInfo: { monto: pago.monto, entidad: pago.banco } });
              }
            }}
            onCancelar={() => { setShowVerificacionPagoModal(false); setShowPagoModal(true); }}
            onCerrar={() => { setShowVerificacionPagoModal(false); setShowPagoModal(false); }}
            onConfirmar={() => {
              setShowVerificacionPagoModal(false);
              procesarVenta(entidadVerificacion);
              setShowPagoModal(false);
            }}
          />
        </Suspense>
      )}

      {/* Modal de Pago Mixto — montado solo mientras está abierto */}
      {showPagoMixtoModal && (
        <Suspense fallback={null}>
          <PagoMixtoModal
            isOpen={showPagoMixtoModal}
            onClose={() => setShowPagoMixtoModal(false)}
            totalVenta={calcularTotal()}
            subtotal={calcularSubtotal()}
            iva={calcularIVA()}
            porcentajeIVA={obtenerConfigIVA().porcentajeIVA}
            ivaHabilitado={obtenerConfigIVA().ivaHabilitado}
            darkMode={darkMode}
            onConfirm={(detalles) => {
              // Convertir objeto PagoMixtoDetalle a array para handlePagoMixto
              const detallesArray: any[] = [];
              if (detalles.efectivo) detallesArray.push({ metodo: 'efectivo', monto: detalles.efectivo });
              if (detalles.tarjeta) detallesArray.push({ metodo: 'tarjeta', monto: detalles.tarjeta });
              if (detalles.nequi) detallesArray.push({ metodo: 'nequi', monto: detalles.nequi });
              if (detalles.daviplata) detallesArray.push({ metodo: 'daviplata', monto: detalles.daviplata });
              if (detalles.transferencia) detallesArray.push({ metodo: 'transferencia', monto: detalles.transferencia });

              handlePagoMixto(detallesArray);
              setShowPagoMixtoModal(false);
            }}
          />
        </Suspense>
      )}

      {/* Modal de Venta a Cartera (crédito a cliente) — montado solo mientras está abierto */}
      {showVentaCarteraModal && (
        <Suspense fallback={null}>
          <ModalVentaCartera
            isOpen={showVentaCarteraModal}
            onClose={() => setShowVentaCarteraModal(false)}
            totalVenta={calcularTotal()}
            diasCreditoDefault={(() => {
              try {
                const cfg = leerConfigEmpresaCacheada();
                return Number(cfg.carteraDiasCredito) || 30;
              } catch { return 30; }
            })()}
            onConfirm={(datos) => { handleVentaCartera(datos); }}
          />
        </Suspense>
      )}

      {/* Sistema de Notificaciones Anti-Fraude */}
      <NotificacionesAntiFraude />

      {/* Modal de Producto Nuevo con Auto-Completado */}
      {showProductoNuevoModal && (
        <ProductoNuevoAutoModal
          codigoBarras={codigoNoEncontrado}
          onClose={() => {
            setShowProductoNuevoModal(false);
            setCodigoNoEncontrado('');
          }}
          onSave={handleGuardarProductoNuevo}
        />
      )}

      {/* ── Panel de Zoom rápido ── */}
      <AnimatePresence>
        {showZoomPanel && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[200] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setShowZoomPanel(false)}
          >
            <motion.div
              initial={{ scale: 0.92, opacity: 0, y: 16 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.92, opacity: 0 }}
              transition={{ type: 'spring', damping: 22, stiffness: 280 }}
              onClick={e => e.stopPropagation()}
              className={`w-full max-w-sm rounded-3xl shadow-2xl p-6 space-y-5 ${darkMode ? 'bg-slate-900 border border-slate-700' : 'bg-white border border-slate-200'}`}
            >
              {/* Header */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center shadow-lg">
                    <ScanEye className="w-5 h-5 text-white" />
                  </div>
                  <div>
                    <p className={`font-black text-base ${darkMode ? 'text-white' : 'text-slate-900'}`}>Escala de pantalla</p>
                    <p className={`text-xs ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                      {window.screen.width}×{window.screen.height} · DPR {(window.devicePixelRatio||1).toFixed(1)}×
                    </p>
                  </div>
                </div>
                <button onClick={() => setShowZoomPanel(false)} className={`p-1.5 rounded-xl transition-colors ${darkMode ? 'text-slate-400 hover:bg-slate-800' : 'text-slate-400 hover:bg-slate-100'}`}>
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Auto-ajustar */}
              <button
                type="button"
                onClick={() => { autoAjustarZoom(); setShowZoomPanel(false); }}
                className="w-full rounded-2xl py-3.5 px-5 bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 active:scale-[0.98] transition-all shadow-lg text-white font-black text-sm flex items-center justify-center gap-2"
              >
                <ScanEye className="w-4 h-4" />
                Auto-ajustar para este monitor
                <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-white/20">
                  → {Math.round(calcularZoomOptimo() * 100)}%
                </span>
              </button>

              {/* Presets */}
              <div className="grid grid-cols-4 gap-2">
                {([0.80, 1.00, 1.15, 1.30] as const).map(pct => (
                  <button key={pct} type="button" onClick={() => aplicarZoom(pct)}
                    className={`rounded-xl py-2.5 text-center transition-all hover:scale-105 active:scale-95 border-2 ${Math.abs(uiScale - pct) < 0.04 ? 'border-violet-500 bg-violet-600 text-white' : darkMode ? 'border-slate-700 bg-slate-800 text-slate-300' : 'border-slate-200 bg-slate-50 text-slate-700'}`}>
                    <p className="font-black text-sm">{Math.round(pct * 100)}%</p>
                    <p className={`text-[10px] mt-0.5 ${Math.abs(uiScale - pct) < 0.04 ? 'text-white/70' : darkMode ? 'text-slate-500' : 'text-slate-400'}`}>
                      {pct === 0.80 ? 'Pequeño' : pct === 1.00 ? 'Normal' : pct === 1.15 ? 'Grande' : '4K'}
                    </p>
                  </button>
                ))}
              </div>

              {/* Terminal cuadrada (4:3, p. ej. SAT de 1024×768): zoom a la medida del ancho y pantalla completa */}
              <button
                type="button"
                onClick={() => { void ajustarTerminalCuadrada(); setShowZoomPanel(false); }}
                className={`w-full rounded-2xl py-3 px-4 border-2 text-left flex items-center gap-3 transition-all active:scale-[0.98] ${darkMode ? 'border-slate-700 bg-slate-800 hover:border-violet-500 text-slate-200' : 'border-slate-200 bg-slate-50 hover:border-violet-400 text-slate-700'}`}
              >
                <span className={`w-9 h-9 rounded-lg border-2 shrink-0 ${darkMode ? 'border-violet-400' : 'border-violet-500'}`} aria-hidden />
                <span className="flex-1">
                  <span className="block font-black text-sm">Terminal cuadrada</span>
                  <span className={`block text-[11px] ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>Pantallas 4:3 como 1024×768: pantalla completa y zoom a la medida</span>
                </span>
                <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-violet-600 text-white">{Math.round(zoomTerminalCuadrada() * 100)}%</span>
              </button>

              {/* Slider fino */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className={`text-xs font-semibold ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>Ajuste fino</p>
                  <span className={`text-xs font-black px-2.5 py-1 rounded-full ${darkMode ? 'bg-slate-800 text-violet-400' : 'bg-violet-100 text-violet-700'}`}>{Math.round(zoomSlider * 100)}%</span>
                </div>
                <input type="range" min="50" max="180" step="1"
                  value={Math.round(zoomSlider * 100)}
                  onChange={e => setZoomSlider(parseFloat((Number(e.target.value) / 100).toFixed(2)))}
                  className="w-full h-2 rounded-full accent-violet-600 cursor-pointer"
                />
                <div className="flex gap-2">
                  <button type="button" onClick={() => { aplicarZoom(zoomSlider); setShowZoomPanel(false); }}
                    className="flex-1 h-9 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-bold text-sm flex items-center justify-center gap-1.5 transition-colors">
                    <Maximize2 className="w-3.5 h-3.5" />Aplicar
                  </button>
                  <button type="button" onClick={() => { aplicarZoom(1); }}
                    className={`h-9 px-4 rounded-xl font-bold text-sm border transition-colors flex items-center gap-1.5 ${darkMode ? 'border-slate-600 text-slate-300 hover:bg-slate-800' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}>
                    <RotateCcw className="w-3.5 h-3.5" />100%
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Modal: Sin apertura de caja (cajero) ── */}
      <AnimatePresence>
        {showSinCajaModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[400] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0, y: 16 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0 }}
              transition={{ type: 'spring', damping: 22, stiffness: 280 }}
              className={`w-full max-w-sm rounded-3xl shadow-2xl p-6 space-y-4 ${darkMode ? 'bg-slate-900 border border-slate-700' : 'bg-white border border-slate-200'}`}
            >
              <div className={`w-14 h-14 rounded-2xl flex items-center justify-center mx-auto ${darkMode ? 'bg-amber-500/20' : 'bg-amber-100'}`}>
                <Vault className="w-7 h-7 text-amber-500" />
              </div>
              <div className="text-center">
                <h3 className={`text-lg font-black mb-2 ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                  Sin Apertura de Caja
                </h3>
                <p className={`text-sm ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                  No hay una sesión de caja activa para este turno. Para control de arqueo se recomienda abrir caja, pero puedes continuar igualmente.
                </p>
              </div>
              <div className="space-y-2 pt-1">
                <Button
                  onClick={() => { setShowSinCajaModal(false); continuarSinCajaRef.current = null; navigate('/cierre-caja'); }}
                  className="w-full bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-700 h-11 font-bold rounded-xl"
                >
                  Ir a Apertura de Caja
                </Button>
                <Button
                  onClick={() => { const fn = continuarSinCajaRef.current; continuarSinCajaRef.current = null; setShowSinCajaModal(false); fn?.(); }}
                  variant="outline"
                  className={`w-full h-11 font-bold rounded-xl border-2 ${darkMode ? 'border-slate-600 text-slate-300 hover:bg-slate-800' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}
                >
                  Continuar sin abrir caja
                </Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Popup de bienvenida (primera vez) ── */}
      <AnimatePresence>
        {showZoomWelcome && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[300] bg-black/70 backdrop-blur-md flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.88, opacity: 0, y: 24 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.88, opacity: 0 }}
              transition={{ type: 'spring', damping: 20, stiffness: 260, delay: 0.05 }}
              className={`w-full max-w-md rounded-3xl shadow-2xl overflow-hidden ${darkMode ? 'bg-slate-900 border border-slate-700' : 'bg-white border border-slate-200'}`}
            >
              {/* Banner */}
              <div className="bg-gradient-to-br from-violet-600 via-indigo-600 to-purple-700 p-6 text-center">
                <div className="w-16 h-16 rounded-3xl bg-white/15 backdrop-blur-sm flex items-center justify-center mx-auto mb-3 shadow-xl">
                  <ScanEye className="w-8 h-8 text-white" />
                </div>
                <h2 className="text-xl font-black text-white">¡Ajusta tu pantalla!</h2>
                <p className="text-white/75 text-sm mt-1">Para que el POS se vea perfecto en tu monitor</p>
              </div>

              {/* Body */}
              <div className="p-6 space-y-4">
                {/* Info del monitor */}
                <div className={`rounded-2xl p-4 grid grid-cols-2 gap-3 ${darkMode ? 'bg-slate-800' : 'bg-slate-50'}`}>
                  {[
                    { label: 'Resolución', value: `${window.screen.width}×${window.screen.height}` },
                    { label: 'Escala SO', value: `${Math.round((window.devicePixelRatio || 1) * 100)}%` },
                    { label: 'Zoom recomendado', value: `${Math.round(calcularZoomOptimo() * 100)}%` },
                    { label: 'Zoom actual', value: `${Math.round(uiScale * 100)}%` },
                  ].map(({ label, value }) => (
                    <div key={label} className={`rounded-xl p-2.5 text-center ${darkMode ? 'bg-slate-700' : 'bg-white'} border ${darkMode ? 'border-slate-600' : 'border-slate-200'}`}>
                      <p className={`text-[10px] font-bold uppercase tracking-widest ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>{label}</p>
                      <p className={`text-sm font-black mt-0.5 ${darkMode ? 'text-white' : 'text-slate-800'}`}>{value}</p>
                    </div>
                  ))}
                </div>

                {/* Botones */}
                <button
                  type="button"
                  onClick={() => { autoAjustarZoom(); setShowZoomWelcome(false); }}
                  className="w-full rounded-2xl py-4 bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 active:scale-[0.98] transition-all shadow-lg text-white font-black text-base flex items-center justify-center gap-2"
                >
                  <ScanEye className="w-5 h-5" />
                  Auto-ajustar al {Math.round(calcularZoomOptimo() * 100)}%
                </button>

                <div className="grid grid-cols-3 gap-2">
                  {([0.85, 1.00, 1.15] as const).map(pct => (
                    <button key={pct} type="button"
                      onClick={async () => { await aplicarZoom(pct); localStorage.setItem(ZOOM_WELCOMED_KEY, '1'); setShowZoomWelcome(false); toast.success(`Zoom ajustado al ${Math.round(pct * 100)}%`); }}
                      className={`rounded-2xl py-3 text-center border-2 transition-all hover:scale-105 active:scale-95 ${darkMode ? 'border-slate-700 bg-slate-800 text-slate-200 hover:border-violet-600' : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-violet-400'}`}>
                      <p className="font-black">{Math.round(pct * 100)}%</p>
                      <p className={`text-[10px] mt-0.5 ${darkMode ? 'text-slate-500' : 'text-slate-400'}`}>{pct < 1 ? 'Compacto' : pct === 1 ? 'Normal' : 'Grande'}</p>
                    </button>
                  ))}
                </div>

                <button type="button"
                  onClick={() => { localStorage.setItem(ZOOM_WELCOMED_KEY, '1'); setShowZoomWelcome(false); }}
                  className={`w-full py-2.5 rounded-xl text-sm font-semibold transition-colors ${darkMode ? 'text-slate-400 hover:text-slate-300 hover:bg-slate-800' : 'text-slate-500 hover:text-slate-700 hover:bg-slate-100'}`}>
                  Continuar sin ajustar
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <ModalQRTienda
        isOpen={showModalQRTienda}
        onClose={() => setShowModalQRTienda(false)}
        tienda={tiendaActual}
      />

      {/* 🛒 Carritos recientes — recuperar uno borrado sin querer */}
      <AnimatePresence>
        {showCarritosRecientes && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[300] bg-black/70 backdrop-blur-md flex items-center justify-center p-4"
            onClick={(e) => { if (e.target === e.currentTarget) setShowCarritosRecientes(false); }}
          >
            <motion.div
              initial={{ scale: 0.92, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.92, opacity: 0 }}
              className={`w-full max-w-md max-h-[80vh] flex flex-col rounded-3xl shadow-2xl overflow-hidden ${darkMode ? 'bg-slate-900 border border-slate-700' : 'bg-white border border-slate-200'}`}
            >
              <div className={`flex items-center justify-between p-5 border-b ${darkMode ? 'border-slate-700' : 'border-slate-200'}`}>
                <div>
                  <h2 className={`text-lg font-bold flex items-center gap-2 ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                    <History className="w-5 h-5" /> Carritos recientes
                  </h2>
                  <p className={`text-xs mt-0.5 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                    Últimos carritos que se vaciaron — por si alguno se borró sin querer
                  </p>
                </div>
                <button onClick={() => setShowCarritosRecientes(false)} className={darkMode ? 'text-slate-400' : 'text-slate-500'}>
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-2">
                {carritosRecientes.length === 0 ? (
                  <p className={`text-sm text-center py-10 ${darkMode ? 'text-slate-500' : 'text-slate-400'}`}>
                    Todavía no hay carritos guardados
                  </p>
                ) : carritosRecientes.map((cr) => (
                  <div key={cr.id} className={`rounded-xl border p-3 flex items-center justify-between gap-3 ${darkMode ? 'border-slate-700 bg-slate-800/60' : 'border-slate-200 bg-slate-50'}`}>
                    <div className="min-w-0">
                      <p className={`text-sm font-semibold ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                        {cr.cantidadItems} producto{cr.cantidadItems === 1 ? '' : 's'} · ${Math.round(cr.total).toLocaleString('es-CO')}
                      </p>
                      <p className={`text-xs ${darkMode ? 'text-slate-500' : 'text-slate-400'}`}>
                        {new Date(cr.fecha).toLocaleString('es-CO', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      onClick={() => {
                        setCarrito(cr.items);
                        setShowCarritosRecientes(false);
                        toast.success('Carrito restaurado');
                      }}
                      className="shrink-0"
                    >
                      Restaurar
                    </Button>
                  </div>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
