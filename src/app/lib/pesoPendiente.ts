/**
 * Producto pesado desde una pantalla distinta a la caja: se guarda aquí, se
 * abre la caja y ella lo pone en el carrito (POSPageNew). Va en sessionStorage
 * para que no reaparezca al abrir el programa otro día.
 */
const CLAVE = 'codecpos_pesos_pendientes';

export interface PesoPendiente { id: string; kg: number }

function leer(): PesoPendiente[] {
  try {
    const l = JSON.parse(sessionStorage.getItem(CLAVE) || '[]');
    return Array.isArray(l) ? l.filter((x) => x?.id && Number(x.kg) > 0) : [];
  } catch { return []; }
}

export function dejarPesoPendiente(id: string, kg: number): void {
  try { sessionStorage.setItem(CLAVE, JSON.stringify([...leer(), { id, kg }])); } catch { /* sin almacenamiento */ }
}

/** Los entrega una sola vez. */
export function tomarPesosPendientes(): PesoPendiente[] {
  const l = leer();
  if (l.length > 0) { try { sessionStorage.removeItem(CLAVE); } catch { /* sin almacenamiento */ } }
  return l;
}
