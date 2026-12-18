-- Codec Verify: el SMS de Nequi Negocios dice «Tu negocio X recibio $5 de ...»
-- (Manantiales, 2026-12-18) y no se reconocía como entrada de dinero.
CREATE OR REPLACE FUNCTION public.clasificar_aviso_pago(p_texto text, OUT clasificacion text, OUT motivo text)
 RETURNS record
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
declare
  t text;
  m text;
begin
  -- Minúsculas y sin tildes: "envió", "Envio" y "ENVÍO" se leen igual.
  t := lower(translate(coalesce(p_texto, ''), 'ÁÉÍÓÚÜÑáéíóúüñ¡¿', 'AEIOUUNaeiouun  '));
  t := regexp_replace(t, '\s+', ' ', 'g');

  -- 0) Aviso del propio Codec POS (push de pago recibido, voz, página web): nunca es un pago nuevo.
  m := substring(t from '(pos\.codecstudio\.online|codecpos|codec pos|codec verify|codecstudio)');
  if m is not null or t ~ '^pago recibido \$?[0-9.,]+ \| has recibido un pago' then
    clasificacion := 'otro';
    motivo := 'es un aviso de Codec POS, no del banco';
    return;
  end if;

  -- a) Evidencia de que el dinero SALIÓ (o el movimiento falló): gana siempre.
  m := substring(t from '(enviaste|has enviado|le enviaste|transferiste|has transferido|transferencia enviada|transferencia realizada|transferencia exitosa a|pagaste|pasaste|has pagado|has realizado un pago|realizaste|hiciste (un|una) (pago|compra|transferencia|envio|retiro)|pago realizado|pago exitoso|pago aprobado|tu pago|recibimos tu|compraste|compra (en|aprobada|rechazada|por|exitosa|realizada)|retiraste|retiro (en|de|por|exitoso)|sacaste|se debito|debitamos|debito (de|por|en|automatico)|te cobramos|cobro (de|por)|cuota de manejo|salio de tu|salida de dinero|recarga (exitosa|de)|recargaste|fondos insuficientes|saldo insuficiente|rechazad[ao]|declinad[ao]|no procesad[ao]|no fue posible|no se pudo|fallid[ao]|envio exitoso|tu plata llego|ya esta en el nequi destino|nequi destino|llego a su destino)');
  if m is not null then
    clasificacion := 'enviado';
    motivo := 'dice "' || m || '"';
    return;
  end if;

  -- b) Avisos que no son un movimiento de dinero aunque usen "recibiste" o "te enviaron".
  m := substring(t from '(solicitud|te pidi|te esta pidiendo|pidiendo plata|cobrarte|codigo de (seguridad|verificacion|acceso)|tu codigo|clave dinamica|contrasena|token|inicio de sesion|iniciaste sesion|ingresaste|nuevo dispositivo|alerta de seguridad|promo|descuento|cashback|puntos|\ybono de|gana |sorteo|credito aprobado|prestamo|monedas|gemas|diamantes|millas|cupon|recompensa)');
  if m is not null then
    clasificacion := 'otro';
    motivo := 'no es un pago, dice "' || m || '"';
    return;
  end if;

  -- c) Evidencia de que el dinero ENTRÓ.
  m := substring(t from '(recibiste|has recibido|te enviaron|te envio|te transfirieron|te transfirio|te llego|te llegaron|te pasaron|te paso|te consignaron|te consigno|te abonaron|te abono|te depositaron|te deposito|te pagaron|te pago|pago recibido|dinero recibido|plata recibida|transferencia recibida|abono recibido|abono a tu|abonamos|consignacion (exitosa|recibida)|entrada de dinero|ingreso de dinero|tu (cuenta|nequi|daviplata|llave) recibio|te mandaron|te mando|te giraron|te giro|te acreditaron|se acredito|se acreditaron|acreditamos|nuevo ingreso|tienes un ingreso|ingreso a tu|entro dinero|entro plata|te entro|transferencia entrante|envio recibido|deposito recibido|giro recibido|negocio [^$]{0,80}recibio|recibio \$)');
  if m is not null then
    clasificacion := 'recibido';
    motivo := 'dice "' || m || '"';
    return;
  end if;

  clasificacion := 'otro';
  motivo := 'no dice que entró dinero';
end;
$function$
;
