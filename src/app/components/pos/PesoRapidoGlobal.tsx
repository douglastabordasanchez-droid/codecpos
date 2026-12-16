/**
 * Ventana automática de la báscula en cualquier pantalla del programa, no solo
 * en la caja: al elegir el producto se abre la caja con él en el carrito.
 * También deja la báscula vigilada, para que se conecte sola al enchufarla.
 *
 * Solo para salsamentaria: los demás negocios con báscula (Mascotas) siguen
 * igual, con la ventana en la caja y en su módulo.
 *
 * En la caja y en Veterinaria no se muestra: cada una maneja su propio pesaje.
 */
import { useEffect, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { PesoRapido } from '../../../pwa/components/PesoRapido';
import { guardarConfigBascula, obtenerConfigBascula, vigilarBascula } from '../../../pwa/lib/basculaWeb';
import { useBusinessContext } from '../../contexts/BusinessContext';
import { usePOS } from '../../contexts/POSContext';
import { getCached } from '../../lib/cachedLocalStorage';
import { inventarioUniversalGuardado, productoEnSede } from '../../lib/inventarioSede';
import { getTiendaActivaId } from '../../lib/multitiendaService';
import { dejarPesoPendiente } from '../../lib/pesoPendiente';
import { promoCantidadDisponible } from '../../lib/promoPrecioCantidad';

const CON_PESAJE_PROPIO = ['/pos', '/veterinaria'];

/** Hay otra ventana encima (un cobro, un formulario): no se interrumpe. */
const hayVentanaAbierta = () => !!document.querySelector('[role="dialog"], .fixed.inset-0:not(.pointer-events-none)');

export function PesoRapidoGlobal() {
  const { pathname } = useLocation();
  const { tipoNegocio } = useBusinessContext();

  const esSalsamentaria = tipoNegocio === 'salsamentaria';

  useEffect(() => (esSalsamentaria ? vigilarBascula() : undefined), [esSalsamentaria]);

  // En una salsamentaria casi todo se pesa: la ventana viene encendida. Si la
  // apagan en Dispositivos queda en false y no se vuelve a encender.
  useEffect(() => {
    if (esSalsamentaria && obtenerConfigBascula().popupAlPesar === undefined) {
      guardarConfigBascula({ popupAlPesar: true });
    }
  }, [esSalsamentaria]);

  if (!esSalsamentaria || CON_PESAJE_PROPIO.includes(pathname)) return null;
  return <VentanaPeso key={pathname} />;
}

function VentanaPeso() {
  const navigate = useNavigate();
  const { darkMode } = usePOS();
  // Se lee al entrar a cada pantalla: un producto recién marcado por peso ya sale.
  const productos = useMemo(() => {
    const sede = getTiendaActivaId();
    const universal = inventarioUniversalGuardado();
    const lista = getCached<any[]>('pos-productos', []);
    return (Array.isArray(lista) ? lista : [])
      .filter((p) => (p.pesable || p.tipoProducto === 'granel') && productoEnSede(p.sedeDuena, sede, universal))
      .map((p) => ({
        id: p.id, nombre: p.nombre, codigo: p.codigo, precioKg: Number(p.precio) || 0,
        stockKg: p.stock > 0 ? p.stock : undefined,
        promo: promoCantidadDisponible(p.id, Number(p.precio) || 0),
      }));
  }, []);

  return (
    <PesoRapido
      claro={!darkMode}
      libras
      productos={productos}
      bloqueado={false}
      bloqueadoAhora={hayVentanaAbierta}
      onAgregar={(id, kg) => { dejarPesoPendiente(id, kg); navigate('/pos'); }}
    />
  );
}
