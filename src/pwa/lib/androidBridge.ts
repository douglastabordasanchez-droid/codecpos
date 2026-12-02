import { getSupabaseClient } from '../../app/lib/supabase/config';

/**
 * Puente hacia la app Android nativa "Codec Verify" (codec-verify-android/).
 * Esa app es un WebView que carga ESTA MISMA PWA — todas las pantallas y el
 * login son exactamente los mismos, sin duplicar nada. Lo único nuevo que
 * aporta la app nativa es un NotificationListenerService que lee las
 * notificaciones bancarias en tiempo real (algo que una PWA no puede hacer).
 *
 * Para que ese listener sepa a qué negocio pertenece, esta PWA le pasa el
 * webhook_token apenas hay una sesión activa — el usuario nunca ve un paso
 * de "emparejamiento" aparte: inicia sesión igual que siempre y, si está
 * corriendo dentro del WebView nativo, queda configurado solo.
 *
 * `window.AndroidCodecVerify` solo existe cuando el WebView lo inyecta
 * (ver codec-verify-android AndroidNotificationBridge) — en un navegador
 * normal o en Electron esto es `undefined` y todas las funciones de aquí
 * no hacen nada.
 */
interface AndroidCodecVerifyBridge {
  guardarSesion(webhookToken: string, nombreNegocio: string): void;
  cerrarSesion(): void;
  abrirAjustesNotificaciones(): void;
  pedirPermisoNotificaciones(): void;
  permisoNotificacionesConcedido(): boolean;
  avisarCambioComanda(titulo: string, cuerpo: string, estado: string, tag: string): void;
  autenticarConHuella(requestId: string): void;
  huellaDisponible(): boolean;
  /** Desde la versión 1.1.1 de la app: alerta de pago nativa (sonido fuerte y voz por el volumen de alarma). */
  avisarPago?(id: string, monto: number, titulo: string, cuerpo: string, frase: string, sonido: boolean, notificacion: boolean, voz: boolean): void;
  /** Desde la versión 1.1.1: guarda si este celular suena, notifica y habla los pagos (lo usa también el lector nativo). */
  configurarAlertasPago?(sonido: boolean, notificacion: boolean, voz: boolean): void;
  /** Desde la versión 1.1.4: Codec Verify encendido o apagado en el POS (apagado, el lector no lee nada). */
  configurarCodecVerify?(activo: boolean): void;
  /** Desde la versión 1.1.7: quita los avisos de la app de la barra (y el número del ícono). */
  limpiarNotificaciones?(): void;
  /** Desde la versión 1.5.0: anota en Mis finanzas lo que entra y sale de las billeteras de este celular. */
  activarFinanzas?(token: string): void;
  desactivarFinanzas?(): void;
  finanzasActivas?(): boolean;
  lectorConPermiso?(): boolean;
}

declare global {
  interface Window {
    AndroidCodecVerify?: AndroidCodecVerifyBridge;
    /** Llamado por MainActivity.kt (evaluateJavascript) cuando BiometricPrompt termina. */
    __codecVerifyHuellaCallback?: (requestId: string, ok: boolean) => void;
  }
}

const solicitudesHuellaPendientes: Record<string, (ok: boolean) => void> = {};

if (typeof window !== 'undefined') {
  window.__codecVerifyHuellaCallback = (requestId, ok) => {
    const resolver = solicitudesHuellaPendientes[requestId];
    if (resolver) {
      delete solicitudesHuellaPendientes[requestId];
      resolver(ok);
    }
  };
}

function getBridge(): AndroidCodecVerifyBridge | null {
  return typeof window !== 'undefined' && window.AndroidCodecVerify ? window.AndroidCodecVerify : null;
}

export const getAndroidBridge = getBridge;

/** Se llama cada vez que hay un empleado autenticado (login o restauración de sesión). */
export async function sincronizarSesionConAndroid(clienteId: string): Promise<void> {
  const bridge = getBridge();
  if (!bridge) return; // no estamos dentro del WebView nativo — no hay nada que hacer

  const client = getSupabaseClient();
  if (!client) return;

  const { data, error } = await client
    .from('clientes_pos')
    .select('webhook_token, nombre_negocio')
    .eq('id', clienteId)
    .maybeSingle();

  if (error || !data) return;
  const fila = data as { webhook_token: string | null; nombre_negocio: string | null };
  if (!fila.webhook_token) return; // negocio aún no tiene token generado — el listener simplemente no envía nada

  try {
    bridge.guardarSesion(fila.webhook_token, fila.nombre_negocio || '');
  } catch {
    /* la app nativa nunca debe romper la PWA si algo falla acá */
  }
  // Un solo paso: el correo de las facturas electrónicas también alimenta a Codec Verify
  // (lee ahí los avisos del banco). Solo con sesión de administrador; si no, no hace nada.
  void import('../../app/lib/dian/correoFacturas')
    .then((m) => m.conectarCodecVerifyConCorreoFacturas())
    .catch(() => { /* no es administrador o no hay correo de facturas */ });
}

export function cerrarSesionAndroid(): void {
  try {
    getBridge()?.cerrarSesion();
  } catch {
    /* no crítico */
  }
}

/** true solo cuando esta PWA corre dentro del WebView de la app nativa. */
export function estaEnAppAndroid(): boolean {
  return getBridge() !== null;
}

/** Abre el panel nativo (permisos de notificación + estado del listener) — antes era un ícono flotante aparte. */
export function abrirAjustesNotificacionesAndroid(): void {
  try {
    getBridge()?.abrirAjustesNotificaciones();
  } catch {
    /* no crítico */
  }
}

/** Solicita el permiso del sistema para los avisos de cocina dentro de la app Android. */
export function activarAvisosPedidosAndroid(): boolean | null {
  const bridge = getBridge();
  if (!bridge) return null;
  try {
    if (!bridge.permisoNotificacionesConcedido()) bridge.pedirPermisoNotificaciones();
    return bridge.permisoNotificacionesConcedido();
  } catch {
    return false;
  }
}

/** Entrega los avisos de comandas al canal de notificaciones nativo del teléfono. */
export function avisarCambioComandaAndroid(titulo: string, cuerpo: string, estado: string, tag: string): boolean {
  const bridge = getBridge();
  if (!bridge) return false;
  try {
    bridge.avisarCambioComanda(titulo, cuerpo, estado, tag);
    return true;
  } catch {
    return false;
  }
}

/**
 * Huella dactilar nativa (BiometricPrompt) — usada por huellaLock.ts SOLO
 * cuando estaEnAppAndroid() es true. El WebView de esta app no soporta
 * WebAuthn del navegador de forma confiable, así que dentro de la app
 * nativa se usa el diálogo de huella del propio sistema operativo en su
 * lugar (más simple y más confiable que intentar forzar WebAuthn en WebView).
 */
export function huellaDisponibleAndroid(): boolean {
  try {
    return getBridge()?.huellaDisponible() ?? false;
  } catch {
    return false;
  }
}

/** Se resuelve cuando MainActivity.kt llama de vuelta a __codecVerifyHuellaCallback, o a los 30s si nunca responde. */
export function autenticarConHuellaAndroid(): Promise<boolean> {
  return new Promise((resolve) => {
    const bridge = getBridge();
    if (!bridge) {
      resolve(false);
      return;
    }

    const requestId = crypto.randomUUID();
    const timeoutId = setTimeout(() => {
      delete solicitudesHuellaPendientes[requestId];
      resolve(false);
    }, 30000);

    solicitudesHuellaPendientes[requestId] = (ok) => {
      clearTimeout(timeoutId);
      resolve(ok);
    };

    try {
      bridge.autenticarConHuella(requestId);
    } catch {
      clearTimeout(timeoutId);
      delete solicitudesHuellaPendientes[requestId];
      resolve(false);
    }
  });
}

/**
 * Se abrieron las alertas (campanita): se quitan los avisos de la app de la
 * barra y el número sobre el ícono, en la app Android y en la web instalada.
 */
export async function limpiarAvisosDelIcono(): Promise<void> {
  try { getBridge()?.limpiarNotificaciones?.(); } catch { /* app vieja */ }
  try { await (navigator as Navigator & { clearAppBadge?: () => Promise<void> }).clearAppBadge?.(); } catch { /* sin soporte */ }
  try {
    const registro = await navigator.serviceWorker?.getRegistration();
    (await registro?.getNotifications())?.forEach((n) => n.close());
  } catch { /* sin service worker */ }
}

/**
 * Lectura de billeteras para Mis finanzas (app 1.5.0 en adelante).
 * 'sin_app': no estamos en la app Android; 'actualizar': la app es vieja.
 */
export function estadoLecturaFinanzas(): 'sin_app' | 'actualizar' | 'activa' | 'apagada' {
  const b = getBridge();
  if (!b) return 'sin_app';
  if (typeof b.activarFinanzas !== 'function' || typeof b.finanzasActivas !== 'function') return 'actualizar';
  try { return b.finanzasActivas() ? 'activa' : 'apagada'; } catch { return 'apagada'; }
}

export function activarLecturaFinanzas(token: string): boolean {
  try { getBridge()?.activarFinanzas?.(token); return true; } catch { return false; }
}

/** ¿La app tiene permiso de leer notificaciones? null: la app es vieja y no lo sabe decir. */
export function lectorConPermiso(): boolean | null {
  const b = getBridge();
  if (typeof b?.lectorConPermiso !== 'function') return null;
  try { return !!b.lectorConPermiso(); } catch { return null; }
}

export function desactivarLecturaFinanzas(): void {
  try { getBridge()?.desactivarFinanzas?.(); } catch { /* no crítico */ }
}
