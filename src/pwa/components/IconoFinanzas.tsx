/**
 * Íconos de Mis finanzas (en lugar de emojis): cada categoría y atajo tiene
 * un ícono de lucide dentro de una pastilla de color, igual en celular y web.
 */
import {
  ShoppingCart, House, Lightbulb, Bus, HeartPulse, BookOpen, UtensilsCrossed, Clapperboard, Shirt, Smartphone, Baby, Send,
  CreditCard, Package, Coffee, Church, Repeat, Building2, Briefcase, Wrench, Handshake, Landmark, Users, Server, Megaphone,
  Hammer, Car, Receipt, Truck, Banknote, HandCoins, Gift, Croissant, CakeSlice, Candy, Fuel, Beer, Pill, Mail, CalendarCheck, Gem,
  type LucideIcon,
} from 'lucide-react';
import type { IconoFinanzas as NombreIcono } from '../lib/finanzasPersonales';

const ICONOS: Record<NombreIcono, LucideIcon> = {
  carrito: ShoppingCart, casa: House, bombillo: Lightbulb, bus: Bus, salud: HeartPulse, libro: BookOpen, cubiertos: UtensilsCrossed,
  pelicula: Clapperboard, camisa: Shirt, celular: Smartphone, familia: Baby, enviar: Send, tarjeta: CreditCard, caja: Package,
  cafe: Coffee, iglesia: Church, repetir: Repeat, edificio: Building2, maletin: Briefcase, herramienta: Wrench, apreton: Handshake,
  banco: Landmark, personas: Users, servidor: Server, megafono: Megaphone, llave: Hammer, carro: Car, recibo: Receipt, camion: Truck,
  billete: Banknote, mano: HandCoins, regalo: Gift, croissant: Croissant, pastel: CakeSlice, dulce: Candy, gasolina: Fuel,
  cerveza: Beer, pastilla: Pill, sobre: Mail, mensualidad: CalendarCheck, anillo: Gem,
};

/** Color de la pastilla por tipo de movimiento. */
const TONOS = {
  gasto: 'bg-rose-500/12 text-rose-300 border-rose-500/20',
  ingreso: 'bg-emerald-500/12 text-emerald-300 border-emerald-500/20',
  transferencia: 'bg-sky-500/12 text-sky-300 border-sky-500/20',
  neutro: 'bg-slate-800 text-slate-300 border-slate-700',
} as const;

export function IconoFinanzas({ icono, tono = 'neutro', tamano = 'md' }: {
  icono: NombreIcono; tono?: keyof typeof TONOS; tamano?: 'sm' | 'md' | 'lg';
}) {
  const Icono = ICONOS[icono] ?? Package;
  const caja = tamano === 'sm' ? 'w-8 h-8 rounded-lg' : tamano === 'lg' ? 'w-12 h-12 rounded-2xl' : 'w-10 h-10 rounded-xl';
  const dibujo = tamano === 'sm' ? 'w-4 h-4' : tamano === 'lg' ? 'w-6 h-6' : 'w-5 h-5';
  return (
    <span className={`${caja} border flex items-center justify-center shrink-0 ${TONOS[tono]}`}>
      <Icono className={dibujo} />
    </span>
  );
}
