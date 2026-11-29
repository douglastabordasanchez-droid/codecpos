/**
 * Aviso de que el logo del negocio cambió en la web o el celular. Los
 * generadores de factura y tirilla guardan los datos del negocio unos minutos;
 * con este aviso los olvidan y la siguiente factura sale con el logo nuevo.
 */
export const EVENTO_LOGO_NEGOCIO = 'codecpos:logo-negocio';

export function avisarLogoNegocioCambiado() {
  window.dispatchEvent(new CustomEvent(EVENTO_LOGO_NEGOCIO));
}

export function alCambiarLogoNegocio(olvidar: () => void) {
  if (typeof window !== 'undefined') window.addEventListener(EVENTO_LOGO_NEGOCIO, olvidar);
}
