/**
 * Lector de códigos de barras con la cámara del celular, más sensible.
 *
 * 1. Pide la cámara trasera en alta resolución (1920×1080 ideal) y con
 *    enfoque continuo: con 640×480 y foco fijo, los códigos pequeños o
 *    brillantes no se alcanzan a leer.
 * 2. Si el navegador trae el detector nativo (BarcodeDetector, el mismo motor
 *    de Google en Chrome y en la app Android), se usa ese: lee de lado, con
 *    poca luz y códigos pequeños, unas 8 veces por segundo.
 * 3. Si no, usa ZXing con TRY_HARDER y solo los formatos de productos, que
 *    también mejora mucho frente a la configuración por defecto.
 *
 * Devuelve cómo detenerlo y, si la cámara lo permite, cómo prender la linterna.
 */
import { BrowserMultiFormatReader } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';

export interface LectorCamara {
  detener: () => void;
  /** Solo si la cámara tiene linterna. */
  linterna?: (prender: boolean) => Promise<void>;
}

const FORMATOS_NATIVOS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'code_93', 'itf', 'codabar', 'qr_code', 'data_matrix'];
const FORMATOS_ZXING = [
  BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E, BarcodeFormat.CODE_128,
  BarcodeFormat.CODE_39, BarcodeFormat.CODE_93, BarcodeFormat.ITF, BarcodeFormat.CODABAR, BarcodeFormat.QR_CODE,
  BarcodeFormat.DATA_MATRIX,
];

async function abrirCamara(): Promise<MediaStream> {
  const base: MediaTrackConstraints = { facingMode: { ideal: 'environment' } };
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: { ...base, width: { ideal: 1920 }, height: { ideal: 1080 } },
      audio: false,
    });
  } catch (e: any) {
    if (e?.name === 'NotAllowedError' || e?.name === 'NotFoundError') throw e;
    return navigator.mediaDevices.getUserMedia({ video: base, audio: false });
  }
}

async function enfocar(track: MediaStreamTrack) {
  const cap: any = (track as any).getCapabilities?.() || {};
  const avanzado: any[] = [];
  if (Array.isArray(cap.focusMode) && cap.focusMode.includes('continuous')) avanzado.push({ focusMode: 'continuous' });
  if (Array.isArray(cap.exposureMode) && cap.exposureMode.includes('continuous')) avanzado.push({ exposureMode: 'continuous' });
  if (avanzado.length) await track.applyConstraints({ advanced: avanzado } as any).catch(() => {});
}

async function detectorNativo(): Promise<any | null> {
  const BD = (window as any).BarcodeDetector;
  if (!BD) return null;
  try {
    const soportados: string[] = await BD.getSupportedFormats();
    const formatos = FORMATOS_NATIVOS.filter((f) => soportados.includes(f));
    return formatos.length ? new BD({ formats: formatos }) : null;
  } catch {
    return null;
  }
}

export async function iniciarLectorCamara(
  video: HTMLVideoElement,
  alLeer: (codigo: string) => void,
): Promise<LectorCamara> {
  const stream = await abrirCamara();
  const track = stream.getVideoTracks()[0];
  await enfocar(track);
  video.srcObject = stream;
  video.setAttribute('playsinline', 'true');
  video.muted = true;
  await video.play().catch(() => {});

  let activo = true;
  let leido = false;
  const entregar = (codigo: string) => {
    if (!activo || leido || !codigo) return;
    leido = true;
    try { navigator.vibrate?.(60); } catch { /* sin vibración */ }
    alLeer(codigo.trim());
  };

  let detenerZxing: (() => void) | null = null;
  const nativo = await detectorNativo();
  if (nativo) {
    const ciclo = async () => {
      if (!activo || leido) return;
      try {
        if (video.readyState >= 2) {
          const codigos = await nativo.detect(video);
          const valor = codigos?.find((c: any) => c?.rawValue)?.rawValue;
          if (valor) { entregar(valor); return; }
        }
      } catch { /* cuadro no listo: se intenta con el siguiente */ }
      window.setTimeout(ciclo, 120);
    };
    ciclo();
  } else {
    const hints = new Map<DecodeHintType, unknown>();
    hints.set(DecodeHintType.TRY_HARDER, true);
    hints.set(DecodeHintType.POSSIBLE_FORMATS, FORMATOS_ZXING);
    const lector = new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 80, delayBetweenScanSuccess: 500 });
    const controles = await lector.decodeFromStream(stream, video, (resultado) => {
      if (resultado) entregar(resultado.getText());
    });
    detenerZxing = () => controles.stop();
  }

  const cap: any = (track as any).getCapabilities?.() || {};
  return {
    detener: () => {
      activo = false;
      detenerZxing?.();
      stream.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
    },
    linterna: cap.torch
      ? (prender: boolean) => track.applyConstraints({ advanced: [{ torch: prender }] } as any).catch(() => {})
      : undefined,
  };
}

/** Mensaje claro para los errores de cámara más comunes. */
export function mensajeErrorCamara(e: any): string {
  if (e?.name === 'NotAllowedError') return 'Permiso de cámara denegado. Actívalo en los ajustes del navegador o de la app para este sitio y vuelve a intentar.';
  if (e?.name === 'NotFoundError') return 'No se encontró ninguna cámara en este dispositivo.';
  if (e?.name === 'NotReadableError') return 'Otra app está usando la cámara. Ciérrala y vuelve a intentar.';
  return e?.message || 'No se pudo abrir la cámara';
}
