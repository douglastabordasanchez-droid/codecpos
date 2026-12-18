/**
 * Paquete que se le entrega al comprador de una factura aprobada: un ZIP con
 * el AttachedDocument firmado (factura + validación de la DIAN) y el PDF.
 *
 * Si la factura se emitió antes de que se guardara el ApplicationResponse,
 * se le pide a la DIAN con GetStatus y se deja guardado para la próxima vez.
 */
import { zipSync } from 'fflate';
import { construirAttachedDocument, nombresArchivoEntrega } from './attachedDocument';
import { obtenerTransporteDian } from './transporteDian';
import { construirUrlQR } from './softwareSecurityCode';
import { actualizarEstadoFactura } from '../supabase/facturaElectronicaDianService';
import { generarFacturaPDF } from '../pdfGenerator';
import { datosPdfFacturaDianCompletos } from './representacionGrafica';
import type { FacturaElectronicaDian } from './types';

const deBase64Utf8 = (b64: string) => new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));

async function obtenerApplicationResponse(factura: FacturaElectronicaDian): Promise<string> {
  const guardado = factura.respuestaDian?.XmlBase64Bytes;
  if (typeof guardado === 'string' && guardado) return deBase64Utf8(guardado);

  const transporte = await obtenerTransporteDian(factura.perfilFiscalId);
  const respuesta = await transporte.consultarEstado(factura.perfilFiscalId, factura.emisor.ambiente ?? 'habilitacion', factura.cufe!);
  const b64 = (respuesta.crudo as Record<string, unknown> | undefined)?.XmlBase64Bytes;
  if (typeof b64 !== 'string' || !b64) {
    throw new Error('La DIAN no devolvió la validación de esta factura. Intenta de nuevo en unos minutos.');
  }
  const respuestaDian = { ...(factura.respuestaDian ?? {}), XmlBase64Bytes: b64 };
  await actualizarEstadoFactura(factura.id!, factura.estado, { respuestaDian }).catch(() => {});
  factura.respuestaDian = respuestaDian;
  return deBase64Utf8(b64);
}

const leer = (xml: string, nombre: string) =>
  xml.match(new RegExp(`<(?:\\w+:)?${nombre}(?:\\s[^>]*)?>([^<]*)</(?:\\w+:)?${nombre}>`))?.[1]?.trim();

/** Representación gráfica: el mismo PDF carta de las ventas, armado desde el XML firmado. */
async function pdfDeFactura(factura: FacturaElectronicaDian): Promise<Blob> {
  const { venta, config } = await datosPdfFacturaDianCompletos(factura);
  return generarFacturaPDF(venta, config);
}

export interface PaqueteEntrega {
  archivo: Blob;
  nombre: string;
  /** El PDF también suelto, para adjuntarlo aparte en el correo. */
  pdf: Blob;
  nombrePdf: string;
}

export async function prepararPaqueteEntrega(factura: FacturaElectronicaDian): Promise<PaqueteEntrega> {
  if (factura.estado !== 'accepted') throw new Error('Solo se entrega al cliente una factura aprobada por la DIAN');
  if (!factura.xml || !factura.cufe) throw new Error('Esta factura no tiene guardados su XML firmado o su CUFE');
  if (factura.tipoDocumento === 'documento_equivalente') return paqueteTiquetePos(factura);

  const xmlApplicationResponse = await obtenerApplicationResponse(factura);
  const ahora = new Date();
  const sinFirmar = construirAttachedDocument({
    xmlFactura: factura.xml,
    xmlApplicationResponse,
    numero: factura.numeroFactura,
    cufe: factura.cufe,
    ambiente: factura.emisor.ambiente ?? 'habilitacion',
    ahora,
  });

  const transporte = await obtenerTransporteDian(factura.perfilFiscalId);
  const [firmado, pdf] = await Promise.all([
    transporte.firmar({ perfilFiscalId: factura.perfilFiscalId, ambiente: factura.emisor.ambiente ?? 'habilitacion', numero: factura.numeroFactura, xml: sinFirmar }),
    pdfDeFactura(factura),
  ]);

  const consecutivo = Number(factura.numeroFactura.replace(/^\D+/, '')) || 0;
  const nombres = nombresArchivoEntrega(factura.emisor.nit || '', consecutivo, ahora);
  const zip = zipSync({
    [nombres.xml]: new TextEncoder().encode(firmado),
    [`${factura.numeroFactura}.pdf`]: new Uint8Array(await pdf.arrayBuffer()),
  });
  return {
    archivo: new Blob([zip as Uint8Array<ArrayBuffer>], { type: 'application/zip' }),
    nombre: nombres.zip,
    pdf,
    nombrePdf: `${factura.numeroFactura}.pdf`,
  };
}

/**
 * Tiquete POS electrónico (documento equivalente): el contenedor firmado
 * (AttachedDocument) es de la factura de venta. Al comprador se le entrega el
 * tiquete tal como lo validó la DIAN (XML firmado), la validación de la DIAN
 * si está guardada, y el PDF con el CUDE y el QR.
 * Manantiales, 2026-12-18: el correo del MANA2 fallaba con el error del contenedor.
 */
async function paqueteTiquetePos(factura: FacturaElectronicaDian): Promise<PaqueteEntrega> {
  const pdf = await pdfDeFactura(factura);
  const archivos: Record<string, Uint8Array> = {
    [`${factura.numeroFactura}.xml`]: new TextEncoder().encode(factura.xml!),
    [`${factura.numeroFactura}.pdf`]: new Uint8Array(await pdf.arrayBuffer()),
  };
  const validacion = factura.respuestaDian?.XmlBase64Bytes;
  if (typeof validacion === 'string' && validacion) {
    archivos[`${factura.numeroFactura}-validacion-DIAN.xml`] = new TextEncoder().encode(deBase64Utf8(validacion));
  }
  const zip = zipSync(archivos);
  return {
    archivo: new Blob([zip as Uint8Array<ArrayBuffer>], { type: 'application/zip' }),
    nombre: `${factura.numeroFactura}.zip`,
    pdf,
    nombrePdf: `${factura.numeroFactura}.pdf`,
  };
}
