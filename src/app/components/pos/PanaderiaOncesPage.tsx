import { useEffect, useLayoutEffect, useMemo, useRef, useState, useCallback, type ComponentPropsWithoutRef } from 'react';
import { iniciarArrastreTactil } from '../../lib/arrastreTactil';
import { marcarCambioLocalMesa } from '../../lib/cambiosMesaLocal';
import { useNavigate } from 'react-router';
import {
  Coffee, Package2, BookOpen, Trash2, Plus, Save, Upload, Download, Armchair, Edit,
  Croissant, Cake, Cookie, Wine, Beer, IceCream, Flame, Utensils, ShoppingBag, Star, Heart,
  Pizza, Leaf, Check, CupSoda, Ham, Candy, Cherry, Soup,
  UsersRound, GlassWater, CirclePlus, PackageOpen, Drumstick, Wheat, Salad, CookingPot,
  Martini, Milk, Donut, CakeSlice, Sandwich, Popcorn, Beef, Shrimp, Shell, ChefHat, PackageCheck, PackagePlus,
  GripVertical, ChevronDown, ChevronLeft, ChevronRight, AlertTriangle, ShoppingCart, BarChart3, TrendingUp,
  Maximize2, Printer, Pencil, Search, Minus, Users,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { usePOS } from '../../contexts/POSContext';
import { useAuth } from '../../contexts/AuthContext';
import { useBusinessContext } from '../../contexts/BusinessContext';
import { useMultitienda } from '../../contexts/MultitiendaContext';
import { electronStore, IngredienteInventarioItem, RecetaItem, RecetaIngredienteItem, ComboOncesItem, InventarioProductoItem } from '../../lib/electronStore';
import type { Comanda, EstadoComanda } from '../../lib/supabase/panaderiaSyncService';
import {
  type TerminalPrincipal, principalEnCache, rolMesasDe, obtenerTerminalPrincipal, suscribirTerminalPrincipal,
  marcarEsteEquipoComoPrincipal, nombreSugeridoEsteEquipo, publicarMesasCompletas, descargarTodasLasMesas, suscribirMesasNube,
} from '../../lib/supabase/terminalPrincipalService';
import { TerminalPrincipalMesas } from './TerminalPrincipalMesas';
import { PantallaEstaciones } from '../estaciones/PantallaEstaciones';
import { DialogoEnvioEstaciones, type ItemEnvio } from '../estaciones/DialogoEnvioEstaciones';
import { OrdenarCategoriasModal } from './OrdenarCategoriasModal';
import { ModoFacilAlimentos, type MesaFacil, type ProductoFacil } from './ModoFacilAlimentos';
import { DividirCuentaModal, leerDivision } from './DividirCuentaModal';
import { esEmoji } from '../../lib/estiloMenu';
import type { PlanImportacionMenu } from '../../lib/importarMenuAlimentos';
import { type Estacion, listarEstaciones, suscribirEstaciones } from '../../lib/supabase/estacionesService';
import { createPortal } from 'react-dom';
import { getLinkedClienteId } from '../../lib/supabase/tenantLink';
import { EncargosPanel } from '../../../pwa/components/EncargosPanel';
import { rearmarMenuAlimentos, iconoParaCategoria } from '../../lib/menuAlimentosDesdeInventario';
import { productoEnSede, inventarioUniversalGuardado } from '../../lib/inventarioSede';
import { getTiendaActivaId } from '../../lib/multitiendaService';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { toast } from 'sonner';
import { EVENTO_RECETARIO_ACTUALIZADO } from '../../lib/recetarioLocal';

// Lucide 0.487 no incluye hamburguesa, perro caliente ni papas fritas. Estos
// SVG mantienen su color mediante `currentColor`, como los iconos de Lucide.
type FoodIconProps = ComponentPropsWithoutRef<'svg'>;

function HamburguesaIcon(props: FoodIconProps) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    <path d="M4 10.5C4.8 7.5 7.5 5.5 12 5.5s7.2 2 8 5" />
    <path d="M3.5 11h17" />
    <path d="M4 14h16" />
    <path d="M4.5 17.5h15c-.6 1.2-1.8 2-3.2 2H7.7c-1.4 0-2.6-.8-3.2-2Z" />
    <path d="M7 12.5h2M15 12.5h2" />
  </svg>;
}

function PerroCalienteIcon(props: FoodIconProps) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    <path d="M4.3 16.8c-1.2-1.2-1.2-3.2 0-4.4l7.9-7.9c1.2-1.2 3.2-1.2 4.4 0l3 3c1.2 1.2 1.2 3.2 0 4.4l-7.9 7.9c-1.2 1.2-3.2 1.2-4.4 0l-3-3Z" />
    <path d="m6.8 15.5 7.9-7.9c.7-.7 1.8-.7 2.5 0l.8.8c.7.7.7 1.8 0 2.5l-7.9 7.9" />
    <path d="m10.2 12.1 1.7 1.7m.6-4 1.7 1.7" />
  </svg>;
}

function PapasFritasIcon(props: FoodIconProps) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    <path d="m5.2 18.9 2.2-8.1 2.7.7-2.2 8.1zM10.1 19.2l.8-11 2.8.2-.8 11zM15 19l-1.3-8.2 2.7-.4 1.3 8.2z" />
    <path d="m4.2 9.2 4.1-1.1m1.7-2.5 4.1.3m.4 1.7 3.9-1.5" />
  </svg>;
}

function PapasEnCajaIcon(props: FoodIconProps) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    <path d="M7.2 11V5.5h2.4V11m1.2 0V4.5h2.4V11m1.2 0V5.5h2.4V11" />
    <path d="M5.2 10.5h13.6l-1.3 8.2c-.1.8-.8 1.3-1.6 1.3H8.1c-.8 0-1.5-.6-1.6-1.3l-1.3-8.2Z" />
    <path d="M10 13.5v4m4-4v4" />
  </svg>;
}

function VasoConPitilloIcon(props: FoodIconProps) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    <path d="M8 5h8l-1 14H9L8 5Z" /><path d="M7 5h10M12 5V2.5h3" /><path d="m10.5 10 3 3m-3 1 3-3" />
  </svg>;
}

function BebidaParaLlevarIcon(props: FoodIconProps) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    <path d="M7 7h10l-1 12H8L7 7Z" /><path d="M6 7h12M11 7V3h3" /><path d="M9.5 11.5h5M10 15h4" />
  </svg>;
}

function ComboComidaIcon(props: FoodIconProps) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    <path d="M3 13.5c.5-2.1 2.2-3.5 5-3.5s4.5 1.4 5 3.5M3 14.5h10M3.5 17.5h9" /><path d="M4 16h8" />
    <path d="M16 7h4l-.6 11h-2.8L16 7Z" /><path d="M15.5 7h5M18 7V4.5h1.5" />
  </svg>;
}

function TacoIcon(props: FoodIconProps) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    <path d="M4 17c0-5.2 3.1-8.5 8-8.5s8 3.3 8 8.5H4Z" /><path d="M6 13.5c1.2-1.4 2.5 1.3 4 0 1.5-1.4 2.5 1.2 4 0 1.3-1.3 2.3.8 3.5-.3" /><path d="M6.5 17h11" />
  </svg>;
}

function BurritoIcon(props: FoodIconProps) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    <path d="M5 7.5c0-1.4 1.1-2.5 2.5-2.5h9C17.9 5 19 6.1 19 7.5v9c0 1.4-1.1 2.5-2.5 2.5h-9C6.1 19 5 17.9 5 16.5v-9Z" /><path d="m7 8 3 3m7-3-3 3M8 16h8" />
  </svg>;
}

function NachosIcon(props: FoodIconProps) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    <path d="m4 18 4.2-10L12 18H4ZM10 18l4-12 5.5 12H10Z" /><path d="M8.2 14.5h.1m5.5-.5h.1m2 2h.1" />
  </svg>;
}

function PolloAsadoIcon(props: FoodIconProps) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    <path d="M5 14c0-4.1 3-7 7.1-7 3.5 0 6.4 2.4 6.4 5.7 0 3.6-3.2 6.3-7.7 6.3H7.5C6.1 19 5 17.4 5 16v-2Z" /><path d="M5.3 15.2 3.8 17c-.6.7-.5 1.7.2 2.2.7.5 1.6.4 2.1-.2l1.2-1.5" /><path d="M12 10.5c1.3.4 2.2 1.5 2.5 2.8" />
  </svg>;
}

function AlitasIcon(props: FoodIconProps) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    <path d="M4.5 9.5c1.7-1.7 4.5-1.7 6.2 0l1.1 1.1-3.5 3.5-1.1-1.1c-1.7-1.7-1.7-4.5 0-6.2" /><path d="M12.2 10.6l1.1-1.1c1.7-1.7 4.5-1.7 6.2 0 1.7 1.7 1.7 4.5 0 6.2l-1.1 1.1-3.5-3.5" /><path d="m9.5 13.5 5 5" />
  </svg>;
}

function ArrozIcon(props: FoodIconProps) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    <path d="M4 13.5h16c0 3.7-3.2 6.5-8 6.5s-8-2.8-8-6.5Z" /><path d="M5.5 13.5c.7-2.3 3-3.8 6.5-3.8s5.8 1.5 6.5 3.8" /><path d="M8 9V6.5m4 2V5m4 4V6.5" />
  </svg>;
}

function PlatoComidaIcon(props: FoodIconProps) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    <path d="M3.5 18.5h17" /><path d="M5 17.5c.5-4.8 3-7.5 7-7.5s6.5 2.7 7 7.5H5Z" /><path d="M9 8c0-1.3.8-1.7.8-3M13 8c0-1.3.8-1.7.8-3" />
  </svg>;
}

function TazaIcon(props: FoodIconProps) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    <path d="M5 8h10v7.5A3.5 3.5 0 0 1 11.5 19h-3A3.5 3.5 0 0 1 5 15.5V8Z" /><path d="M15 10h1.5a2.5 2.5 0 0 1 0 5H15M8 5.5c0-1.1.9-1.3.9-2.5" />
  </svg>;
}

function TeIcon(props: FoodIconProps) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    <path d="M5 10h10v5.5A3.5 3.5 0 0 1 11.5 19h-3A3.5 3.5 0 0 1 5 15.5V10Z" /><path d="M15 12h1.5a2.5 2.5 0 0 1 0 5H15M8 7c0-1.1.9-1.3.9-2.5M12 7c0-1.1.9-1.3.9-2.5" /><path d="m9 13 2 2 2-2" />
  </svg>;
}

function BotellaIcon(props: FoodIconProps) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    <path d="M10 3h4v4l2.6 3.2c.5.6.8 1.4.8 2.2v5.1c0 1.3-1 2.3-2.3 2.3H8.9c-1.3 0-2.3-1-2.3-2.3v-5.1c0-.8.3-1.6.8-2.2L10 7V3Z" /><path d="M10 3h4M7 14h10" />
  </svg>;
}

function JugoIcon(props: FoodIconProps) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    <path d="M7 5h8l1 14H8L7 5Z" /><path d="M7 5h8l-2-2h-4L7 5ZM12 5v-3h3" /><circle cx="11.5" cy="13" r="2.2" />
  </svg>;
}

function CupcakeIcon(props: FoodIconProps) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    <path d="M6 12.5h12l-1.2 6.2c-.1.8-.8 1.3-1.6 1.3H8.8c-.8 0-1.5-.5-1.6-1.3L6 12.5Z" /><path d="M6.5 12.5c-.2-2 1.2-3.5 3-3.5.2-2.3 3.5-2.7 4.2-.5 2-.7 3.8.8 3.8 2.8v1.2H6.5Z" /><path d="M10 15v3m4-3v3" />
  </svg>;
}

// ── Biblioteca de íconos Lucide para panadería ────────────────────────────────
const ICON_LIBRARY = [
  { key: 'hamburguesa', label: 'Hamburguesa', Component: HamburguesaIcon },
  { key: 'perro_caliente', label: 'Perro caliente', Component: PerroCalienteIcon },
  { key: 'papas_fritas', label: 'Papas fritas', Component: PapasFritasIcon },
  { key: 'papas_caja', label: 'Papas en caja', Component: PapasEnCajaIcon },
  { key: 'pan',      label: 'Croissant',    Component: Croissant  },
  { key: 'cafe',     label: 'Café',         Component: Coffee     },
  { key: 'pizza',    label: 'Pizza',        Component: Pizza      },
  { key: 'galleta',  label: 'Galleta',      Component: Cookie     },
  { key: 'cerveza',  label: 'Cerveza',      Component: Beer       },
  { key: 'vino',     label: 'Vino',         Component: Wine       },
  { key: 'cubiertos',label: 'Menú',         Component: Utensils   },
  { key: 'bolsa',    label: 'Para llevar',  Component: ShoppingBag},
  { key: 'fuego',    label: 'Caliente',     Component: Flame      },
  { key: 'helado',   label: 'Helado',       Component: IceCream   },
  { key: 'hoja',     label: 'Saludable',    Component: Leaf       },
  { key: 'estrella', label: 'Favorito',     Component: Star       },
  { key: 'sopa',     label: 'Sopa',         Component: Soup       },
  { key: 'jamon',    label: 'Carnes',       Component: Ham        },
  { key: 'dulce',    label: 'Dulces',       Component: Candy      },
  { key: 'cereza',   label: 'Frutas',       Component: Cherry     },
  { key: 'gaseosa',  label: 'Gaseosa',      Component: CupSoda    },
  { key: 'postre',   label: 'Postres',      Component: Cake       },
  { key: 'desayuno', label: 'Desayuno',     Component: Heart      },
  { key: 'general',  label: 'General',      Component: Package2   },
  { key: 'compartir', label: 'Para compartir', Component: UsersRound },
  { key: 'vaso', label: 'Vaso de bebida', Component: GlassWater },
  { key: 'vaso_pitillo', label: 'Vaso con pitillo', Component: VasoConPitilloIcon },
  { key: 'bebida_llevar', label: 'Bebida para llevar', Component: BebidaParaLlevarIcon },
  { key: 'adiciones', label: 'Adiciones', Component: CirclePlus },
  { key: 'combo_comida', label: 'Combo de comida', Component: ComboComidaIcon },
  { key: 'caja_llevar', label: 'Caja para llevar', Component: PackageOpen },
  { key: 'taco', label: 'Taco', Component: TacoIcon },
  { key: 'burrito', label: 'Burrito', Component: BurritoIcon },
  { key: 'nachos', label: 'Nachos', Component: NachosIcon },
  { key: 'pollo', label: 'Pollo asado', Component: PolloAsadoIcon },
  { key: 'pierna_pollo', label: 'Pierna de pollo', Component: Drumstick },
  { key: 'alitas', label: 'Alitas de pollo', Component: AlitasIcon },
  { key: 'ensalada', label: 'Ensalada', Component: Salad },
  { key: 'plato_comida', label: 'Plato de comida', Component: PlatoComidaIcon },
  { key: 'arroz', label: 'Arroz', Component: ArrozIcon },
  { key: 'olla', label: 'Olla', Component: CookingPot },
  { key: 'taza', label: 'Taza', Component: TazaIcon },
  { key: 'te', label: 'Té', Component: TeIcon },
  { key: 'copa', label: 'Copa', Component: Wine },
  { key: 'coctel', label: 'Cóctel', Component: Martini },
  { key: 'botella', label: 'Botella', Component: BotellaIcon },
  { key: 'jugo', label: 'Jugo', Component: JugoIcon },
  { key: 'dona', label: 'Dona', Component: Donut },
  { key: 'pastel', label: 'Pastel', Component: CakeSlice },
  { key: 'torta', label: 'Torta', Component: Cake },
  { key: 'cupcake', label: 'Cupcake', Component: CupcakeIcon },
  { key: 'sandwich', label: 'Sándwich', Component: Sandwich },
  { key: 'palomitas', label: 'Palomitas', Component: Popcorn },
  { key: 'carne', label: 'Carne', Component: Beef },
  { key: 'camarones', label: 'Camarones', Component: Shrimp },
  { key: 'mariscos', label: 'Mariscos', Component: Shell },
  { key: 'trigo', label: 'Pan y trigo', Component: Wheat },
  { key: 'chef', label: 'Chef', Component: ChefHat },
  { key: 'caja_combo', label: 'Caja de combo', Component: PackageCheck },
  { key: 'ingrediente', label: 'Ingrediente extra', Component: PackagePlus },
] as const;

type IconKey = (typeof ICON_LIBRARY)[number]['key'];

const COLOR_PALETTE = [
  '#ef4444', '#f97316', '#f59e0b', '#eab308',
  '#84cc16', '#22c55e', '#10b981', '#14b8a6',
  '#06b6d4', '#0ea5e9', '#3b82f6', '#6366f1',
  '#8b5cf6', '#a855f7', '#d946ef', '#ec4899',
  '#2563eb', '#0f172a', '#475569', '#14b8a6',
];

const renderIcon = (key: string, cls = 'w-10 h-10') => {
  // Categorías y productos importados desde Excel usan un emoji como ícono.
  if (esEmoji(key)) {
    const n = Number(cls.match(/w-(\d+)/)?.[1] || 10);
    return <span className="leading-none select-none" style={{ fontSize: `${Math.round(n * 3.4)}px` }} aria-hidden>{key}</span>;
  }
  const found = ICON_LIBRARY.find(i => i.key === key);
  const Comp = found ? found.Component : Package2;
  return <Comp className={cls} />;
};

const isColorLight = (hex: string) => {
  if (!hex) return false;
  let normalized = hex.replace('#', '');
  if (normalized.length === 3) normalized = normalized.split('').map((c) => c + c).join('');
  const r = parseInt(normalized.slice(0, 2), 16);
  const g = parseInt(normalized.slice(2, 4), 16);
  const b = parseInt(normalized.slice(4, 6), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.68;
};

// ── Tipos ─────────────────────────────────────────────────────────────────────
type SectionId = 'dashboard' | 'pos_tactil' | 'mesas' | 'encargos' | 'cocina' | 'ingredientes' | 'recetas' | 'mermas' | 'combos';

const DEFAULT_ORDER: SectionId[] = ['dashboard', 'pos_tactil', 'mesas', 'encargos', 'cocina', 'ingredientes', 'recetas', 'mermas', 'combos'];

interface MesaConfig { id: string; nombre: string; activa: boolean; tiendaId?: string | null; }
interface ProductoMesa { id: string; codigo: string; nombre: string; precio: number; stock: number; categoria: string; costo: number; pesable?: boolean; aplicaIVA?: boolean; tipoInventario?: 'directo' | 'receta'; recipeId?: string; }
interface ItemMesa { producto: ProductoMesa; cantidad: number; }
interface RecetaLinea { ingredientId: string; cantidad: string; unidad: string; }
interface ProductoPos { id: string; categoriaId: string; nombre: string; precio: number; costo: number; stock: number; icono: IconKey; color: string; codigo: string; tipoInventario?: 'directo' | 'receta'; recipeId?: string; ingredientesReceta?: RecetaLinea[]; descripcion?: string; }
interface ProductoFormState { categoriaId: string; nombre: string; precioVenta: string; precioCosto: string; stock: string; codigo: string; icono: IconKey; color: string; tipoInventario: 'directo' | 'receta'; }

// ── SectionShell ─────────────────────────────────────────────────────────────
interface SectionShellProps {
  id: SectionId;
  label: string;
  icon: React.ReactNode;
  gradient: string;
  isDragging: boolean;
  isDragOver: boolean;
  isCollapsed: boolean;
  onDragStart: (e: React.DragEvent) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: (e: React.DragEvent) => void;
  onDragEnd: () => void;
  onToggle: () => void;
  /** Arrastre con el dedo o el mouse desde la manija (funciona también en la terminal Android). */
  onArrastrar?: (e: React.PointerEvent) => void;
  darkMode: boolean;
  children: React.ReactNode;
}

function SectionShell({ id, label, icon, gradient, isDragging, isDragOver, isCollapsed, onDragOver, onDrop, onDragEnd, onToggle, onArrastrar, darkMode, children }: SectionShellProps) {
  return (
    <motion.div
      layout
      transition={{ layout: { duration: 0.25, ease: 'easeInOut' } }}
      className={`rounded-3xl overflow-hidden shadow-lg border transition-all duration-200 ${
        isDragOver ? 'ring-2 ring-violet-400 ring-offset-2 scale-[1.01]' : ''
      } ${isDragging ? 'opacity-40 scale-[0.98]' : ''} ${
        darkMode ? 'border-white/10' : 'border-slate-200'
      }`}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      data-orden-seccion={id}
    >
      {/* Header */}
      <div
        className={`flex items-center gap-3 px-5 py-3.5 bg-gradient-to-r ${gradient} select-none`}
        onClick={onToggle}
        style={{ cursor: 'pointer' }}
      >
        <button
          type="button"
          onPointerDown={(e) => { e.stopPropagation(); onArrastrar?.(e); }}
          onClick={(e) => e.stopPropagation()}
          className="touch-none cursor-grab active:cursor-grabbing text-white/60 hover:text-white transition-colors p-1 rounded-lg hover:bg-white/10 flex-shrink-0"
          title="Mantén presionado para arrastrar"
        >
          <GripVertical className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-2.5 flex-1 min-w-0">
          <div className="text-white flex-shrink-0">{icon}</div>
          <h3 className="text-base font-black text-white tracking-tight truncate">{label}</h3>
        </div>
        <motion.div
          animate={{ rotate: isCollapsed ? -90 : 0 }}
          transition={{ duration: 0.2 }}
          className="text-white/80 flex-shrink-0"
        >
          <ChevronDown className="w-5 h-5" />
        </motion.div>
      </div>

      {/* Content */}
      <AnimatePresence initial={false}>
        {!isCollapsed && (
          <motion.div
            key="content"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: 'easeInOut' }}
            style={{ overflow: 'hidden' }}
          >
            <div className={`p-5 ${darkMode ? 'bg-slate-800/45' : 'bg-white'}`}>
              {children}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

// ── Componente principal ───────────────────────────────────────────────────────
export default function PanaderiaOncesPage() {
  const navigate = useNavigate();
  const { darkMode } = usePOS();
  const { usuarioActual } = useAuth();
  // 🏪 Sucursal activa (Multi-Tienda) — una mesa nueva se etiqueta con la
  // sucursal activa al momento de crearla, y el salón operativo solo muestra
  // las mesas de la sucursal en la que se está trabajando ahora mismo. Ver
  // migración 0093 y EscanerTiendaQR.tsx (PWA) para la contraparte móvil.
  const { tiendaActual } = useMultitienda();
  const tiendaActivaId = tiendaActual && tiendaActual.id !== 'tienda_principal' ? tiendaActual.id : null;
  const STORAGE_MODULO_PANADERIA_ONCES = 'codecpos_panaderia_onces_activo';
  const MENSAJE_ACCESO_DENEGADO = 'Acceso Denegado: No tienes permisos de administrador para modificar o eliminar elementos del sistema.';
  // Administrador (o dueño) siempre puede crear, editar y eliminar; cajeros y
  // demás trabajadores solo si se les dio el permiso de categorías.
  const puedeAdministrarPanaderia =
    usuarioActual?.rol === 'super_usuario'
    || ['admin', 'administrador'].includes(String(usuarioActual?.rol || '').toLowerCase())
    || usuarioActual?.permisos?.panaderiaCategorias === true;
  const notificarAccesoDenegado = useCallback(() => {
    toast.error(MENSAJE_ACCESO_DENEGADO);
  }, [MENSAJE_ACCESO_DENEGADO]);

  // ── Estado de datos ──────────────────────────────────────────────────────────
  const [ingredientes, setIngredientes] = useState<IngredienteInventarioItem[]>([]);
  const [productos, setProductos] = useState<InventarioProductoItem[]>([]);
  const [recetas, setRecetas] = useState<RecetaItem[]>([]);
  const [recetaIngredientes, setRecetaIngredientes] = useState<RecetaIngredienteItem[]>([]);
  const [mermas, setMermas] = useState<any[]>([]);
  const [combos, setCombos] = useState<ComboOncesItem[]>([]);

  const [nuevoIngrediente, setNuevoIngrediente] = useState({ nombre: '', unidad: 'g', stockActual: '0', stockMinimo: '0', costoUnitario: '0' });
  const [nuevaMerma, setNuevaMerma] = useState({ ingredientId: '', cantidad: '', unidad: 'g', motivo: '' });

  const [productoRecetaId, setProductoRecetaId] = useState('');
  const [nombreReceta, setNombreReceta] = useState('');
  const [lineasReceta, setLineasReceta] = useState<RecetaLinea[]>([{ ingredientId: '', cantidad: '', unidad: 'g' }]);

  const [comboForm, setComboForm] = useState({ nombre: '', codigo: '', keyword: '', precio: '' });
  const [lineasCombo, setLineasCombo] = useState<Array<{ tipo: 'producto' | 'ingrediente'; refId: string; cantidad: string; unidad: string }>>([
    { tipo: 'producto', refId: '', cantidad: '1', unidad: 'und' },
  ]);
  const [comboEditando, setComboEditando] = useState<ComboOncesItem | null>(null);

  const [moduloPanaderiaOncesActivo, setModuloPanaderiaOncesActivo] = useState<boolean>(() => {
    try { const raw = localStorage.getItem(STORAGE_MODULO_PANADERIA_ONCES); return raw === null ? true : raw === 'true'; } catch { return true; }
  });

  const [mesas, setMesas] = useState<MesaConfig[]>([]);
  const [mesaSeleccionada, setMesaSeleccionada] = useState<MesaConfig | null>(null);
  const [cuentasMesas, setCuentasMesas] = useState<Record<string, ItemMesa[]>>({});
  const [cuentaLibre, setCuentaLibre] = useState<ItemMesa[]>(() => {
    try { const saved = localStorage.getItem('codecpos_panaderia_cuenta_libre'); const parsed = saved ? JSON.parse(saved) : []; return Array.isArray(parsed) ? parsed : []; } catch { return []; }
  });
  const [productoMesaId, setProductoMesaId] = useState('');
  const [cantidadMesa, setCantidadMesa] = useState('1');
  const [showAgregarMesaDropdown, setShowAgregarMesaDropdown] = useState(false);

  // 🍳 Comandas de Cocina/Bar — cargadas + en vivo vía Supabase Realtime.
  // Solo funciona si esta caja está vinculada a la nube (mismo requisito que
  // el resto de la sincronización de Alimentos y Bebidas).
  const [comandas, setComandas] = useState<Comanda[]>([]);
  useEffect(() => {
    let unsubscribe: (() => void) | null = null;
    let activo = true;

    Promise.all([
      import('../../lib/supabase/tenantLink'),
      import('../../lib/supabase/panaderiaSyncService'),
    ]).then(([{ getLinkedClienteId }, { obtenerComandasActivas, suscribirComandas }]) => {
      const clienteId = getLinkedClienteId();
      if (!clienteId || !activo) return;

      // 🏪 Filtrado por sucursal — sin esto, esta terminal sonaba una alerta
      // de "comanda recibida" por pedidos de OTRA sucursal del mismo negocio.
      obtenerComandasActivas(clienteId, tiendaActivaId).then((iniciales) => { if (activo) setComandas(iniciales); }).catch(() => {});

      unsubscribe = suscribirComandas(clienteId, (comanda) => {
        setComandas((prev) => {
          if (comanda.estado === 'entregado' || comanda.estado === 'cancelado') {
            return prev.filter((c) => c.id !== comanda.id);
          }
          const existe = prev.some((c) => c.id === comanda.id);
          return existe ? prev.map((c) => (c.id === comanda.id ? comanda : c)) : [...prev, comanda];
        });
      }, tiendaActivaId);
    }).catch(() => {});

    return () => { activo = false; unsubscribe?.(); };
  }, [tiendaActivaId]);

  // 🍽️ Estaciones del negocio (Cocina, Greca, Bar…), en vivo: igual que en el
  // celular, el pedido de la mesa se reparte por estación.
  const [estacionesCaja, setEstacionesCaja] = useState<Estacion[]>([]);
  const [envioEstaciones, setEnvioEstaciones] = useState<{ mesa: MesaConfig; items: ItemEnvio[] } | null>(null);
  useEffect(() => {
    const clienteId = getLinkedClienteId();
    if (!clienteId) return;
    let activo = true;
    const traer = () => listarEstaciones(clienteId).then((l) => { if (activo) setEstacionesCaja(l); }).catch(() => {});
    void traer();
    const quitar = suscribirEstaciones(clienteId, () => void traer());
    return () => { activo = false; quitar(); };
  }, []);

  const STORAGE_MESAS = 'codecpos_mesas_config';
  const STORAGE_CUENTAS_MESAS = 'codecpos_mesas_cuentas';
  const STORAGE_TRANSFER_CART = 'codecpos_carrito_transferido';
  const STORAGE_CUENTA_LIBRE = 'codecpos_panaderia_cuenta_libre';
  const GLOBAL_CATS_KEY = 'codecpos_categorias_global';

  // ── POS Táctil ───────────────────────────────────────────────────────────────
  interface CategoriaPos { id: string; nombre: string; icono: IconKey; color: string; }

  const [categoriasPos, setCategoriasPos] = useState<CategoriaPos[]>(() => {
    return JSON.parse(localStorage.getItem('codecpos_panaderia_cats') || '[{"id":"cat-1","nombre":"Hojaldres","icono":"pan","color":"#2563eb"},{"id":"cat-2","nombre":"Gaseosas","icono":"gaseosa","color":"#0ea5e9"},{"id":"cat-3","nombre":"Desayunos","icono":"desayuno","color":"#1d4ed8"}]');
  });
  const [productosPos, setProductosPos] = useState<ProductoPos[]>(() => {
    return JSON.parse(localStorage.getItem('codecpos_panaderia_prods') || '[{"id":"pprod-1","categoriaId":"cat-1","nombre":"Croissant","precio":4500,"costo":2500,"stock":15,"codigo":"PAN-001","icono":"pan","color":"#2563eb"},{"id":"pprod-2","categoriaId":"cat-1","nombre":"Pan de queso","precio":3800,"costo":1800,"stock":12,"codigo":"PAN-002","icono":"pan","color":"#1e40af"},{"id":"pprod-3","categoriaId":"cat-2","nombre":"Coca-Cola","precio":5200,"costo":3000,"stock":20,"codigo":"PAN-003","icono":"gaseosa","color":"#0284c7"},{"id":"pprod-4","categoriaId":"cat-2","nombre":"Sprite","precio":5200,"costo":3000,"stock":18,"codigo":"PAN-004","icono":"gaseosa","color":"#14b8a6"},{"id":"pprod-5","categoriaId":"cat-3","nombre":"Caldo de costilla","precio":12000,"costo":6500,"stock":10,"codigo":"PAN-005","icono":"desayuno","color":"#1d4ed8"},{"id":"pprod-6","categoriaId":"cat-3","nombre":"Huevos pericos","precio":9800,"costo":5200,"stock":14,"codigo":"PAN-006","icono":"desayuno","color":"#0ea5e9"},{"id":"pprod-7","categoriaId":"cat-3","nombre":"Poza gusto","precio":10500,"costo":5600,"stock":8,"codigo":"PAN-007","icono":"general","color":"#9333ea"}]');
  });
  const [catSeleccionada, setCatSeleccionada] = useState<string>(categoriasPos[0]?.id || '');
  const [nuevaCat, setNuevaCat] = useState({ nombre: '', icono: 'pan' as IconKey, color: '#2563eb' });
  const [productoForm, setProductoForm] = useState<ProductoFormState>({ categoriaId: '', nombre: '', precioVenta: '', precioCosto: '', stock: '0', codigo: '', icono: 'pan', color: '#2563eb', tipoInventario: 'directo' });
  const [productoRecetaLineas, setProductoRecetaLineas] = useState<RecetaLinea[]>([{ ingredientId: '', cantidad: '', unidad: 'g' }]);
  const [showCategoriaForm, setShowCategoriaForm] = useState(false);
  const [showProductoForm, setShowProductoForm] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [categoriaEditando, setCategoriaEditando] = useState<CategoriaPos | null>(null);
  const [productoEditando, setProductoEditando] = useState<ProductoPos | null>(null);
  const nombreCategoriaRef = useRef<HTMLInputElement>(null);
  const categoriasScrollRef = useRef<HTMLDivElement>(null);
  const [categoriaScroll, setCategoriaScroll] = useState({ hasOverflow: false, canScrollLeft: false, canScrollRight: false });
  const [dragCategoriaIndex, setDragCategoriaIndex] = useState<number | null>(null);
  const [dragProductoIndex, setDragProductoIndex] = useState<number | null>(null);

  // El formulario se monta tras seleccionar "Editar". Enfocar en la fase de
  // layout garantiza que el campo ya existe, sin usar retrasos arbitrarios ni
  // competir con eventos de puntero/drag de la tarjeta de categoría.
  useLayoutEffect(() => {
    if (showCategoriaForm) nombreCategoriaRef.current?.focus();
  }, [showCategoriaForm]);

  const actualizarNavegacionCategorias = useCallback(() => {
    const contenedor = categoriasScrollRef.current;
    if (!contenedor) return;

    const maxScroll = Math.max(0, contenedor.scrollWidth - contenedor.clientWidth);
    const siguiente = {
      hasOverflow: maxScroll > 1,
      canScrollLeft: contenedor.scrollLeft > 1,
      canScrollRight: contenedor.scrollLeft < maxScroll - 1,
    };

    setCategoriaScroll((actual) => (
      actual.hasOverflow === siguiente.hasOverflow
      && actual.canScrollLeft === siguiente.canScrollLeft
      && actual.canScrollRight === siguiente.canScrollRight
        ? actual
        : siguiente
    ));
  }, []);

  // El mismo carril conserva swipe/trackpad; ResizeObserver solo actualiza los
  // controles cuando su tamaño o sus categorías cambian, sin polling.
  useLayoutEffect(() => {
    const contenedor = categoriasScrollRef.current;
    if (!contenedor) return;

    const resizeObserver = new ResizeObserver(actualizarNavegacionCategorias);
    contenedor.addEventListener('scroll', actualizarNavegacionCategorias, { passive: true });
    resizeObserver.observe(contenedor);
    actualizarNavegacionCategorias();

    return () => {
      resizeObserver.disconnect();
      contenedor.removeEventListener('scroll', actualizarNavegacionCategorias);
    };
  }, [actualizarNavegacionCategorias, categoriasPos]);

  const desplazarCategorias = (direccion: -1 | 1) => {
    const contenedor = categoriasScrollRef.current;
    if (!contenedor) return;
    contenedor.scrollBy({ left: direccion * Math.max(240, Math.floor(contenedor.clientWidth * 0.7)), behavior: 'smooth' });
  };

  // ── Orden y estado de secciones ──────────────────────────────────────────────
  const [sectionOrder, setSectionOrder] = useState<SectionId[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('codecpos_panaderia_section_order') || 'null');
      // Se respeta el orden guardado y se suman al final las secciones nuevas (p. ej. Encargos).
      if (Array.isArray(saved) && saved.length > 0) {
        const validas = (saved as string[]).filter((x): x is SectionId => (DEFAULT_ORDER as string[]).includes(x));
        return [...validas, ...DEFAULT_ORDER.filter((x) => !validas.includes(x))];
      }
    } catch {}
    return DEFAULT_ORDER;
  });

  const [collapsed, setCollapsed] = useState<Partial<Record<SectionId, boolean>>>(() => {
    try { return JSON.parse(localStorage.getItem('codecpos_panaderia_collapsed') || '{}'); } catch { return {}; }
  });

  const [dragSectionId, setDragSectionId] = useState<SectionId | null>(null);
  const [dragOverSectionId, setDragOverSectionId] = useState<SectionId | null>(null);

  // ── Carga inicial ────────────────────────────────────────────────────────────
  const cargar = async () => {
    const [ings, prods, recs, recIngs, cmb] = await Promise.all([
      electronStore.obtenerIngredientesInventario(),
      electronStore.obtenerProductos(),
      electronStore.obtenerRecetas(),
      electronStore.obtenerRecetaIngredientes(),
      electronStore.obtenerCombosOnces(),
    ]);
    setIngredientes(ings || []);
    setProductos(prods || []);
    setRecetas(recs || []);
    setRecetaIngredientes(recIngs || []);
    setCombos(cmb || []);
    try { setMermas(JSON.parse(localStorage.getItem('codecpos_mermas') || '[]')); } catch { setMermas([]); }
  };

  useEffect(() => { cargar(); }, []);
  // El recetario bajó de la nube (otra caja lo cambió): se vuelve a leer.
  useEffect(() => {
    const recargar = () => { void cargar(); };
    window.addEventListener(EVENTO_RECETARIO_ACTUALIZADO, recargar);
    return () => window.removeEventListener(EVENTO_RECETARIO_ACTUALIZADO, recargar);
  }, []);

  // 🔒 El menú de Alimentos y Bebidas es de UN negocio. Este equipo recuerda de
  // quién es el menú que tiene guardado; si entra otro negocio, se reemplaza por
  // el menú de ese negocio desde la nube (o queda vacío). Nunca se mezclan.
  const CLAVE_DUENO_MENU = 'codecpos_panaderia_menu_negocio';
  const menuListoParaNube = useRef(false);
  useEffect(() => {
    const clienteId = getLinkedClienteId();
    if (!clienteId) { menuListoParaNube.current = false; return; }
    let activo = true;
    const dueno = localStorage.getItem(CLAVE_DUENO_MENU);
    void import('../../lib/supabase/panaderiaSyncService').then(async ({ obtenerCatalogoPanaderia }) => {
      const nube = await obtenerCatalogoPanaderia(clienteId).catch(() => null);
      if (!activo || !nube) return;
      const deOtroNegocio = !!dueno && dueno !== clienteId;
      // Equipo que aún no sabía de quién era su menú: si tiene un menú real se
      // conserva (puede ser más nuevo que la nube) y solo se baja si está vacío
      // o tiene los productos de ejemplo.
      const soloEjemplo = productosPos.length === 0 || productosPos.every((p) => /^pprod-\d$/.test(p.id));
      const equipoSinDueno = !dueno && soloEjemplo;
      if (nube.productos.length > 0 && (deOtroNegocio || equipoSinDueno)) {
        // Se baja el menú de este negocio (reemplaza lo que hubiera en el equipo).
        const cats = nube.categorias.map((c) => ({ id: c.id, nombre: c.nombre, icono: (c.icono || 'general') as IconKey, color: c.color || '#2563eb' }));
        const prods = nube.productos.map((p) => ({
          id: p.id, categoriaId: p.categoriaId, nombre: p.nombre, precio: p.precio, costo: p.costo || 0, stock: p.stock || 0,
          icono: (p.icono || 'general') as IconKey, color: p.color || '#2563eb', codigo: p.codigo || '',
          tipoInventario: p.tipoInventario, recipeId: p.recipeId, descripcion: p.descripcion,
        }));
        menuAnterior.current = null;
        guardarCategorias(cats);
        guardarProductosPos(prods);
        setCatSeleccionada(cats[0]?.id || '');
        if (deOtroNegocio) toast.info('Se cargó el menú de este negocio');
      } else if (deOtroNegocio) {
        // El menú guardado es de otro negocio y este no tiene menú en la nube: se vacía.
        menuAnterior.current = null;
        guardarCategorias([]);
        guardarProductosPos([]);
        setCatSeleccionada('');
      } else if (nube.productos.length > 0 && dueno === clienteId && borradosPendientes.current.productos.size === 0) {
        // Mismo negocio: se suma lo que se agregó desde otro equipo o desde la nube
        // (no se cambia ni se borra nada de lo que ya tiene este equipo).
        // El almuerzo del día y sus adicionales cambian a diario (precio, opciones, cuáles
        // se ofrecen): siempre manda la nube. Los que la nube ya no tiene activos se quitan.
        const deAlmuerzo = (id: string) => id.startsWith('almuerzo-');
        const almuerzoNube = new Map<string, (typeof nube.productos)[number]>(nube.productos.filter((p) => deAlmuerzo(p.id)).map((p) => [p.id, p]));
        const baseProductos = productosPos
          .filter((p) => !deAlmuerzo(p.id) || almuerzoNube.has(p.id))
          .map((p) => {
            const n = almuerzoNube.get(p.id);
            return n ? { ...p, nombre: n.nombre, precio: n.precio, descripcion: n.descripcion, categoriaId: n.categoriaId } : p;
          });
        const almuerzoCambio = JSON.stringify(baseProductos.filter((p) => deAlmuerzo(p.id)))
          !== JSON.stringify(productosPos.filter((p) => deAlmuerzo(p.id)));
        const idsProd = new Set(productosPos.map((p) => p.id));
        const idsCat = new Set(categoriasPos.map((c) => c.id));
        const prodsNuevos = nube.productos.filter((p) => !idsProd.has(p.id)).map((p) => ({
          id: p.id, categoriaId: p.categoriaId, nombre: p.nombre, precio: p.precio, costo: p.costo || 0, stock: p.stock || 0,
          icono: (p.icono || 'general') as IconKey, color: p.color || '#2563eb', codigo: p.codigo || '',
          tipoInventario: p.tipoInventario, recipeId: p.recipeId, descripcion: p.descripcion,
        }));
        const catsNuevas = nube.categorias.filter((c) => !idsCat.has(c.id) && prodsNuevos.some((p) => p.categoriaId === c.id))
          .map((c) => ({ id: c.id, nombre: c.nombre, icono: (c.icono || 'general') as IconKey, color: c.color || '#2563eb' }));
        if (catsNuevas.length) guardarCategorias([...categoriasPos, ...catsNuevas]);
        if (prodsNuevos.length || almuerzoCambio) guardarProductosPos([...baseProductos, ...prodsNuevos]);
        if (prodsNuevos.length) {
          toast.info(`${prodsNuevos.length === 1 ? 'Llegó 1 producto nuevo' : `Llegaron ${prodsNuevos.length} productos nuevos`} al menú`);
        }
      }
      localStorage.setItem(CLAVE_DUENO_MENU, clienteId);
      menuListoParaNube.current = true;
    });
    return () => { activo = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ☁️ Cada cambio del menú (crear, editar, borrar, importar) se refleja en la
  // nube del negocio, para que el celular y las demás cajas vean lo mismo.
  const menuAnterior = useRef<{ prods: Set<string>; cats: Set<string> } | null>(null);
  const borradosPendientes = useRef<{ productos: Set<string>; categorias: Set<string> }>({ productos: new Set(), categorias: new Set() });
  useEffect(() => {
    // Lo que desapareció desde el último cambio fue borrado en este equipo.
    const prods = new Set(productosPos.map((p) => p.id));
    const cats = new Set(categoriasPos.map((c) => c.id));
    const previo = menuAnterior.current;
    if (previo && menuListoParaNube.current) {
      previo.prods.forEach((id) => { if (!prods.has(id)) borradosPendientes.current.productos.add(id); });
      previo.cats.forEach((id) => { if (!cats.has(id)) borradosPendientes.current.categorias.add(id); });
    }
    menuAnterior.current = { prods, cats };
    if (!menuListoParaNube.current) return;
    const clienteId = getLinkedClienteId();
    if (!clienteId || localStorage.getItem(CLAVE_DUENO_MENU) !== clienteId) return;
    const t = window.setTimeout(() => {
      const borrados = {
        productos: [...borradosPendientes.current.productos],
        categorias: [...borradosPendientes.current.categorias],
      };
      void import('../../lib/supabase/panaderiaSyncService').then(({ reemplazarMenuAlimentosEnNube }) =>
        reemplazarMenuAlimentosEnNube(categoriasPos as any, productosPos as any, borrados)).then(() => {
        borrados.productos.forEach((id) => borradosPendientes.current.productos.delete(id));
        borrados.categorias.forEach((id) => borradosPendientes.current.categorias.delete(id));
      }).catch(() => {});
    }, 2500);
    return () => window.clearTimeout(t);
  }, [categoriasPos, productosPos]);

  // El catálogo de Alimentos y Bebidas comparte productos con Inventario.
  // Al entrar, se completa cualquier producto histórico que aún no estuviera
  // en el inventario general y se reflejan allí los cambios de stock/precio.
  useEffect(() => {
    let activo = true;
    const sincronizarConInventario = async () => {
      const inventario = await electronStore.obtenerProductos();
      // Menú vacío pero inventario con productos de este módulo (equipo
      // restaurado desde un respaldo que no traía el menú): se rearma.
      if (productosPos.length === 0) {
        const rearmado = rearmarMenuAlimentos(inventario);
        if (rearmado.productos.length > 0 && activo) {
          setCategoriasPos(rearmado.categorias as CategoriaPos[]);
          setCatSeleccionada(rearmado.categorias[0]?.id || '');
          setProductosPos(rearmado.productos as ProductoPos[]);
          localStorage.setItem('codecpos_panaderia_cats', JSON.stringify(rearmado.categorias));
          localStorage.setItem('codecpos_panaderia_prods', JSON.stringify(rearmado.productos));
        }
        return;
      }
      const porId = new Map(inventario.map((producto: any) => [String(producto.id), producto]));
      const sincronizados: ProductoPos[] = [];
      for (const producto of productosPos) {
        const existente = porId.get(producto.id);
        if (!existente) {
          const categoria = categoriasPos.find((item) => item.id === producto.categoriaId);
          await electronStore.upsertProducto({
            id: producto.id, codigo: producto.codigo, nombre: producto.nombre, precio: producto.precio,
            costo: producto.costo, stock: producto.stock, categoria: categoria?.nombre || 'Alimentos y Bebidas',
            categoriaId: producto.categoriaId, tipoInventario: producto.tipoInventario, recipeId: producto.recipeId,
          });
          sincronizados.push(producto);
        } else {
          sincronizados.push({ ...producto, nombre: existente.nombre, precio: existente.precio, costo: existente.costo, stock: existente.stock, codigo: existente.codigo, tipoInventario: existente.tipoInventario || producto.tipoInventario, recipeId: existente.recipeId || producto.recipeId });
        }
      }
      if (activo) {
        setProductosPos(sincronizados);
        localStorage.setItem('codecpos_panaderia_prods', JSON.stringify(sincronizados));
      }
    };
    sincronizarConInventario();
    return () => { activo = false; };
  // Solo se ejecuta al abrir el módulo; los guardados posteriores ya actualizan ambos orígenes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reflejarInventarioEnAlimentos = useCallback(async () => {
    const inventario = await electronStore.obtenerProductos();
    const porId = new Map(inventario.map((producto: any) => [String(producto.id), producto]));
    setProductosPos((actuales) => {
      const actualizados = actuales.flatMap((producto) => {
        const inventarioProducto = porId.get(producto.id);
        // Vaciar Inventario no borra la configuración visual del menú de
        // Alimentos: así una restauración posterior conserva sus iconos,
        // colores y categorías y vuelve a enlazarse por el mismo ID.
        if (!inventarioProducto) return [producto];
        return [{ ...producto, nombre: inventarioProducto.nombre, precio: inventarioProducto.precio, costo: inventarioProducto.costo, stock: inventarioProducto.stock, codigo: inventarioProducto.codigo, tipoInventario: inventarioProducto.tipoInventario || producto.tipoInventario, recipeId: inventarioProducto.recipeId || producto.recipeId }];
      });
      localStorage.setItem('codecpos_panaderia_prods', JSON.stringify(actualizados));
      return actualizados;
    });
  }, []);

  useEffect(() => {
    window.addEventListener('codecpos:inventario-actualizado', reflejarInventarioEnAlimentos);
    return () => window.removeEventListener('codecpos:inventario-actualizado', reflejarInventarioEnAlimentos);
  }, [reflejarInventarioEnAlimentos]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_MESAS);
      const parsed = raw ? JSON.parse(raw) : null;
      if (Array.isArray(parsed) && parsed.length > 0) { setMesas(parsed); } else {
        const base: MesaConfig[] = [{ id: 'mesa-1', nombre: 'Mesa 1', activa: true }, { id: 'mesa-2', nombre: 'Mesa 2', activa: true }, { id: 'mesa-3', nombre: 'Mesa 3', activa: true }];
        setMesas(base); localStorage.setItem(STORAGE_MESAS, JSON.stringify(base));
      }
    } catch {
      const base: MesaConfig[] = [{ id: 'mesa-1', nombre: 'Mesa 1', activa: true }, { id: 'mesa-2', nombre: 'Mesa 2', activa: true }, { id: 'mesa-3', nombre: 'Mesa 3', activa: true }];
      setMesas(base); localStorage.setItem(STORAGE_MESAS, JSON.stringify(base));
    }
  }, []);

  useEffect(() => {
    const leerCuentas = () => {
      try { const raw = localStorage.getItem(STORAGE_CUENTAS_MESAS); const parsed = raw ? JSON.parse(raw) : {}; setCuentasMesas(parsed && typeof parsed === 'object' ? parsed : {}); } catch { setCuentasMesas({}); }
    };
    leerCuentas();

    // ☁️ Comanda enviada desde el celular de un mesero: useSyncModulosNube ya
    // la guardó en localStorage y dispara este evento para que el salón se
    // repinte sin recargar la pantalla.
    window.addEventListener('codecpos:panaderia-cuentas-sincronizadas', leerCuentas);
    return () => window.removeEventListener('codecpos:panaderia-cuentas-sincronizadas', leerCuentas);
  }, []);

  useEffect(() => { try { if (!localStorage.getItem(GLOBAL_CATS_KEY)) { localStorage.setItem(GLOBAL_CATS_KEY, JSON.stringify(categoriasPos.map(c => ({ id: c.id, nombre: c.nombre, color: c.color })))); } } catch {} }, []);

  // 🚀 FIX FLUIDEZ: se quitó un useEffect(..., [cuentaLibre]) que volvía a
  // serializar y escribir el MISMO JSON en localStorage cada vez que cambiaba
  // cuentaLibre — persistirCuentaLibre() (más abajo), el único lugar que
  // llama setCuentaLibre, ya hace exactamente esa escritura. Doble trabajo
  // síncrono en cada toque de producto en la cuenta libre, sin ningún efecto
  // adicional real.

  // ── Handlers de mesas ────────────────────────────────────────────────────────
  const persistirMesas = (nuevas: MesaConfig[]) => { setMesas(nuevas); localStorage.setItem(STORAGE_MESAS, JSON.stringify(nuevas)); };
  // 🏪 La mesa nueva queda de la sucursal donde se está trabajando ahora
  // (tiendaActivaId) — si el admin está en "Tienda 2" al crearla, esa mesa
  // solo aparecerá en el salón cuando "Tienda 2" esté activa (aquí o en el
  // celular de un mesero asignado a ella).
  // 📡 Cada alta/baja de mesa se publica de inmediato en la nube (además de
  // guardarse en localStorage) — así el celular que escanee el QR de esta
  // sucursal ve la mesa nueva o deja de ver la borrada sin depender de que
  // alguien recuerde tocar "Publicar datos ahora" en Configuración.
  // 🖥️ Terminal principal (migración 0147): si el negocio marcó una, SUS mesas
  // son las correctas. Ella publica la lista completa (con el orden) y las
  // demás cajas la copian y no pueden crear ni borrar mesas. Sin principal,
  // todo sigue como antes.
  const [terminalPrincipal, setTerminalPrincipal] = useState<TerminalPrincipal | null>(() => principalEnCache());
  const rolMesas = rolMesasDe(terminalPrincipal);
  // Pantalla de estación (Cocina, Greca...) a pantalla completa — migración 0148.
  const [pantallaEstacionAbierta, setPantallaEstacionAbierta] = useState(false);

  const publicarMesasPrincipal = (lista: MesaConfig[]) => {
    publicarMesasCompletas(lista)
      .then(({ conservadas }) => {
        if (conservadas.length > 0) {
          toast.info(`Se dejaron en la nube ${conservadas.join(', ')} porque tienen una cuenta abierta. Ciérrala y vuelve a guardar.`);
        }
      })
      .catch((e) => toast.error(`No se pudieron publicar las mesas: ${(e as Error)?.message || e}`));
  };

  const avisarMesasDeLaPrincipal = () => {
    toast.info(`Las mesas se administran en la terminal principal${terminalPrincipal?.nombre ? `: ${terminalPrincipal.nombre}` : ''}.`);
  };

  const agregarMesa = () => {
    if (rolMesas === 'copia') { avisarMesasDeLaPrincipal(); return; }
    // Siguiente número libre: si hay Mesa 1, 2 y 5, la nueva es Mesa 6.
    const mayor = mesas.reduce((max, m) => Math.max(max, Number(m.nombre.match(/(\d+)\s*$/)?.[1]) || 0), 0);
    const nueva: MesaConfig = { id: `mesa-${Date.now()}`, nombre: `Mesa ${mayor + 1}`, activa: true, tiendaId: tiendaActivaId };
    const lista = [...mesas, nueva];
    persistirMesas(lista);
    toast.success('Mesa agregada');
    if (rolMesas === 'principal') { publicarMesasPrincipal(lista); return; }
    // Sin principal: se publica la lista entera para que cada mesa quede con su
    // posición (antes la nueva subía sola con orden 0 y el celular la mostraba
    // revuelta).
    import('../../lib/supabase/panaderiaSyncService')
      .then(({ pushCatalogoPanaderia }) => pushCatalogoPanaderia({ categorias: [], productos: [], mesas: lista }))
      .catch(() => {});
  };
  const quitarMesa = (id: string) => {
    if (!puedeAdministrarPanaderia) { notificarAccesoDenegado(); return; }
    if (rolMesas === 'copia') { avisarMesasDeLaPrincipal(); return; }
    const lista = mesas.filter(m => m.id !== id);
    persistirMesas(lista);
    toast.success('Mesa eliminada');
    if (rolMesas === 'principal') { publicarMesasPrincipal(lista); return; }
    import('../../lib/supabase/panaderiaSyncService')
      .then(({ eliminarMesaEnNube }) => eliminarMesaEnNube(id))
      .catch(() => {});
  };

  // Conoce la principal al abrir y se entera si otra caja la cambia.
  useEffect(() => {
    let activo = true;
    obtenerTerminalPrincipal().then((p) => { if (activo) setTerminalPrincipal(p); }).catch(() => {});
    const quitar = suscribirTerminalPrincipal((p) => { if (activo) setTerminalPrincipal(p); });
    return () => { activo = false; quitar(); };
  }, []);

  // Caja que copia: baja las mesas de la nube al abrir, al volver a la
  // ventana y cada vez que la principal las cambia.
  useEffect(() => {
    if (rolMesas !== 'copia') return;
    let activo = true;
    const traer = () => {
      descargarTodasLasMesas().then((lista) => {
        if (!activo || !lista || lista.length === 0) return;
        persistirMesas(lista.map((m) => ({ id: m.id, nombre: m.nombre, activa: m.activa, tiendaId: m.tiendaId ?? undefined })));
      }).catch(() => {});
    };
    traer();
    const quitar = suscribirMesasNube(traer);
    const alVolver = () => { if (document.visibilityState === 'visible') traer(); };
    document.addEventListener('visibilitychange', alVolver);
    return () => { activo = false; quitar(); document.removeEventListener('visibilitychange', alVolver); };
  }, [rolMesas]); // eslint-disable-line react-hooks/exhaustive-deps

  const hacerEstaLaPrincipal = async (nombre: string) => {
    try {
      const p = await marcarEsteEquipoComoPrincipal(nombre);
      setTerminalPrincipal(p);
      toast.success(`${p.nombre} es ahora la terminal principal. Sus mesas quedan en todos los equipos.`);
      publicarMesasPrincipal(mesas);
    } catch (e) {
      toast.error(`No se pudo marcar como principal: ${(e as Error)?.message || e}`);
      throw e;
    }
  };
  // Solo las mesas de la sucursal activa — mismo criterio que la RLS del lado
  // servidor (migración 0093): sin sucursal asignada = mesas de tienda_principal.
  const mesasVisibles = useMemo(
    () => mesas.filter((m) => (m.tiendaId || null) === tiendaActivaId),
    [mesas, tiendaActivaId]
  );

  // 👥 Dividir la cuenta: cada persona se cobra aparte y la mesa sigue abierta con lo demás.
  const [mesaDividiendo, setMesaDividiendo] = useState<MesaConfig | null>(null);
  const cobrarParteDeMesa = (mesa: MesaConfig, persona: number, partes: Array<{ producto: { id: string }; cantidad: number }>) => {
    try {
      const cuenta = cuentasMesas[mesa.id] || [];
      // Con la ficha completa de cada producto (código, costo, receta) para que descuente bien.
      const transferir = partes
        .map((pt) => {
          const linea = cuenta.find((it) => String(it.producto.id) === String(pt.producto.id));
          return linea ? { ...linea, cantidad: pt.cantidad } : null;
        })
        .filter(Boolean);
      if (transferir.length === 0) { toast.error('Esa persona no tiene productos'); return; }
      localStorage.setItem(STORAGE_TRANSFER_CART, JSON.stringify(transferir));
      localStorage.setItem('codecpos_cobro_parcial', JSON.stringify({
        mesaId: mesa.id, persona, items: partes.map((pt) => ({ id: String(pt.producto.id), cantidad: pt.cantidad })),
      }));
      localStorage.setItem('codecpos_volver_a_alimentos', '1');
      // En el carrito general, NO en el de la mesa: el punto de venta guarda su carrito en
      // la mesa activa y pisaría la cuenta de todos con lo de esta persona.
      localStorage.setItem('codecpos_mesa_activa', 'general');
      localStorage.setItem('codecpos_panaderia_origen', mesa.id);
      localStorage.setItem('codecpos_referencia_mesa', `${mesa.nombre} · Persona ${persona}`);
      // Al cerrar la factura de esta persona, la caja vuelve aquí y abre otra vez el reparto.
      localStorage.setItem('codecpos_volver_a_division', mesa.id);
      setMesaDividiendo(null);
      navigate('/pos');
    } catch (error) { console.error('Error cobrando parte de la mesa:', error); toast.error('No se pudo pasar al cobro. Intenta de nuevo.'); }
  };

  // Vuelta del cobro de una persona: se abre otra vez el reparto con las que faltan,
  // hasta que la mesa quede en cero. Espera a que carguen las mesas y sus cuentas.
  useEffect(() => {
    const mesaId = localStorage.getItem('codecpos_volver_a_division');
    if (!mesaId) return;
    const mesa = mesas.find((x) => x.id === mesaId);
    if (!mesa) return;
    if (!leerDivision(mesaId)) {
      // Pagó la última persona: la mesa quedó libre.
      localStorage.removeItem('codecpos_volver_a_division');
      toast.success(`${mesa.nombre} quedó saldada`, { description: 'Todas las personas pagaron.' });
      return;
    }
    if (!(cuentasMesas[mesaId] || []).length) return;
    localStorage.removeItem('codecpos_volver_a_division');
    setMesaSeleccionada(mesa);
    setMesaDividiendo(mesa);
  }, [mesas, cuentasMesas]); // eslint-disable-line react-hooks/exhaustive-deps

  const abrirMesaEnPOS = (mesa?: MesaConfig | null) => {
    try {
      localStorage.removeItem('codecpos_cobro_parcial'); // cobro de la mesa completa
      localStorage.removeItem('codecpos_volver_a_division');
      const cuentaTransferir = mesa ? (cuentasMesas[mesa.id] || []) : cuentaLibre;
      if (cuentaTransferir.length === 0) { toast.error('No hay productos en la cuenta para transferir a POS'); return; }
      localStorage.setItem(STORAGE_TRANSFER_CART, JSON.stringify(cuentaTransferir));
      // Después de cobrar y cerrar la factura, la caja regresa aquí sola.
      localStorage.setItem('codecpos_volver_a_alimentos', '1');
      localStorage.setItem('codecpos_mesa_activa', mesa ? mesa.id : 'general');
      localStorage.setItem('codecpos_panaderia_origen', mesa ? mesa.id : 'libre');
      if (mesa) {
        localStorage.setItem('codecpos_referencia_mesa', mesa.nombre);
      } else {
        localStorage.removeItem('codecpos_referencia_mesa');
      }
      navigate('/pos');
    } catch (error) { console.error('Error transfiriendo cuenta a POS:', error); toast.error('Error al transferir al POS. Intenta de nuevo.'); }
  };

  // 🍳 Envía el pedido actual de la mesa a la pantalla de Cocina/Bar — a
  // diferencia de persistirCuentas() (que solo espeja el estado de la
  // cuenta), esto crea un tiquete de comanda nuevo con su propio estado
  // (pendiente → preparando → listo) para que cocina sepa qué preparar.
  // ↕️ Ordenar categorías (alfabético o a mano): administrador y cajero.
  const [ordenandoCategorias, setOrdenandoCategorias] = useState(false);

  // 🧾 Cuenta impresa y pendiente de pago: el cliente pidió la cuenta, se le
  // imprimió (con la propina sugerida) y la mesa sigue abierta hasta que pague.
  const { propinaActiva, porcentajePropinaPredeterminado } = useBusinessContext();
  const STORAGE_CUENTA_IMPRESA = 'codecpos_mesas_cuenta_impresa';
  const [cuentasImpresas, setCuentasImpresas] = useState<Record<string, { fecha: string; total: number }>>(() => {
    try { const v = JSON.parse(localStorage.getItem(STORAGE_CUENTA_IMPRESA) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
  });
  const guardarCuentasImpresas = (v: Record<string, { fecha: string; total: number }>) => {
    setCuentasImpresas(v);
    try { localStorage.setItem(STORAGE_CUENTA_IMPRESA, JSON.stringify(v)); } catch { /* ignorar */ }
  };
  const imprimirCuentaMesa = async (mesa: MesaConfig) => {
    const items = cuentasMesas[mesa.id] || [];
    if (items.length === 0) { toast.error('La mesa no tiene productos'); return; }
    const subtotal = totalMesa(mesa.id);
    const porcentaje = propinaActiva ? Math.max(0, Number(porcentajePropinaPredeterminado) || 0) : 0;
    const propina = Math.round(subtotal * porcentaje / 100);
    try {
      const { printCuentaPendiente } = await import('../../lib/thermalPrinter');
      const ok = await printCuentaPendiente({
        mesaNombre: mesa.nombre,
        meseroNombre: usuarioActual?.nombreCompleto || usuarioActual?.username,
        items: items.map((it) => ({ nombre: it.producto.nombre, cantidad: Number(it.cantidad) || 0, precio: Number(it.producto.precio) || 0 })),
        subtotal, propina, porcentajePropina: porcentaje,
      });
      if (!ok) { toast.error('No se pudo imprimir la cuenta. Revisa la impresora.'); return; }
      guardarCuentasImpresas({ ...cuentasImpresas, [mesa.id]: { fecha: new Date().toISOString(), total: subtotal } });
      toast.success(`Cuenta de ${mesa.nombre} impresa`, { description: 'La mesa queda pendiente de pago.' });
    } catch (error) {
      console.error('Error imprimiendo cuenta:', error);
      toast.error('Error al imprimir la cuenta');
    }
  };
  // Mesa cobrada o vaciada: deja de estar pendiente de pago.
  useEffect(() => {
    const pendientes = Object.keys(cuentasImpresas).filter((id) => !(cuentasMesas[id] || []).length);
    if (pendientes.length) {
      const v = { ...cuentasImpresas };
      pendientes.forEach((id) => delete v[id]);
      guardarCuentasImpresas(v);
    }
  }, [cuentasMesas]);

  // Lo que ya se envió de cada mesa desde esta caja ({ mesa: { producto: cantidad } }):
  // así el botón solo manda lo nuevo, igual que el celular.
  const STORAGE_ENVIADO = 'codecpos_mesas_enviado';
  const leerEnviado = (): Record<string, Record<string, number>> => {
    try { const v = JSON.parse(localStorage.getItem(STORAGE_ENVIADO) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
  };
  const marcarEnviado = (mesaId: string, items: ItemEnvio[]) => {
    const todo = leerEnviado();
    const mesa = { ...(todo[mesaId] || {}) };
    for (const it of items) mesa[it.productoId] = (mesa[it.productoId] || 0) + it.cantidad;
    todo[mesaId] = mesa;
    try { localStorage.setItem(STORAGE_ENVIADO, JSON.stringify(todo)); } catch { /* ignorar */ }
  };
  // Mesa vacía (cobrada o liberada): se olvida lo enviado para empezar de cero.
  useEffect(() => {
    const todo = leerEnviado();
    let cambio = false;
    for (const mesaId of Object.keys(todo)) {
      if (!(cuentasMesas[mesaId] || []).length) { delete todo[mesaId]; cambio = true; }
    }
    if (cambio) { try { localStorage.setItem(STORAGE_ENVIADO, JSON.stringify(todo)); } catch { /* ignorar */ } }
  }, [cuentasMesas]);

  // 🍳 Envía lo nuevo de la mesa a las estaciones (o a Cocina/Bar si el negocio
  // no tiene estaciones). Crea comandas nuevas con su propio estado
  // (pendiente → preparando → listo); la cuenta de la mesa sigue siendo una.
  const enviarMesaACocina = async (mesa: MesaConfig) => {
    const items = cuentasMesas[mesa.id] || [];
    if (items.length === 0) { toast.error('No hay productos en la mesa para enviar'); return; }

    const clienteId = getLinkedClienteId();
    if (!clienteId) {
      toast.error('Esta caja no está vinculada a la nube', { description: 'Ve a Configuración > Sincronización para activar Cocina/Bar' });
      return;
    }

    const enviado = leerEnviado()[mesa.id] || {};
    const porProducto = new Map<string, ItemEnvio>();
    for (const it of items) {
      const id = String(it.producto.id);
      const previo = porProducto.get(id);
      porProducto.set(id, { productoId: id, nombre: it.producto.nombre, cantidad: (previo?.cantidad || 0) + (Number(it.cantidad) || 0) });
    }
    const nuevos = [...porProducto.values()]
      .map((it) => ({ ...it, cantidad: it.cantidad - (enviado[it.productoId] || 0) }))
      .filter((it) => it.cantidad > 0);
    if (nuevos.length === 0) {
      toast.info(`Todo lo de ${mesa.nombre} ya se envió`, { description: 'Agrega productos nuevos para mandar otro pedido.' });
      return;
    }

    const activas = estacionesCaja.filter((e) => e.activa);
    if (activas.length > 0) { setEnvioEstaciones({ mesa, items: nuevos }); return; }

    try {
      const { enviarComanda } = await import('../../lib/supabase/panaderiaSyncService');
      await enviarComanda(
        clienteId,
        mesa.id,
        mesa.nombre,
        nuevos.map((it) => ({ nombre: it.nombre, cantidad: it.cantidad })),
        usuarioActual?.nombreCompleto || usuarioActual?.username,
        undefined,
        mesa.tiendaId
      );
      marcarEnviado(mesa.id, nuevos);
      toast.success(`Pedido de ${mesa.nombre} enviado a Cocina/Bar`);
    } catch (error) {
      console.error('Error enviando comanda:', error);
      toast.error('Error al enviar el pedido a Cocina/Bar');
    }
  };

  const avanzarEstadoComanda = async (comanda: Comanda, nuevoEstado: EstadoComanda) => {
    try {
      const { actualizarEstadoComanda } = await import('../../lib/supabase/panaderiaSyncService');
      await actualizarEstadoComanda(comanda.id, nuevoEstado);
      setComandas((prev) =>
        nuevoEstado === 'entregado' || nuevoEstado === 'cancelado'
          ? prev.filter((c) => c.id !== comanda.id)
          : prev.map((c) => (c.id === comanda.id ? { ...c, estado: nuevoEstado } : c))
      );
    } catch (error) {
      console.error('Error actualizando estado de comanda:', error);
      toast.error('No se pudo actualizar el pedido');
    }
  };

  const imprimirComanda = async (comanda: Comanda) => {
    try {
      const { printComandaReceipt } = await import('../../lib/thermalPrinter');
      const ok = await printComandaReceipt({
        mesaNombre: comanda.mesaNombre || comanda.mesaLocalId,
        meseroNombre: comanda.meseroNombre,
        nota: comanda.nota,
        hora: new Date(comanda.createdAt).toLocaleTimeString('es-CO'),
        items: comanda.items.map((it) => ({ nombre: it.nombre, cantidad: it.cantidad, nota: it.nota })),
      });
      if (ok) toast.success('Comanda enviada a imprimir');
      else toast.error('No se pudo imprimir la comanda — revisa la impresora asignada a Cocina/Bar');
    } catch (error) {
      console.error('Error imprimiendo comanda:', error);
      toast.error('Error al imprimir la comanda');
    }
  };

  const transferirCarritoAuxiliarAMesa = (mesaId: string, mesaNombre: string) => {
    if (cuentaLibre.length === 0) { toast.error('El carrito auxiliar está vacío'); return; }
    const actuales = Array.isArray(cuentasMesas[mesaId]) ? cuentasMesas[mesaId] : [];
    const combinados = [...actuales];
    cuentaLibre.forEach((item) => {
      const existente = combinados.find((it) => it.producto.id === item.producto.id);
      if (existente) {
        existente.cantidad += item.cantidad;
      } else {
        combinados.push({ ...item });
      }
    });
    persistirCuentas({ ...cuentasMesas, [mesaId]: combinados });
    persistirCuentaLibre([]);
    setShowAgregarMesaDropdown(false);
    toast.success(`Pedido transferido a ${mesaNombre}`);
  };

  const abrirModalMesa = (mesa: MesaConfig) => { setMesaSeleccionada(mesa); setProductoMesaId(''); setCantidadMesa('1'); setBusquedaMesa(''); };
  const cerrarModalMesa = () => { setMesaSeleccionada(null); setProductoMesaId(''); setCantidadMesa('1'); };

  const persistirCuentas = (map: Record<string, ItemMesa[]>, mesaTocada?: string) => {
    // Mesas que cambiaron aquí: al recuperar de la nube no se pisan (cambiosMesaLocal.ts).
    for (const mesaId of new Set([...Object.keys(map), ...Object.keys(cuentasMesas)])) {
      if (JSON.stringify(map[mesaId] || []) !== JSON.stringify(cuentasMesas[mesaId] || [])) marcarCambioLocalMesa(mesaId);
    }
    setCuentasMesas(map);
    localStorage.setItem(STORAGE_CUENTAS_MESAS, JSON.stringify(map));

    // ☁️ Espeja la cuenta en la nube para que el celular del mesero vea la
    // mesa como la dejó la caja (típicamente: liberada tras cobrarla).
    // Best-effort — si no hay internet o el negocio no está vinculado, no
    // pasa nada: la cuenta ya quedó guardada localmente, como siempre.
    const mesasAEnviar = mesaTocada ? [mesaTocada] : Object.keys(map);
    // Quién atiende cada mesa: se conserva quien la abrió (mesera o caja); al
    // vaciarse la mesa se olvida. Sale en la tirilla y bloquea la mesa a otros meseros.
    let meseros: Record<string, string> = {};
    try { meseros = JSON.parse(localStorage.getItem('codecpos_mesas_mesero') || '{}') || {}; } catch { meseros = {}; }
    for (const mesaId of mesasAEnviar) {
      const ocupada = (map[mesaId] || []).length > 0;
      if (!ocupada) delete meseros[mesaId];
      else if (!meseros[mesaId]) meseros[mesaId] = usuarioActual?.nombreCompleto || usuarioActual?.username || 'Caja';
    }
    try { localStorage.setItem('codecpos_mesas_mesero', JSON.stringify(meseros)); } catch { /* ignorar */ }
    Promise.all([
      import('../../lib/supabase/tenantLink'),
      import('../../lib/supabase/panaderiaSyncService'),
    ])
      .then(([{ getLinkedClienteId }, { guardarCuentaMesa }]) => {
        const clienteId = getLinkedClienteId();
        if (!clienteId) return;
        return Promise.all(
          mesasAEnviar.map((mesaId) =>
            guardarCuentaMesa(
              clienteId,
              mesaId,
              (map[mesaId] || []).map((it) => ({
                producto: {
                  id: it.producto.id,
                  nombre: it.producto.nombre,
                  precio: Number(it.producto.precio) || 0,
                  codigo: it.producto.codigo,
                },
                cantidad: Number(it.cantidad) || 0,
                // Almuerzos numerados del celular: la caja no los borra al guardar la mesa.
                ...(Array.isArray((it as any).detalles) && (it as any).detalles.length ? { detalles: (it as any).detalles } : {}),
              })),
              'electron',
              meseros[mesaId],
              mesas.find((m) => m.id === mesaId)?.tiendaId ?? null
            ).catch(() => {})
          )
        );
      })
      .catch(() => { /* sin nube */ });
  };
  const persistirCuentaLibre = (items: ItemMesa[]) => { setCuentaLibre(items); try { localStorage.setItem(STORAGE_CUENTA_LIBRE, JSON.stringify(items)); } catch {} };

  // 🔎 Buscador del pedido de la mesa: sin tildes ni mayúsculas, varias palabras a la vez
  // ("hambur mex"), también por categoría o código. Primero lo que empieza igual.
  const [busquedaMesa, setBusquedaMesa] = useState('');
  const inputBusquedaMesa = useRef<HTMLInputElement>(null);
  // Quita tildes: "cafe" encuentra "CAFÉ".
  const normalizarBusqueda = (t: unknown) => String(t ?? '').toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').trim();
  const resultadosMesa = useMemo(() => {
    const q = normalizarBusqueda(busquedaMesa);
    if (!q) return [];
    const palabras = q.split(/\s+/).filter(Boolean);
    const conPuntaje = (productos as any[]).flatMap((p) => {
      const nombre = normalizarBusqueda(p.nombre);
      const texto = `${nombre} ${normalizarBusqueda(p.categoria)} ${normalizarBusqueda(p.codigo)}`;
      if (!palabras.every((w) => texto.includes(w))) return [];
      const puntaje = nombre.startsWith(q) ? 0 : nombre.split(/\s+/).some((w) => w.startsWith(palabras[0])) ? 1 : 2;
      return [{ p, puntaje, nombre }];
    });
    return conPuntaje.sort((a, b) => a.puntaje - b.puntaje || a.nombre.localeCompare(b.nombre, 'es', { numeric: true })).slice(0, 40).map((x) => x.p);
  }, [busquedaMesa, productos]);

  const agregarItemMesa = (productoElegido?: any) => {
    if (!mesaSeleccionada) return;
    const producto = productoElegido || productos.find((p: any) => String(p.id) === String(productoMesaId));
    const cantidad = Math.max(1, Math.floor(Number(cantidadMesa) || 1));
    if (!producto) { toast.error('Busca y toca un producto'); return; }
    const productoNormalizado: ProductoMesa = { id: String(producto.id), codigo: String(producto.codigo || producto.nombre || producto.id), nombre: String(producto.nombre || 'Producto'), precio: Number(producto.precio) || 0, stock: Number(producto.stock) > 0 ? Number(producto.stock) : 999999, categoria: String(producto.categoria || 'General'), costo: Number(producto.costo) || 0, pesable: Boolean(producto.pesable), aplicaIVA: Boolean(producto.aplicaIVA), tipoInventario: producto.tipoInventario, recipeId: producto.recipeId };
    const actuales = Array.isArray(cuentasMesas[mesaSeleccionada.id]) ? cuentasMesas[mesaSeleccionada.id] : [];
    const existente = actuales.find((it) => it.producto.id === productoNormalizado.id);
    const nuevos = existente ? actuales.map((it) => it.producto.id === productoNormalizado.id ? { ...it, cantidad: it.cantidad + cantidad } : it) : [...actuales, { producto: productoNormalizado, cantidad }];
    persistirCuentas({ ...cuentasMesas, [mesaSeleccionada.id]: nuevos });
    setProductoMesaId(''); setCantidadMesa('1');
    toast.success(`${cantidad > 1 ? `${cantidad} × ` : ''}${producto.nombre} agregado`);
    // Listo para buscar el siguiente producto sin tocar nada más.
    setBusquedaMesa('');
    window.setTimeout(() => inputBusquedaMesa.current?.focus(), 30);
  };

  const quitarItemMesa = (productoId: string) => {
    if (!mesaSeleccionada) return;
    const actuales = Array.isArray(cuentasMesas[mesaSeleccionada.id]) ? cuentasMesas[mesaSeleccionada.id] : [];
    persistirCuentas({ ...cuentasMesas, [mesaSeleccionada.id]: actuales.filter((it) => it.producto.id !== productoId) });
  };

  const totalMesa = (mesaId: string) => (Array.isArray(cuentasMesas[mesaId]) ? cuentasMesas[mesaId] : []).reduce((sum, it) => sum + ((Number(it.producto?.precio) || 0) * (Number(it.cantidad) || 0)), 0);

  // ── Handlers POS Táctil ──────────────────────────────────────────────────────
  const productosCategoriaActual = productosPos.filter((p) => p.categoriaId === catSeleccionada);
  const cuentaActivaActual = mesaSeleccionada ? (cuentasMesas[mesaSeleccionada.id] || []) : cuentaLibre;
  const totalItemsCuentaActiva = cuentaActivaActual.reduce((sum, it) => sum + (Number(it.cantidad) || 0), 0);
  const totalCuentaActiva = cuentaActivaActual.reduce((sum, it) => sum + ((Number(it.producto.precio) || 0) * (Number(it.cantidad) || 0)), 0);

  const guardarCategorias = (nuevas: CategoriaPos[]) => {
    setCategoriasPos(nuevas);
    localStorage.setItem('codecpos_panaderia_cats', JSON.stringify(nuevas));
    // 🛡️ Otros módulos (ej. Veterinaria > Alimentos a Granel) también escriben
    // categorías con color en este mismo índice global — se hace merge por
    // prefijo de id en vez de sobrescribir, para no borrar las de ellos.
    try {
      const globalRaw = localStorage.getItem(GLOBAL_CATS_KEY);
      const globales: { id: string; nombre: string; color: string }[] = globalRaw ? JSON.parse(globalRaw) : [];
      const deOtrosModulos = globales.filter((g) => !g.id.startsWith('cat-'));
      localStorage.setItem(GLOBAL_CATS_KEY, JSON.stringify([...deOtrosModulos, ...nuevas.map(c => ({ id: c.id, nombre: c.nombre, color: c.color }))]));
    } catch { localStorage.setItem(GLOBAL_CATS_KEY, JSON.stringify(nuevas.map(c => ({ id: c.id, nombre: c.nombre, color: c.color })))); }
  };
  const guardarProductosPos = (nuevos: ProductoPos[]) => {
    setProductosPos(nuevos);
    localStorage.setItem('codecpos_panaderia_prods', JSON.stringify(nuevos));
    window.dispatchEvent(new Event('codecpos:inventario-actualizado'));
  };

  // ✋ Mantener presionado (medio segundo) una categoría o un producto abre el menú
  // Editar / Eliminar. Solo administradores; el toque normal sigue funcionando igual.
  type ObjetivoMenu = { tipo: 'categoria' | 'producto'; id: string; nombre: string };
  const [menuAcciones, setMenuAcciones] = useState<ObjetivoMenu | null>(null);
  const temporizadorPresion = useRef<number | null>(null);
  const presionDisparada = useRef(false);
  const inicioPresion = useRef<{ x: number; y: number } | null>(null);
  const cancelarPresion = () => {
    if (temporizadorPresion.current) { window.clearTimeout(temporizadorPresion.current); temporizadorPresion.current = null; }
  };
  const fuePresionLarga = () => {
    if (presionDisparada.current) { presionDisparada.current = false; return true; }
    return false;
  };
  const presionLarga = (objetivo: ObjetivoMenu) => ({
    onPointerDown: (e: React.PointerEvent) => {
      presionDisparada.current = false;
      if (!puedeAdministrarPanaderia) return;
      inicioPresion.current = { x: e.clientX, y: e.clientY };
      cancelarPresion();
      temporizadorPresion.current = window.setTimeout(() => {
        presionDisparada.current = true;
        try { navigator.vibrate?.(30); } catch { /* sin vibración */ }
        setMenuAcciones(objetivo);
      }, 550);
    },
    onPointerMove: (e: React.PointerEvent) => {
      // Si el dedo se desliza (para hacer scroll), no es una presión larga.
      const ini = inicioPresion.current;
      if (ini && Math.hypot(e.clientX - ini.x, e.clientY - ini.y) > 12) cancelarPresion();
    },
    onPointerUp: cancelarPresion,
    onPointerLeave: cancelarPresion,
    onPointerCancel: cancelarPresion,
    // Con mouse: clic derecho abre el mismo menú Editar / Eliminar.
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault();
      cancelarPresion();
      if (puedeAdministrarPanaderia) setMenuAcciones(objetivo);
    },
  });
  const editarDesdeMenu = () => {
    const m = menuAcciones; setMenuAcciones(null);
    if (!m) return;
    if (m.tipo === 'categoria') { const c = categoriasPos.find((x) => x.id === m.id); if (c) abrirEdicionCategoria(c); }
    else { const p = productosPos.find((x) => x.id === m.id); if (p) abrirEdicionProducto(p); }
  };
  const eliminarDesdeMenu = () => {
    const m = menuAcciones; setMenuAcciones(null);
    if (!m) return;
    if (m.tipo === 'categoria') void confirmarEliminarCategoria(m.id);
    else void confirmarEliminarProducto(m.id);
  };

  const abrirEdicionCategoria = (categoria: CategoriaPos) => {
    if (!puedeAdministrarPanaderia) { notificarAccesoDenegado(); return; }
    setCategoriaEditando(categoria); setNuevaCat({ nombre: categoria.nombre, icono: categoria.icono, color: categoria.color }); setShowCategoriaForm(true);
  };
  const abrirEdicionProducto = (producto: ProductoPos) => {
    if (!puedeAdministrarPanaderia) { notificarAccesoDenegado(); return; }
    const recetaAsociada = recetas.find(r => r.productoId === producto.id);
    const lineasExistentes = recetaAsociada ? recetaIngredientes.filter((ri) => ri.recipeId === recetaAsociada.id).map((ri) => ({ ingredientId: ri.ingredientId, cantidad: ri.cantidad.toString(), unidad: ri.unidad })) : [{ ingredientId: '', cantidad: '', unidad: 'g' }];
    setProductoEditando(producto);
    setProductoForm({ categoriaId: producto.categoriaId, nombre: producto.nombre, precioVenta: producto.precio.toString(), precioCosto: producto.costo?.toString() || '0', stock: producto.stock?.toString() || '0', codigo: producto.codigo || '', icono: producto.icono, color: producto.color, tipoInventario: producto.tipoInventario || 'directo' });
    setProductoRecetaLineas(lineasExistentes.length > 0 ? lineasExistentes : [{ ingredientId: '', cantidad: '', unidad: 'g' }]);
    setShowProductoForm(true);
  };

  const guardarCategoriaForm = () => {
    if (!puedeAdministrarPanaderia) { notificarAccesoDenegado(); return; }
    if (!nuevaCat.nombre.trim()) return toast.error('Nombre de categoría obligatorio');
    if (categoriaEditando) { guardarCategorias(categoriasPos.map(c => c.id === categoriaEditando.id ? { ...c, ...nuevaCat } : c)); toast.success('Categoría actualizada'); }
    else { const id = `cat-${Date.now()}`; guardarCategorias([...categoriasPos, { id, ...nuevaCat }]); if (!catSeleccionada) setCatSeleccionada(id); toast.success('Categoría táctil creada'); }
    setCategoriaEditando(null); setShowCategoriaForm(false); setNuevaCat({ nombre: '', icono: 'pan', color: '#2563eb' });
  };

  const confirmarEliminarCategoria = async (id: string) => {
    if (!puedeAdministrarPanaderia) { notificarAccesoDenegado(); return; }
    const categoria = categoriasPos.find(c => c.id === id);
    if (!categoria) return;
    if (!window.confirm(`Eliminar categoría "${categoria.nombre}" y todos sus productos asociados?`)) return;
    const idsProductos = productosPos.filter((producto) => producto.categoriaId === id).map((producto) => producto.id);
    await electronStore.eliminarProductos(idsProductos);
    const nuevas = categoriasPos.filter(c => c.id !== id);
    guardarCategorias(nuevas); guardarProductosPos(productosPos.filter(p => p.categoriaId !== id));
    if (catSeleccionada === id) setCatSeleccionada(nuevas[0]?.id || '');
    toast.success('Categoría eliminada');
  };

  const guardarProductoForm = async () => {
    if (!puedeAdministrarPanaderia) { notificarAccesoDenegado(); return; }
    const catId = productoForm.categoriaId || catSeleccionada;
    if (!catId) return toast.error('Selecciona una categoría primero');
    if (!productoForm.nombre.trim() || !productoForm.precioVenta) return toast.error('Completa nombre y precio de venta');
    if (!productoForm.precioCosto) return toast.error('Completa precio de costo');
    if (!productoForm.stock) return toast.error('Completa stock disponible');
    const precioVenta = Number(productoForm.precioVenta) || 0;
    const precioCosto = Number(productoForm.precioCosto) || 0;
    const stockInicial = Math.max(0, Number(productoForm.stock) || 0);
    const codigoFinal = productoForm.codigo.trim() || `PAN-${Date.now()}`;
    const categoriaNombre = categoriasPos.find((c) => c.id === catId)?.nombre || 'Panadería';
    const recipeId = productoEditando?.recipeId || `REC-${Date.now()}`;
    const isReceta = productoForm.tipoInventario === 'receta';
    const lineasValidas = productoRecetaLineas.filter((l) => l.ingredientId && Number(l.cantidad) > 0);
    if (isReceta && lineasValidas.length === 0) return toast.error('Agrega al menos un ingrediente para la receta');
    const productoPayload: Partial<InventarioProductoItem> = { id: productoEditando?.id || `pprod-${Date.now()}`, codigo: codigoFinal, nombre: productoForm.nombre.trim(), precio: precioVenta, costo: precioCosto, stock: stockInicial, categoria: categoriaNombre, categoriaId: catId, icono: productoForm.icono, color: productoForm.color, pesable: false, aplicaIVA: false, tipoInventario: isReceta ? 'receta' : 'directo', recipeId: isReceta ? recipeId : undefined };
    try {
      const productoGuardado = await electronStore.upsertProducto(productoPayload);
      const productoPos: ProductoPos = { id: productoGuardado.id, categoriaId: catId, nombre: productoGuardado.nombre, precio: productoGuardado.precio, costo: productoGuardado.costo, stock: productoGuardado.stock, codigo: productoGuardado.codigo, icono: productoForm.icono, color: productoForm.color, tipoInventario: productoGuardado.tipoInventario, recipeId: productoGuardado.recipeId };
      guardarProductosPos(productoEditando ? productosPos.map((p) => (p.id === productoEditando.id ? productoPos : p)) : [...productosPos, productoPos]);
      if (isReceta) {
        const receta: RecetaItem = { id: recipeId, nombre: `${productoPos.nombre} - Receta`, productoId: productoPos.id, activa: true, rendimiento: 1 };
        await electronStore.guardarRecetas([...recetas.filter((r) => r.productoId !== productoPos.id), receta], lineasValidas.map((linea, index) => ({ id: `RI-${Date.now()}-${index}`, recipeId, ingredientId: linea.ingredientId, cantidad: Number(linea.cantidad) || 0, unidad: linea.unidad || 'und' })) as any);
      } else if (productoEditando?.recipeId) {
        await electronStore.guardarRecetas(recetas.filter((r) => r.productoId !== productoPos.id) as any, recetaIngredientes.filter((ri) => ri.recipeId !== productoEditando.recipeId) as any);
      }
      toast.success(productoEditando ? 'Producto actualizado' : 'Producto creado');
      setProductoEditando(null); setShowProductoForm(false);
      setProductoForm({ categoriaId: '', nombre: '', precioVenta: '', precioCosto: '', stock: '0', codigo: '', icono: 'pan', color: '#2563eb', tipoInventario: 'directo' });
      setProductoRecetaLineas([{ ingredientId: '', cantidad: '', unidad: 'g' }]);
      await cargar();
    } catch (error) { console.error('Error guardando producto:', error); toast.error('No se pudo guardar el producto.'); }
  };

  const confirmarEliminarProducto = async (id: string) => {
    if (!puedeAdministrarPanaderia) { notificarAccesoDenegado(); return; }
    const producto = productosPos.find(p => p.id === id);
    if (!producto) return;
    if (!window.confirm(`Eliminar producto "${producto.nombre}"?`)) return;
    await electronStore.eliminarProductos([id]);
    guardarProductosPos(productosPos.filter(p => p.id !== id)); toast.success('Producto eliminado');
  };

  const handleDragStartCategoria = (event: React.DragEvent<HTMLElement>, index: number) => { setDragCategoriaIndex(index); event.dataTransfer.effectAllowed = 'move'; };
  const handleDragOverCategoria = (event: React.DragEvent<HTMLElement>) => { event.preventDefault(); };
  const handleDropCategoria = (event: React.DragEvent<HTMLElement>, index: number) => {
    event.preventDefault();
    if (dragCategoriaIndex === null || dragCategoriaIndex === index) return;
    const nueva = [...categoriasPos]; const [moved] = nueva.splice(dragCategoriaIndex, 1); nueva.splice(index, 0, moved);
    guardarCategorias(nueva); setDragCategoriaIndex(null);
  };

  const handleDragStartProducto = (event: React.DragEvent<HTMLElement>, index: number) => { setDragProductoIndex(index); event.dataTransfer.effectAllowed = 'move'; };
  const handleDragOverProducto = (event: React.DragEvent<HTMLElement>) => { event.preventDefault(); };
  const handleDropProducto = (event: React.DragEvent<HTMLElement>, index: number) => {
    event.preventDefault();
    if (dragProductoIndex === null || dragProductoIndex === index) return;
    const ordenFiltrada = [...productosCategoriaActual]; const [moved] = ordenFiltrada.splice(dragProductoIndex, 1); ordenFiltrada.splice(index, 0, moved);
    const ordenReemplazo = [...ordenFiltrada];
    const nuevos = productosPos.reduce<ProductoPos[]>((acc, producto) => { if (producto.categoriaId === catSeleccionada) { const siguiente = ordenReemplazo.shift(); if (siguiente) acc.push(siguiente); } else { acc.push(producto); } return acc; }, []);
    guardarProductosPos(nuevos); setDragProductoIndex(null);
  };

  const confirmarNuevoCategoria = () => {
    if (!puedeAdministrarPanaderia) { notificarAccesoDenegado(); return; }
    setCategoriaEditando(null); setNuevaCat({ nombre: '', icono: 'pan', color: '#2563eb' }); setShowCategoriaForm(true);
  };
  const confirmarNuevoProducto = () => {
    if (!puedeAdministrarPanaderia) { notificarAccesoDenegado(); return; }
    setProductoEditando(null); setProductoForm({ categoriaId: '', nombre: '', precioVenta: '', precioCosto: '', stock: '0', codigo: '', icono: 'pan', color: '#2563eb', tipoInventario: 'directo' }); setProductoRecetaLineas([{ ingredientId: '', cantidad: '', unidad: 'g' }]); setShowProductoForm(true);
  };

  const agregarLineaReceta = () => setProductoRecetaLineas((prev) => [...prev, { ingredientId: '', cantidad: '', unidad: 'g' }]);
  const quitarLineaReceta = (index: number) => setProductoRecetaLineas((prev) => prev.filter((_, idx) => idx !== index));
  const actualizarLineaReceta = (index: number, field: keyof RecetaLinea, value: string) => setProductoRecetaLineas((prev) => prev.map((linea, idx) => idx === index ? { ...linea, [field]: value } : linea));

  const toqueRapidoProducto = (prod: ProductoPos) => {
    const productoNormalizado: ProductoMesa = { id: prod.id, codigo: `TAC-${prod.nombre.substring(0,3).toUpperCase()}`, nombre: prod.nombre, precio: prod.precio, stock: 999999, categoria: 'Alimentos y Bebidas', costo: prod.costo || 0, tipoInventario: prod.tipoInventario, recipeId: prod.recipeId };
    const cuentaSeleccionActual = mesaSeleccionada ? (Array.isArray(cuentasMesas[mesaSeleccionada.id]) ? cuentasMesas[mesaSeleccionada.id] : []) : cuentaLibre;
    const existente = cuentaSeleccionActual.find((it) => it.producto.id === productoNormalizado.id);
    const nuevos = existente ? cuentaSeleccionActual.map((it) => it.producto.id === productoNormalizado.id ? { ...it, cantidad: it.cantidad + 1 } : it) : [...cuentaSeleccionActual, { producto: productoNormalizado, cantidad: 1 }];
    if (mesaSeleccionada) { persistirCuentas({ ...cuentasMesas, [mesaSeleccionada.id]: nuevos }); } else { persistirCuentaLibre(nuevos); }
    toast.success(`+1 ${prod.nombre} ${mesaSeleccionada ? `en ${mesaSeleccionada.nombre}` : ''}`);
  };

  // ── Modo fácil: pantalla completa y botones grandes (se recuerda por equipo) ──
  const [modoFacil, setModoFacil] = useState<boolean>(() => {
    try { return localStorage.getItem('codecpos_alimentos_modo_facil') === '1'; } catch { return false; }
  });
  const cambiarModoFacil = (activo: boolean) => {
    setModoFacil(activo);
    try { localStorage.setItem('codecpos_alimentos_modo_facil', activo ? '1' : '0'); } catch { /* sin almacenamiento */ }
    if (!activo) setMesaSeleccionada(null);
  };
  // 🛒 Modo fácil con TODO el catálogo: además del menú de Alimentos y Bebidas, los productos
  // creados en Inventario o en el punto de venta (gaseosas, yogures, tortas, adicionales…).
  // Se agrupan por su categoría del inventario; los sueltos («Manuales», «General») van a
  // «Más productos». Al cobrar viajan con su ficha completa, así descuentan su propio stock.
  const inventarioFacil = useMemo(() => {
    const norm = (t: string) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
    const idsMenu = new Set(productosPos.map((x) => x.id));
    const nombresMenu = new Set(productosPos.map((x) => norm(x.nombre)));
    const catsMenu = new Map(categoriasPos.map((c) => [norm(c.nombre), c.id] as const));
    const sede = getTiendaActivaId();
    const universal = inventarioUniversalGuardado();
    const vistos = new Set<string>();
    const porId = new Map<string, any>();
    const categorias = new Map<string, { id: string; nombre: string; color: string; icono: string }>();
    const lista: ProductoFacil[] = [];
    for (const prod of (productos as any[]) || []) {
      if (!prod || prod.activo === false || prod.esComboOnces) continue;
      const id = String(prod.id || '');
      const nombre = String(prod.nombre || '').trim();
      const precio = Number(prod.precio) || 0;
      if (!id || !nombre || precio <= 0 || id.startsWith('pprod-') || id.startsWith('almuerzo-')) continue;
      if (idsMenu.has(id) || nombresMenu.has(norm(nombre)) || norm(nombre) === 'prueba') continue;
      if (!productoEnSede(prod.sedeDuena, sede, universal)) continue;
      const clave = `${norm(nombre)}|${precio}`;
      if (vistos.has(clave)) continue; // el mismo producto creado dos veces se muestra una
      vistos.add(clave);
      const cat = String(prod.categoria || '').trim();
      const suelto = !cat || /^(manuales?|general|sin categor[ií]a)$/i.test(cat);
      const nombreCat = suelto ? 'Más productos' : cat.charAt(0).toUpperCase() + cat.slice(1);
      const catMenu = catsMenu.get(norm(nombreCat));
      const idCat = catMenu ?? `inv-${norm(nombreCat).replace(/[^a-z0-9]+/g, '-')}`;
      if (!catMenu && !categorias.has(idCat)) categorias.set(idCat, { id: idCat, nombre: nombreCat, color: suelto ? '#475569' : '#0f766e', icono: iconoParaCategoria(nombreCat) });
      porId.set(id, prod);
      lista.push({ id, categoriaId: idCat, nombre, precio, color: '#0f766e', icono: '' });
    }
    const cats = [...categorias.values()].sort((a, b) => (a.nombre === 'Más productos' ? 1 : b.nombre === 'Más productos' ? -1 : a.nombre.localeCompare(b.nombre, 'es')));
    return { categorias: cats, productos: lista, porId };
  }, [productos, productosPos, categoriasPos]);

  const ajustarEnCuentaFacil = (productoId: string, delta: 1 | -1) => {
    const actual = mesaSeleccionada ? (Array.isArray(cuentasMesas[mesaSeleccionada.id]) ? cuentasMesas[mesaSeleccionada.id] : []) : cuentaLibre;
    let nuevos: ItemMesa[];
    if (delta > 0) {
      const deInventario = inventarioFacil.porId.get(productoId);
      if (deInventario) {
        // Producto del inventario: va con su ficha completa (código, stock, IVA) como en el POS.
        const existeInv = actual.some((it) => it.producto.id === productoId);
        nuevos = existeInv
          ? actual.map((it) => it.producto.id === productoId ? { ...it, cantidad: it.cantidad + 1 } : it)
          : [...actual, { producto: { ...deInventario, precio: Number(deInventario.precio) || 0 } as ProductoMesa, cantidad: 1 }];
        if (mesaSeleccionada) persistirCuentas({ ...cuentasMesas, [mesaSeleccionada.id]: nuevos }, mesaSeleccionada.id);
        else persistirCuentaLibre(nuevos);
        return;
      }
      const prod = productosPos.find((x) => x.id === productoId);
      if (!prod) return;
      const existe = actual.some((it) => it.producto.id === prod.id);
      const normalizado: ProductoMesa = { id: prod.id, codigo: `TAC-${prod.nombre.substring(0, 3).toUpperCase()}`, nombre: prod.nombre, precio: prod.precio, stock: 999999, categoria: 'Alimentos y Bebidas', costo: prod.costo || 0, tipoInventario: prod.tipoInventario, recipeId: prod.recipeId };
      nuevos = existe ? actual.map((it) => it.producto.id === prod.id ? { ...it, cantidad: it.cantidad + 1 } : it) : [...actual, { producto: normalizado, cantidad: 1 }];
    } else {
      nuevos = actual
        .map((it) => it.producto.id === productoId ? { ...it, cantidad: it.cantidad - 1 } : it)
        .filter((it) => it.cantidad > 0);
    }
    if (mesaSeleccionada) persistirCuentas({ ...cuentasMesas, [mesaSeleccionada.id]: nuevos }, mesaSeleccionada.id);
    else persistirCuentaLibre(nuevos);
  };
  const mesaPorId = (m: MesaFacil | null) => (m ? mesas.find((x) => x.id === m.id) ?? null : null);

  const handleRemoveFromQuickCart = (productId: string) => {
    if (mesaSeleccionada) { const actuales = Array.isArray(cuentasMesas[mesaSeleccionada.id]) ? cuentasMesas[mesaSeleccionada.id] : []; persistirCuentas({ ...cuentasMesas, [mesaSeleccionada.id]: actuales.filter((it) => it.producto.id !== productId) }); }
    else { persistirCuentaLibre(cuentaLibre.filter((it) => it.producto.id !== productId)); }
  };

  // ── Handlers ingredientes / mermas / recetas / combos ────────────────────────
  const descargarPlantillaIngredientesExcel = async () => {
    try {
      const XLSX = await import('xlsx');
      const plantilla = [{ nombre: 'Harina de trigo', unidad: 'g', stockActual: 5000, stockMinimo: 1000, costoUnitario: 0.004 }, { nombre: 'Azúcar', unidad: 'g', stockActual: 3000, stockMinimo: 800, costoUnitario: 0.005 }, { nombre: 'Leche', unidad: 'ml', stockActual: 2000, stockMinimo: 500, costoUnitario: 0.0035 }];
      const ws = XLSX.utils.json_to_sheet(plantilla); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Ingredientes'); XLSX.writeFile(wb, 'plantilla_panaderia_ingredientes.xlsx'); toast.success('Plantilla descargada');
    } catch { toast.error('No se pudo generar la plantilla Excel'); }
  };

  const cargarIngredientesDesdeExcel = async (file: File) => {
    try {
      const XLSX = await import('xlsx'); const data = await file.arrayBuffer(); const wb = XLSX.read(data); const ws = wb.Sheets[wb.SheetNames[0]]; const rows = XLSX.utils.sheet_to_json(ws) as Array<any>;
      if (!Array.isArray(rows) || rows.length === 0) { toast.error('El archivo Excel está vacío'); return; }
      let cargados = 0;
      for (const row of rows) { const nombre = String(row.nombre || '').trim(); if (!nombre) continue; await electronStore.upsertIngrediente({ id: `ING-${Date.now()}-${Math.floor(Math.random() * 10000)}`, nombre, unidad: String(row.unidad || 'g'), stockActual: Number(row.stockActual || 0), stockMinimo: Number(row.stockMinimo || 0), costoUnitario: Number(row.costoUnitario || 0), activo: true } as any); cargados++; }
      await cargar(); toast.success(`Ingredientes importados: ${cargados}`);
    } catch { toast.error('Error importando Excel. Verifica columnas: nombre, unidad, stockActual, stockMinimo, costoUnitario'); }
  };

  const descargarPlantillaProductosExcel = async () => {
    if (!puedeAdministrarPanaderia) { notificarAccesoDenegado(); return; }
    try {
      // La misma plantilla de Inventario › Importar: un solo formato para todo el sistema.
      const { descargarPlantillaMenu } = await import('../../lib/importarMenuAlimentos');
      descargarPlantillaMenu();
      toast.success('Plantilla descargada', { description: 'Llénala y súbela con «Cargar productos».' });
    } catch {
      toast.error('No se pudo generar la plantilla Excel de productos');
    }
  };

  // 📥 Importación inteligente desde Excel: primero se revisa y se muestra el resumen.
  const [planImportacion, setPlanImportacion] = useState<PlanImportacionMenu | null>(null);
  const [aplicandoImportacion, setAplicandoImportacion] = useState(false);
  const cargarMenuDesdeExcel = async (file: File) => {
    try {
      // Archivos viejos exportados desde esta pantalla (columna tipoRegistro): método anterior.
      const XLSX = await import('xlsx');
      const libro = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const primera = libro.Sheets[libro.SheetNames[0]];
      const encabezados = (XLSX.utils.sheet_to_json(primera, { header: 1 })[0] as unknown[] || []).map((h) => String(h || '').toLowerCase());
      if (encabezados.includes('tiporegistro')) { await cargarProductosDesdeArchivo(file); return; }
      const { planearImportacionMenu } = await import('../../lib/importarMenuAlimentos');
      const plan = await planearImportacionMenu(file, categoriasPos as any, productosPos as any);
      if (plan.nuevos + plan.actualizados === 0) {
        toast.info('No hay productos nuevos ni cambios en el archivo', { description: plan.omitidas.length ? `${plan.omitidas.length} fila(s) con errores` : undefined });
        return;
      }
      setPlanImportacion(plan);
    } catch (e) {
      console.error('Importar menú:', e);
      toast.error('No se pudo leer el archivo', { description: 'Usa la plantilla de productos (Excel o CSV).' });
    }
  };
  const aplicarImportacion = async () => {
    const plan = planImportacion;
    if (!plan) return;
    setAplicandoImportacion(true);
    try {
      guardarCategorias(plan.categorias as CategoriaPos[]);
      guardarProductosPos(plan.productos as ProductoPos[]);
      // También quedan en Inventario (mismo id), como los productos creados a mano.
      const nombreCat = new Map(plan.categorias.map((c) => [c.id, c.nombre]));
      for (const p of plan.productos) {
        await electronStore.upsertProducto({
          id: p.id, codigo: p.codigo, nombre: p.nombre, precio: p.precio, costo: p.costo, stock: p.stock,
          categoria: nombreCat.get(p.categoriaId) || 'Alimentos y Bebidas', categoriaId: p.categoriaId,
          tipoInventario: p.tipoInventario || 'directo', recipeId: p.recipeId,
        } as any).catch(() => {});
      }
      if (!catSeleccionada && plan.categorias[0]) setCatSeleccionada(plan.categorias[0].id);
      toast.success('Menú actualizado', {
        description: `${plan.nuevos} nuevo(s), ${plan.actualizados} actualizado(s)${plan.categoriasNuevas.length ? `, ${plan.categoriasNuevas.length} categoría(s) nueva(s)` : ''}`,
      });
      setPlanImportacion(null);
    } finally {
      setAplicandoImportacion(false);
    }
  };

  const COLUMNAS_EXPORTACION_PRODUCTOS = ['tipoRegistro', 'id', 'categoriaId', 'categoria', 'categoriaIcono', 'categoriaColor', 'ordenCategoria', 'nombre', 'precioVenta', 'precioCosto', 'stock', 'codigo', 'icono', 'color', 'tipoInventario', 'recipeId'];

  const obtenerFilasExportacionProductos = () => {
    const categorias = categoriasPos.map((categoria, ordenCategoria) => ({
      tipoRegistro: 'categoria', id: categoria.id, categoriaId: categoria.id, categoria: categoria.nombre,
      categoriaIcono: categoria.icono, categoriaColor: categoria.color, ordenCategoria,
      nombre: '', precioVenta: '', precioCosto: '', stock: '', codigo: '', icono: '', color: '', tipoInventario: '', recipeId: '',
    }));
    const productos = productosPos.map((producto) => {
      const categoria = categoriasPos.find((item) => item.id === producto.categoriaId);
      return {
        tipoRegistro: 'producto', id: producto.id, categoriaId: producto.categoriaId, categoria: categoria?.nombre || '',
        categoriaIcono: categoria?.icono || '', categoriaColor: categoria?.color || '', ordenCategoria: categoria ? categoriasPos.indexOf(categoria) : '',
        nombre: producto.nombre, precioVenta: producto.precio, precioCosto: producto.costo, stock: producto.stock, codigo: producto.codigo,
        icono: producto.icono, color: producto.color, tipoInventario: producto.tipoInventario || 'directo', recipeId: producto.recipeId || '',
      };
    });
    return { categorias, productos, combinadas: [...categorias, ...productos] };
  };

  const descargarProductosCSV = () => {
    if (!puedeAdministrarPanaderia) { notificarAccesoDenegado(); return; }
    const { combinadas } = obtenerFilasExportacionProductos();
    const escaparCSV = (valor: unknown) => `"${String(valor ?? '').replace(/"/g, '""')}"`;
    const contenido = [COLUMNAS_EXPORTACION_PRODUCTOS.join(','), ...combinadas.map((fila) => COLUMNAS_EXPORTACION_PRODUCTOS.map((columna) => escaparCSV(fila[columna as keyof typeof fila])).join(','))].join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF', contenido], { type: 'text/csv;charset=utf-8' }));
    const enlace = document.createElement('a');
    enlace.href = url; enlace.download = 'productos_y_categorias_alimentos_bebidas.csv'; enlace.click();
    URL.revokeObjectURL(url);
    setShowExportMenu(false);
    toast.success('Productos y categorías exportados en CSV');
  };

  const descargarProductosExcel = async () => {
    if (!puedeAdministrarPanaderia) { notificarAccesoDenegado(); return; }
    try {
      const XLSX = await import('xlsx');
      const { categorias, productos } = obtenerFilasExportacionProductos();
      const libro = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(categorias, { header: COLUMNAS_EXPORTACION_PRODUCTOS }), 'Categorias');
      XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(productos, { header: COLUMNAS_EXPORTACION_PRODUCTOS }), 'Productos');
      XLSX.writeFile(libro, 'productos_y_categorias_alimentos_bebidas.xlsx');
      setShowExportMenu(false);
      toast.success('Productos y categorías exportados en Excel');
    } catch {
      toast.error('No se pudo generar el archivo Excel de productos');
    }
  };

  const cargarProductosDesdeArchivo = async (file: File) => {
    if (!puedeAdministrarPanaderia) { notificarAccesoDenegado(); return; }
    try {
      const XLSX = await import('xlsx'); const data = await file.arrayBuffer(); const wb = XLSX.read(data); const filasDeHoja = (nombre: string) => nombre ? XLSX.utils.sheet_to_json(wb.Sheets[nombre]) as Array<any> : [];
      const hojaCategorias = wb.SheetNames.find((nombre) => nombre.toLowerCase() === 'categorias');
      const hojaProductos = wb.SheetNames.find((nombre) => nombre.toLowerCase() === 'productos');
      const filasCombinadas = !hojaCategorias && !hojaProductos ? filasDeHoja(wb.SheetNames[0]) : [];
      const filasCategorias = hojaCategorias ? filasDeHoja(hojaCategorias) : filasCombinadas.filter((fila) => String(fila.tipoRegistro || '').toLowerCase() === 'categoria');
      const rows = hojaProductos ? filasDeHoja(hojaProductos) : filasCombinadas.filter((fila) => String(fila.tipoRegistro || '').toLowerCase() !== 'categoria');
      if (filasCategorias.length === 0 && rows.length === 0) { toast.error('El archivo está vacío'); return; }
      let cargados = 0;
      const categoriasMap = new Map(categoriasPos.map((cat) => [cat.nombre.toLowerCase(), cat]));
      const categoriasPorId = new Map(categoriasPos.map((cat) => [cat.id, cat]));
      const nuevasCategorias = [...categoriasPos];
      const productosActualizados = [...productosPos];
      const ordenCategoriasImportadas = new Map<string, number>();
      const resolverCategoria = (fila: any, index: number) => {
        const categoriaNombre = String(fila.categoria || fila.nombreCategoria || fila.categoriaId || 'Panadería').trim();
        const categoriaId = String(fila.categoriaId || '').trim();
        const categoriaClave = categoriaNombre.toLowerCase();
        let categoria = (categoriaId && categoriasPorId.get(categoriaId)) || categoriasMap.get(categoriaClave);
        const iconoCategoria = String(fila.categoriaIcono || fila.iconoCategoria || '').trim() as IconKey;
        const colorCategoria = String(fila.categoriaColor || fila.colorCategoria || '').trim();
        if (categoria) {
          const actualizada = { ...categoria, nombre: categoriaNombre || categoria.nombre, icono: iconoCategoria || categoria.icono, color: colorCategoria || categoria.color };
          const posicion = nuevasCategorias.findIndex((item) => item.id === categoria!.id);
          nuevasCategorias[posicion] = actualizada;
          categoria = actualizada;
        } else {
          categoria = { id: categoriaId || `cat-${Date.now()}-${index}`, nombre: categoriaNombre, icono: iconoCategoria || 'pan', color: colorCategoria || '#2563eb' };
          nuevasCategorias.push(categoria);
        }
        categoriasMap.set(categoria.nombre.toLowerCase(), categoria);
        categoriasPorId.set(categoria.id, categoria);
        if (String(fila.ordenCategoria ?? '').trim() !== '' && Number.isFinite(Number(fila.ordenCategoria))) {
          ordenCategoriasImportadas.set(categoria.id, Number(fila.ordenCategoria));
        }
        return categoria;
      };

      filasCategorias.forEach((fila, index) => resolverCategoria(fila, index));
      for (let index = 0; index < rows.length; index++) {
        const row = rows[index];
        const nombre = String(row.nombre || '').trim();
        if (!nombre) continue;
        const categoria = resolverCategoria(row, index + filasCategorias.length);
        const precioVenta = Number(row.precioVenta || row.precio || 0) || 0;
        const precioCosto = Number(row.precioCosto || row.costo || 0) || 0;
        const stock = Math.max(0, Number(row.stock || 0) || 0);
        const codigo = String(row.codigo || row.nombre || `PAN-${Date.now()}-${index}`).trim();
        const icono = String(row.icono || 'pan') as IconKey;
        const color = String(row.color || '#2563eb');
        const tipoInventario = row.tipoInventario === 'receta' ? 'receta' : 'directo';
        const productoId = String(row.id || `pprod-${Date.now()}-${index}`);
        const productoPayload: Partial<InventarioProductoItem> = {
          id: productoId,
          codigo,
          nombre,
          precio: precioVenta,
          costo: precioCosto,
          stock,
          categoria: categoria.nombre,
          categoriaId: categoria.id,
          icono,
          color,
          pesable: false,
          aplicaIVA: false,
          tipoInventario,
          recipeId: tipoInventario === 'receta' ? String(row.recipeId || `REC-${Date.now()}-${index}`) : undefined,
        };
        const productoGuardado = await electronStore.upsertProducto(productoPayload);
        const productoPos: ProductoPos = {
          id: productoGuardado.id,
          categoriaId: categoria.id,
          nombre: productoGuardado.nombre,
          precio: productoGuardado.precio,
          costo: productoGuardado.costo,
          stock: productoGuardado.stock,
          codigo: productoGuardado.codigo,
          icono: icono || 'pan',
          color: color || '#2563eb',
          tipoInventario: productoGuardado.tipoInventario,
          recipeId: productoGuardado.recipeId,
        };
        const existenteIndex = productosActualizados.findIndex((p) => p.id === productoPos.id || p.codigo === productoPos.codigo);
        if (existenteIndex >= 0) {
          productosActualizados[existenteIndex] = productoPos;
        } else {
          productosActualizados.push(productoPos);
        }
        cargados++;
      }
      const categoriasOrdenadas = ordenCategoriasImportadas.size > 0
        ? [...nuevasCategorias].sort((a, b) => (ordenCategoriasImportadas.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (ordenCategoriasImportadas.get(b.id) ?? Number.MAX_SAFE_INTEGER))
        : nuevasCategorias;
      guardarCategorias(categoriasOrdenadas);
      guardarProductosPos(productosActualizados);
      await cargar();
      toast.success(`Productos importados: ${cargados}`);
    } catch (error) {
      console.error('Error importando productos:', error);
      toast.error('Error importando archivo. Verifica las columnas de productos y categorías');
    }
  };

  const recetaResumen = useMemo(() => {
    const mapIng = new Map(ingredientes.map(i => [i.id, i]));
    return recetas.map(r => ({ ...r, insumos: recetaIngredientes.filter(ri => ri.recipeId === r.id).map(ri => ({ ...ri, nombreIngrediente: mapIng.get(ri.ingredientId)?.nombre || ri.ingredientId })) }));
  }, [recetas, recetaIngredientes, ingredientes]);

  const guardarIngrediente = async () => {
    if (!nuevoIngrediente.nombre.trim()) return toast.error('Nombre obligatorio');
    await electronStore.upsertIngrediente({ id: `ING-${Date.now()}`, nombre: nuevoIngrediente.nombre.trim(), unidad: nuevoIngrediente.unidad, stockActual: Number(nuevoIngrediente.stockActual) || 0, stockMinimo: Number(nuevoIngrediente.stockMinimo) || 0, costoUnitario: Number(nuevoIngrediente.costoUnitario) || 0, activo: true } as any);
    toast.success('Ingrediente guardado'); setNuevoIngrediente({ nombre: '', unidad: 'g', stockActual: '0', stockMinimo: '0', costoUnitario: '0' }); await cargar();
  };

  const registrarMerma = async () => {
    if (!nuevaMerma.ingredientId || !(Number(nuevaMerma.cantidad) > 0)) return toast.error('Completa ingrediente y cantidad');
    await electronStore.registrarMerma({ ingredientId: nuevaMerma.ingredientId, cantidad: Number(nuevaMerma.cantidad), unidad: nuevaMerma.unidad, motivo: nuevaMerma.motivo } as any);
    toast.success('Merma registrada'); setNuevaMerma({ ingredientId: '', cantidad: '', unidad: 'g', motivo: '' }); await cargar();
  };

  // 📥 Recetario en Excel (importarRecetario.ts): ingredientes y recetas de todo el menú.
  const [importandoRecetario, setImportandoRecetario] = useState(false);
  const importarRecetario = async (archivo: File) => {
    setImportandoRecetario(true);
    try {
      const { planearRecetario } = await import('../../lib/importarRecetario');
      const r = await planearRecetario(
        archivo,
        productosPos.map((p) => ({ id: p.id, nombre: p.nombre, codigo: p.codigo })),
        ingredientes, recetas, recetaIngredientes,
      );
      if (r.recetasNuevas === 0 && r.ingredientesNuevos === 0) {
        toast.info('El archivo no trae ingredientes ni recetas nuevas'); return;
      }
      const texto = `Se crearán ${r.ingredientesNuevos} ingrediente(s) y ${r.recetasNuevas} receta(s).`
        + (r.productosNoEncontrados.length ? ` ${r.productosNoEncontrados.length} producto(s) del archivo no están en el menú y se omiten.` : '')
        + ' Los productos con receta descontarán sus ingredientes al venderse. ¿Continuar?';
      if (!window.confirm(texto)) return;
      await electronStore.guardarIngredientesInventario(r.ingredientes);
      await electronStore.guardarRecetas(r.recetas as any, r.lineas as any);
      setIngredientes(r.ingredientes);
      setRecetas(r.recetas as any);
      setRecetaIngredientes(r.lineas as any);
      // Los productos con receta pasan a descontar ingredientes.
      const actualizados = productosPos.map((p) => r.productosConReceta.has(p.id)
        ? { ...p, tipoInventario: 'receta' as const, recipeId: r.productosConReceta.get(p.id) } : p);
      guardarProductosPos(actualizados);
      for (const p of actualizados.filter((x) => r.productosConReceta.has(x.id))) {
        const categoria = categoriasPos.find((c) => c.id === p.categoriaId)?.nombre || 'Alimentos y Bebidas';
        await electronStore.upsertProducto({
          id: p.id, codigo: p.codigo, nombre: p.nombre, precio: p.precio, costo: p.costo, stock: p.stock,
          categoria, categoriaId: p.categoriaId, tipoInventario: 'receta', recipeId: p.recipeId,
        } as any).catch(() => {});
      }
      toast.success('Recetario importado', { description: `${r.ingredientesNuevos} ingredientes nuevos · ${r.recetasNuevas} recetas` });
    } catch (e) {
      console.error('Recetario:', e);
      toast.error('No se pudo leer el recetario', { description: 'Usa la plantilla (hojas Ingredientes y Recetas).' });
    } finally {
      setImportandoRecetario(false);
    }
  };

  const guardarReceta = async () => {
    if (!productoRecetaId) return toast.error('Selecciona producto');
    const lineasValidas = lineasReceta.filter(l => l.ingredientId && Number(l.cantidad) > 0);
    if (lineasValidas.length === 0) return toast.error('Agrega ingredientes válidos');
    const recipeId = `REC-${Date.now()}`;
    const nuevasRecetas = [...recetas.filter(r => r.productoId !== productoRecetaId), { id: recipeId, nombre: nombreReceta || `Receta ${productoRecetaId}`, productoId: productoRecetaId, activa: true, rendimiento: 1 }];
    const nuevasLineas = [...recetaIngredientes.filter((ri: any) => !recetas.some((r: any) => r.productoId === productoRecetaId && r.id === ri.recipeId)), ...lineasValidas.map((l, idx) => ({ id: `RI-${Date.now()}-${idx}`, recipeId, ingredientId: l.ingredientId, cantidad: Number(l.cantidad), unidad: l.unidad }))];
    await electronStore.guardarRecetas(nuevasRecetas as any, nuevasLineas as any);
    const prods = [...productos]; const pIdx = prods.findIndex(p => p.id === productoRecetaId);
    if (pIdx >= 0) { prods[pIdx] = { ...prods[pIdx], tipoInventario: 'receta', recipeId }; localStorage.setItem('pos-productos', JSON.stringify(prods)); }
    toast.success('Receta guardada'); setProductoRecetaId(''); setNombreReceta(''); setLineasReceta([{ ingredientId: '', cantidad: '', unidad: 'g' }]); await cargar();
  };

  const guardarCombo = async () => {
    if (!comboForm.nombre.trim()) return toast.error('Nombre del combo obligatorio');
    if (!(Number(comboForm.precio) > 0)) return toast.error('Precio del combo inválido');
    if (!comboForm.codigo.trim() && !comboForm.keyword.trim()) return toast.error('Ingresa código o palabra clave');
    const componentes = lineasCombo.filter(l => l.refId && Number(l.cantidad) > 0).map((l) => { const source = l.tipo === 'producto' ? productos.find(p => String(p.id) === String(l.refId)) : ingredientes.find(i => String(i.id) === String(l.refId)); return { tipo: l.tipo, refId: l.refId, nombre: source?.nombre || l.refId, cantidad: Number(l.cantidad), unidad: l.unidad || (l.tipo === 'producto' ? 'und' : 'g') }; });
    if (componentes.length === 0) return toast.error('Agrega componentes al combo');
    await electronStore.upsertComboOnces({ id: comboEditando?.id || `COM-${Date.now()}`, nombre: comboForm.nombre.trim(), codigo: comboForm.codigo.trim().toUpperCase(), keyword: comboForm.keyword.trim().toLowerCase(), precio: Number(comboForm.precio), activo: true, componentes } as any);
    toast.success(comboEditando ? 'Combo actualizado' : 'Combo guardado');
    setComboEditando(null); setComboForm({ nombre: '', codigo: '', keyword: '', precio: '' }); setLineasCombo([{ tipo: 'producto', refId: '', cantidad: '1', unidad: 'und' }]); await cargar();
  };

  const abrirEdicionCombo = (combo: ComboOncesItem) => {
    setComboEditando(combo);
    setComboForm({ nombre: combo.nombre, codigo: combo.codigo, keyword: combo.keyword, precio: String(combo.precio) });
    setLineasCombo(combo.componentes.map(cp => ({ tipo: cp.tipo, refId: cp.refId, cantidad: String(cp.cantidad), unidad: cp.unidad || (cp.tipo === 'producto' ? 'und' : 'g') })));
  };

  const eliminarCombo = async (id: string) => {
    const combo = combos.find(c => c.id === id);
    if (!combo) return;
    if (!window.confirm(`¿Eliminar combo "${combo.nombre}"?`)) return;
    await electronStore.guardarCombosOnces(combos.filter(c => c.id !== id));
    toast.success('Combo eliminado'); await cargar();
  };

  const toqueRapidoCombo = (combo: ComboOncesItem) => {
    const productoNorm: ProductoMesa = { id: combo.id, codigo: combo.codigo || combo.id, nombre: combo.nombre, precio: combo.precio, stock: 999999, categoria: 'Combo', costo: 0 };
    const cuentaActual = mesaSeleccionada ? (Array.isArray(cuentasMesas[mesaSeleccionada.id]) ? cuentasMesas[mesaSeleccionada.id] : []) : cuentaLibre;
    const existente = cuentaActual.find(it => it.producto.id === productoNorm.id);
    const nuevos = existente ? cuentaActual.map(it => it.producto.id === productoNorm.id ? { ...it, cantidad: it.cantidad + 1 } : it) : [...cuentaActual, { producto: productoNorm, cantidad: 1 }];
    if (mesaSeleccionada) { persistirCuentas({ ...cuentasMesas, [mesaSeleccionada.id]: nuevos }); } else { persistirCuentaLibre(nuevos); }
    toast.success(`+1 ${combo.nombre}${mesaSeleccionada ? ` en ${mesaSeleccionada.nombre}` : ''}`);
  };

  const toggleModuloPanaderiaOnces = () => {
    const nuevoEstado = !moduloPanaderiaOncesActivo;
    setModuloPanaderiaOncesActivo(nuevoEstado);
    localStorage.setItem(STORAGE_MODULO_PANADERIA_ONCES, String(nuevoEstado));
    window.dispatchEvent(new Event('codecpos-panaderia-onces-toggle'));
    toast.success(nuevoEstado ? 'Módulo ENCENDIDO' : 'Módulo APAGADO');
  };

  // ── Handlers de secciones draggables ─────────────────────────────────────────
  const toggleCollapse = useCallback((id: SectionId) => {
    setCollapsed(prev => {
      const next = { ...prev, [id]: !prev[id] };
      localStorage.setItem('codecpos_panaderia_collapsed', JSON.stringify(next));
      return next;
    });
  }, []);

  const handleSectionDragStart = useCallback((e: React.DragEvent, id: SectionId) => {
    setDragSectionId(id);
    e.dataTransfer.effectAllowed = 'move';
  }, []);

  const handleSectionDragOver = useCallback((e: React.DragEvent, id: SectionId) => {
    e.preventDefault();
    setDragOverSectionId(id);
  }, []);

  const handleSectionDrop = useCallback((id: SectionId) => {
    if (!dragSectionId || dragSectionId === id) { setDragSectionId(null); setDragOverSectionId(null); return; }
    const order = [...sectionOrder];
    const fromIdx = order.indexOf(dragSectionId);
    const toIdx = order.indexOf(id);
    order.splice(fromIdx, 1);
    order.splice(toIdx, 0, dragSectionId);
    setSectionOrder(order);
    localStorage.setItem('codecpos_panaderia_section_order', JSON.stringify(order));
    setDragSectionId(null); setDragOverSectionId(null);
  }, [dragSectionId, sectionOrder]);

  const handleSectionDragEnd = useCallback(() => { setDragSectionId(null); setDragOverSectionId(null); }, []);

  // Arrastre con el dedo (terminal Android) o el mouse desde la manija: la sección se mueve en vivo.
  const arrastrarSeccion = (e: React.PointerEvent, id: SectionId) => {
    setDragSectionId(id);
    iniciarArrastreTactil(e, {
      atributo: 'data-orden-seccion',
      idArrastrado: id,
      onMover: (arrastrado, destino) => {
        setSectionOrder((prev) => {
          const order = [...prev];
          const desde = order.indexOf(arrastrado as SectionId);
          const hasta = order.indexOf(destino as SectionId);
          if (desde < 0 || hasta < 0) return prev;
          order.splice(desde, 1);
          order.splice(hasta, 0, arrastrado as SectionId);
          try { localStorage.setItem('codecpos_panaderia_section_order', JSON.stringify(order)); } catch { /* ignorar */ }
          return order;
        });
      },
      onFin: () => { setDragSectionId(null); setDragOverSectionId(null); },
    });
    // Si solo fue un toque (sin moverse), se suelta al levantar el dedo.
    const soltar = () => { setDragSectionId(null); window.removeEventListener('pointerup', soltar); };
    window.addEventListener('pointerup', soltar);
  };

  // ── Métricas para Dashboard ───────────────────────────────────────────────────
  const ingredientesBajoStock = ingredientes.filter(i => Number(i.stockActual) <= Number(i.stockMinimo));
  const mesasConCuenta = mesasVisibles.filter(m => totalMesa(m.id) > 0);
  const totalVentasMesas = mesasVisibles.reduce((sum, m) => sum + totalMesa(m.id), 0);
  const margenPromedioPos = productosPos.length > 0 ? productosPos.reduce((sum, p) => sum + (p.precio > 0 ? ((p.precio - (p.costo || 0)) / p.precio) * 100 : 0), 0) / productosPos.length : 0;

  // ── Configuración visual de secciones ────────────────────────────────────────
  const SECTION_CONFIG: Record<SectionId, { label: string; icon: React.ReactNode; gradient: string }> = {
    dashboard:     { label: 'Panel de Control',     icon: <BarChart3 className="w-5 h-5" />,    gradient: 'from-violet-600 to-purple-700'   },
    pos_tactil:    { label: 'Alimentos y Bebidas',     icon: <Croissant className="w-5 h-5" />,    gradient: 'from-amber-500 to-orange-600'    },
    mesas:         { label: 'Cuentas por Mesa',     icon: <Armchair className="w-5 h-5" />,     gradient: 'from-emerald-500 to-teal-600'    },
    encargos:      { label: 'Encargos de tortas',   icon: <CakeSlice className="w-5 h-5" />,    gradient: 'from-pink-500 to-rose-600'       },
    cocina:        { label: 'Cocina / Bar',         icon: <Flame className="w-5 h-5" />,        gradient: 'from-orange-500 to-red-600'      },
    ingredientes:  { label: 'Ingredientes',         icon: <Package2 className="w-5 h-5" />,     gradient: 'from-green-600 to-emerald-700'   },
    recetas:       { label: 'Recetas',              icon: <BookOpen className="w-5 h-5" />,     gradient: 'from-sky-500 to-cyan-600'        },
    mermas:        { label: 'Historial de Mermas',  icon: <Trash2 className="w-5 h-5" />,       gradient: 'from-rose-500 to-red-600'        },
    combos:        { label: 'Combos y Desayunos',   icon: <TrendingUp className="w-5 h-5" />,   gradient: 'from-yellow-500 to-amber-600'    },
  };

  // ── Render de contenido por sección ──────────────────────────────────────────
  const renderSectionContent = (id: SectionId) => {
    switch (id) {

      // ── Dashboard ────────────────────────────────────────────────────────────
      case 'dashboard':
        return (
          <div className="space-y-4">
            {/* Módulo toggle */}
            <div className={`flex items-center justify-between rounded-2xl p-4 ${darkMode ? 'bg-slate-800/60' : 'bg-slate-50'}`}>
              <div>
                <p className="font-black text-base">Módulo Alimentos y Bebidas</p>
                <p className={`text-sm ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>Activa o desactiva la visibilidad en el POS principal</p>
              </div>
              <div className="flex items-center gap-3">
                <span className={`text-sm font-bold ${moduloPanaderiaOncesActivo ? 'text-emerald-600' : 'text-rose-500'}`}>{moduloPanaderiaOncesActivo ? 'ACTIVO' : 'INACTIVO'}</span>
                <Button onClick={toggleModuloPanaderiaOnces} className={`h-10 px-5 font-bold ${moduloPanaderiaOncesActivo ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'}`}>
                  {moduloPanaderiaOncesActivo ? 'Apagar' : 'Encender'}
                </Button>
              </div>
            </div>

            {/* KPIs */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                { label: 'Productos', value: productosPos.length, sub: `${categoriasPos.length} categorías`, icon: <ShoppingCart className="w-5 h-5" />, color: 'from-blue-500 to-indigo-600' },
                { label: 'Mesas activas', value: mesasConCuenta.length, sub: `Total: $${totalVentasMesas.toLocaleString('es-CO')}`, icon: <Armchair className="w-5 h-5" />, color: 'from-emerald-500 to-teal-600' },
                { label: 'Combos', value: combos.length, sub: 'disponibles', icon: <TrendingUp className="w-5 h-5" />, color: 'from-amber-500 to-orange-600' },
                { label: 'Margen promedio', value: `${margenPromedioPos.toFixed(0)}%`, sub: 'en productos POS', icon: <BarChart3 className="w-5 h-5" />, color: 'from-violet-500 to-purple-600' },
              ].map((kpi, i) => (
                <div key={i} className={`rounded-2xl bg-gradient-to-br ${kpi.color} p-4 text-white shadow-lg`}>
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-xs font-bold uppercase tracking-widest text-white/70">{kpi.label}</p>
                    <div className="text-white/80">{kpi.icon}</div>
                  </div>
                  <p className="text-3xl font-black">{kpi.value}</p>
                  <p className="text-xs text-white/70 mt-1">{kpi.sub}</p>
                </div>
              ))}
            </div>

            {/* Alertas de stock bajo */}
            {ingredientesBajoStock.length > 0 && (
              <div className={`rounded-2xl border p-4 ${darkMode ? 'border-rose-900/40 bg-rose-950/20' : 'border-rose-200 bg-rose-50'}`}>
                <div className="flex items-center gap-2 mb-3">
                  <AlertTriangle className="w-5 h-5 text-rose-500" />
                  <p className="font-black text-rose-600">{ingredientesBajoStock.length} ingrediente{ingredientesBajoStock.length > 1 ? 's' : ''} con stock bajo</p>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                  {ingredientesBajoStock.map(ing => (
                    <div key={ing.id} className={`rounded-xl p-2.5 text-xs ${darkMode ? 'bg-rose-900/30' : 'bg-white'} border border-rose-200`}>
                      <p className="font-bold truncate">{ing.nombre}</p>
                      <p className="text-rose-500 font-semibold">{ing.stockActual} {ing.unidad} / mín {ing.stockMinimo}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {ingredientesBajoStock.length === 0 && ingredientes.length > 0 && (
              <div className={`rounded-2xl border p-4 flex items-center gap-3 ${darkMode ? 'border-emerald-900/40 bg-emerald-950/20' : 'border-emerald-200 bg-emerald-50'}`}>
                <Check className="w-5 h-5 text-emerald-500" />
                <p className="font-semibold text-emerald-600">Todos los ingredientes tienen stock suficiente</p>
              </div>
            )}

            {/* Resumen de cuentas abiertas */}
            {mesasConCuenta.length > 0 && (
              <div className={`rounded-2xl border p-4 ${darkMode ? 'border-slate-700 bg-slate-800/40' : 'border-slate-200 bg-white'}`}>
                <p className="font-black mb-3 text-base">Cuentas abiertas</p>
                <div className="flex flex-wrap gap-2">
                  {mesasConCuenta.map(m => (
                    <div key={m.id} className={`rounded-xl px-3 py-2 text-sm font-bold ${darkMode ? 'bg-slate-700' : 'bg-slate-100'}`}>
                      {m.nombre} <span className="text-emerald-600">${totalMesa(m.id).toLocaleString('es-CO')}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        );

      // ── Alimentos y Bebidas (POS Táctil + Cuenta Rápida integrados) ─────────────
      case 'pos_tactil':
        return (
          <div className="space-y-4">
            {/* Subtítulo */}
            <p className={`text-sm font-medium ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
              Gestiona aquí tus categorías y productos
            </p>

                <div className="flex flex-wrap items-center justify-end gap-3">
                  {categoriasPos.length > 1 && (
                    <Button variant="outline" className="h-10 px-4 font-semibold" onClick={() => setOrdenandoCategorias(true)}>
                      <Pencil className="w-4 h-4 mr-2" />Ordenar categorías
                    </Button>
                  )}
                  <Button variant="outline" className={`h-10 px-4 font-semibold ${!puedeAdministrarPanaderia ? 'opacity-50 cursor-not-allowed' : ''}`} disabled={!puedeAdministrarPanaderia} onClick={() => { if (!puedeAdministrarPanaderia) { notificarAccesoDenegado(); return; } if (showCategoriaForm) { setShowCategoriaForm(false); setCategoriaEditando(null); } else { confirmarNuevoCategoria(); } }}>
                    {showCategoriaForm ? 'Cerrar' : 'Nueva categoría'}
                  </Button>
                  <Button variant="outline" className={`h-10 px-4 font-semibold ${!puedeAdministrarPanaderia ? 'opacity-50 cursor-not-allowed' : ''}`} disabled={!puedeAdministrarPanaderia} onClick={descargarPlantillaProductosExcel}>
                    <Download className="w-4 h-4 mr-2" />Plantilla productos
                  </Button>
                  <label className={`inline-flex items-center gap-2 h-10 px-4 rounded-xl border text-sm font-semibold transition ${!puedeAdministrarPanaderia ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:bg-slate-50'}`}>
                    <Upload className="w-4 h-4" />Cargar productos
                    <input type="file" accept=".csv,.xlsx,.xls" className="hidden" disabled={!puedeAdministrarPanaderia} onChange={async (e) => { if (!puedeAdministrarPanaderia) { notificarAccesoDenegado(); e.currentTarget.value = ''; return; } const file = e.target.files?.[0]; e.currentTarget.value = ''; if (file) await cargarMenuDesdeExcel(file); }} />
                  </label>
                  <div className="relative">
                    <Button variant="outline" className={`h-10 px-4 font-semibold ${!puedeAdministrarPanaderia ? 'opacity-50 cursor-not-allowed' : ''}`} disabled={!puedeAdministrarPanaderia} onClick={() => setShowExportMenu((visible) => !visible)}>
                      <Download className="w-4 h-4 mr-2" />Exportar productos
                    </Button>
                    {showExportMenu && (
                      <div className={`absolute right-0 top-11 z-30 min-w-[190px] overflow-hidden rounded-xl border shadow-xl ${darkMode ? 'border-slate-700 bg-slate-800' : 'border-slate-200 bg-white'}`}>
                        <button type="button" onClick={descargarProductosCSV} className={`flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm font-semibold transition ${darkMode ? 'hover:bg-slate-700' : 'hover:bg-slate-50'}`}><Download className="w-4 h-4" />Descargar CSV</button>
                        <button type="button" onClick={() => { setShowExportMenu(false); void import('../../lib/importarMenuAlimentos').then(({ exportarMenuExcel }) => exportarMenuExcel(categoriasPos as any, productosPos as any)); }} className={`flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm font-semibold transition ${darkMode ? 'hover:bg-slate-700' : 'hover:bg-slate-50'}`}><Download className="w-4 h-4" />Descargar Excel</button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Categorías */}
                <div className="relative">
                  <div ref={categoriasScrollRef} className="flex gap-3 overflow-x-auto [&::-webkit-scrollbar]:hidden pb-1 snap-x snap-mandatory">
                  {categoriasPos.map((cat, index) => {
                    const light = isColorLight(cat.color);
                    return (
                      <div key={cat.id} role="button" tabIndex={0} {...presionLarga({ tipo: 'categoria', id: cat.id, nombre: cat.nombre })} onClick={() => { if (fuePresionLarga()) return; setCatSeleccionada(cat.id); }}
                        onKeyDown={(event) => {
                          if (event.target !== event.currentTarget) return;
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            setCatSeleccionada(cat.id);
                          }
                        }}
                        draggable
                        onDragStart={(event) => handleDragStartCategoria(event, index)}
                        onDragOver={handleDragOverCategoria}
                        onDrop={(event) => handleDropCategoria(event, index)}
                        className={`group relative flex-shrink-0 snap-start min-w-[160px] rounded-2xl px-4 py-2.5 flex items-center gap-2.5 text-sm font-bold transition-all duration-200 hover:-translate-y-0.5 ${catSeleccionada === cat.id ? 'ring-2 ring-offset-2 ring-white/60 scale-105' : 'opacity-85 hover:opacity-100'}`}
                        style={{ backgroundColor: cat.color, boxShadow: catSeleccionada === cat.id ? `0 8px 24px -4px ${cat.color}99, 0 4px 12px -4px ${cat.color}66` : darkMode ? '0 4px 12px -4px rgba(0,0,0,0.4)' : 'none' }}
                      >
                        <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${light ? 'bg-slate-900/5' : 'bg-white/10'}`}>
                          <span className={light ? 'text-slate-900' : 'text-white'}>{renderIcon(cat.icono, 'w-5 h-5')}</span>
                        </span>
                        <span className={`truncate ${light ? 'text-slate-900' : 'text-white'}`}>{cat.nombre}</span>
                        {puedeAdministrarPanaderia && (
                          <div className="absolute right-1.5 top-1/2 -translate-y-1/2 hidden items-center gap-1 [@media(hover:hover)_and_(pointer:fine)]:group-hover:flex">
                            <button type="button" draggable={false} aria-label="Editar categoría" title="Editar" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); abrirEdicionCategoria(cat); }} className="w-7 h-7 rounded-full bg-slate-900/75 text-[#fff] flex items-center justify-center shadow-lg active:scale-90"><Pencil className="w-3.5 h-3.5" /></button>
                            <button type="button" draggable={false} aria-label="Eliminar categoría" title="Eliminar" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); void confirmarEliminarCategoria(cat.id); }} className="w-7 h-7 rounded-full bg-red-600 text-[#fff] flex items-center justify-center shadow-lg active:scale-90"><Trash2 className="w-3.5 h-3.5" /></button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  <button type="button" disabled={!puedeAdministrarPanaderia} onClick={confirmarNuevoCategoria} className={`flex-shrink-0 snap-start min-w-[160px] rounded-2xl border border-dashed border-slate-300 bg-slate-100 px-4 py-2.5 text-sm font-bold text-slate-700 transition ${puedeAdministrarPanaderia ? 'hover:-translate-y-0.5 hover:border-slate-400' : 'opacity-50 cursor-not-allowed'}`}>
                    + Categoría
                    </button>
                  </div>
                  {categoriaScroll.hasOverflow && (
                    <>
                      <button
                        type="button"
                        aria-label="Ver categorías anteriores"
                        title="Categorías anteriores"
                        disabled={!categoriaScroll.canScrollLeft}
                        onClick={() => desplazarCategorias(-1)}
                        className={`absolute left-2 top-1/2 -translate-y-1/2 z-10 flex h-10 w-10 items-center justify-center rounded-full border border-white/30 bg-slate-900/55 text-white shadow-lg backdrop-blur-sm transition-all ${categoriaScroll.canScrollLeft ? 'hover:scale-105 hover:bg-slate-900/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80' : 'pointer-events-none opacity-35'}`}
                      >
                        <ChevronLeft className="h-5 w-5" />
                      </button>
                      <button
                        type="button"
                        aria-label="Ver más categorías"
                        title="Más categorías"
                        disabled={!categoriaScroll.canScrollRight}
                        onClick={() => desplazarCategorias(1)}
                        className={`absolute right-2 top-1/2 -translate-y-1/2 z-10 flex h-10 w-10 items-center justify-center rounded-full border border-white/30 bg-slate-900/55 text-white shadow-lg backdrop-blur-sm transition-all ${categoriaScroll.canScrollRight ? 'hover:scale-105 hover:bg-slate-900/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80' : 'pointer-events-none opacity-35'}`}
                      >
                        <ChevronRight className="h-5 w-5" />
                      </button>
                    </>
                  )}
                </div>

                {/* Formulario categoría */}
                {showCategoriaForm && (
                  <div className={`rounded-2xl border p-4 space-y-3 ${darkMode ? 'border-slate-700 bg-slate-800/50' : 'border-slate-200 bg-slate-50'}`}>
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0" style={{ backgroundColor: nuevaCat.color }}>
                        {renderIcon(nuevaCat.icono, `w-5 h-5 ${isColorLight(nuevaCat.color) ? 'text-slate-900' : 'text-white'}`)}
                      </div>
                      <Input ref={nombreCategoriaRef} className="h-11 flex-1" placeholder="Nombre de la categoría" value={nuevaCat.nombre} onChange={e => setNuevaCat(s => ({ ...s, nombre: e.target.value }))} />
                      <Button className="h-11 px-5 bg-emerald-600 hover:bg-emerald-700 flex-shrink-0" onClick={guardarCategoriaForm}>
                        <Check className="w-4 h-4 mr-1" />{categoriaEditando ? 'Guardar' : 'Crear'}
                      </Button>
                    </div>
                    <div className="flex gap-2 overflow-x-auto [&::-webkit-scrollbar]:hidden pb-1">
                      {ICON_LIBRARY.map(({ key, label, Component }) => (
                        <button key={key} type="button" title={label} onClick={() => setNuevaCat(s => ({ ...s, icono: key }))} className={`relative flex-shrink-0 w-10 h-10 rounded-xl flex items-center justify-center transition-all hover:scale-110 border-2 ${nuevaCat.icono === key ? 'border-emerald-500 bg-emerald-50 text-emerald-600' : darkMode ? 'border-slate-700 bg-slate-800 text-slate-400' : 'border-slate-200 bg-white text-slate-500'}`}>
                          {nuevaCat.icono === key && <span className="absolute -top-1 -right-1 w-3.5 h-3.5 bg-emerald-500 rounded-full flex items-center justify-center"><Check className="w-2 h-2 text-white" /></span>}
                          <Component className="w-4 h-4" />
                        </button>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-2 items-center">
                      {COLOR_PALETTE.map((color) => (
                        <button key={color} type="button" onClick={() => setNuevaCat(s => ({ ...s, color }))} className={`relative w-8 h-8 rounded-full transition-all hover:scale-110 flex items-center justify-center ${nuevaCat.color === color ? 'ring-2 ring-offset-2 ring-slate-400' : ''}`} style={{ backgroundColor: color }}>
                          {nuevaCat.color === color && <Check className={`w-3.5 h-3.5 ${isColorLight(color) ? 'text-slate-900' : 'text-white'}`} />}
                        </button>
                      ))}
                      <label className="cursor-pointer"><input type="color" className="sr-only" value={nuevaCat.color} onChange={e => setNuevaCat(s => ({ ...s, color: e.target.value }))} /><span className={`w-8 h-8 rounded-full border-2 border-dashed flex items-center justify-center hover:scale-110 transition ${darkMode ? 'border-slate-600 bg-slate-800 text-slate-400' : 'border-slate-300 bg-white text-slate-400'}`}><Plus className="w-3.5 h-3.5" /></span></label>
                    </div>
                  </div>
                )}

                {/* Cuadrícula de productos */}
                <div className="max-h-[360px] overflow-y-auto scrollbar-thin pr-1">
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 pb-2">
                    {productosCategoriaActual.map((prod, index) => {
                      const light = isColorLight(prod.color);
                      return (
                        <div key={prod.id} role="button" tabIndex={0} {...presionLarga({ tipo: 'producto', id: prod.id, nombre: prod.nombre })} onClick={() => { if (fuePresionLarga()) return; toqueRapidoProducto(prod); }}
                          onKeyDown={(event) => {
                            if (event.target !== event.currentTarget) return;
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              toqueRapidoProducto(prod);
                            }
                          }}
                          draggable
                          onDragStart={(event) => handleDragStartProducto(event, index)}
                          onDragOver={handleDragOverProducto}
                          onDrop={(event) => handleDropProducto(event, index)}
                          className="group relative w-40 h-40 sm:w-44 sm:h-44 rounded-[32px] p-4 flex flex-col items-center justify-center gap-3 text-center shadow-xl transition-transform duration-200 hover:-translate-y-1 active:scale-95"
                          style={{ backgroundColor: prod.color }}
                        >
                          <div className="flex h-14 w-14 items-center justify-center rounded-2xl">
                            <span className={light ? 'text-slate-900' : 'text-white'}>{renderIcon(prod.icono)}</span>
                          </div>
                          <div className={`text-sm font-black leading-tight ${light ? 'text-slate-900' : 'text-white'}`}>{prod.nombre}</div>
                          <div className={`text-sm font-semibold ${light ? 'text-amber-700' : 'text-white/90'}`}>${prod.precio.toLocaleString('es-CO')}</div>
                          {puedeAdministrarPanaderia && (
                            <div className="absolute right-2 top-2 hidden gap-1.5 [@media(hover:hover)_and_(pointer:fine)]:group-hover:flex">
                              <button type="button" draggable={false} aria-label="Editar producto" title="Editar" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); abrirEdicionProducto(prod); }} className="w-8 h-8 rounded-full bg-slate-900/70 text-[#fff] flex items-center justify-center shadow-lg active:scale-90"><Pencil className="w-4 h-4" /></button>
                              <button type="button" draggable={false} aria-label="Eliminar producto" title="Eliminar" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); void confirmarEliminarProducto(prod.id); }} className="w-8 h-8 rounded-full bg-red-600/90 text-[#fff] flex items-center justify-center shadow-lg active:scale-90"><Trash2 className="w-4 h-4" /></button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                    <button type="button" disabled={!puedeAdministrarPanaderia} onClick={confirmarNuevoProducto} className={`w-40 h-40 sm:w-44 sm:h-44 rounded-[32px] border border-dashed border-slate-300 p-4 flex flex-col items-center justify-center gap-2 text-slate-600 bg-slate-100 shadow-lg transition ${puedeAdministrarPanaderia ? 'hover:-translate-y-1 hover:border-slate-400' : 'opacity-50 cursor-not-allowed'}`}>
                      <Plus className="w-6 h-6" /><span className="text-sm font-bold">Nuevo producto</span>
                    </button>
                  </div>
                </div>

                {/* Formulario producto */}
                {showProductoForm && (
                  <div className={`rounded-2xl border p-4 space-y-3 ${darkMode ? 'border-slate-700 bg-slate-800/50' : 'border-slate-200 bg-white'}`}>
                    <div className="grid gap-3 md:grid-cols-4">
                      <select className="h-11 rounded-xl border px-3 bg-transparent text-sm" value={productoForm.categoriaId || catSeleccionada} onChange={(e) => setProductoForm((s) => ({ ...s, categoriaId: e.target.value }))}>
                    <option value="">Categoría</option>
                    {categoriasPos.map((cat) => <option key={cat.id} value={cat.id}>{cat.nombre}</option>)}
                  </select>
                  <Input className="h-11" placeholder="Nombre producto" value={productoForm.nombre} onChange={(e) => setProductoForm((s) => ({ ...s, nombre: e.target.value }))} />
                  <Input className="h-11" placeholder="Código" value={productoForm.codigo} onChange={(e) => setProductoForm((s) => ({ ...s, codigo: e.target.value }))} />
                  <select className="h-11 rounded-xl border px-3 bg-transparent text-sm" value={productoForm.tipoInventario} onChange={(e) => setProductoForm((s) => ({ ...s, tipoInventario: e.target.value as 'directo' | 'receta' }))}>
                    <option value="directo">Inventario directo</option>
                    <option value="receta">Receta / ingredientes</option>
                  </select>
                  <Input className="h-11" placeholder="Precio de venta" value={productoForm.precioVenta} onChange={(e) => setProductoForm((s) => ({ ...s, precioVenta: e.target.value }))} />
                  <Input className="h-11" placeholder="Precio de costo" value={productoForm.precioCosto} onChange={(e) => setProductoForm((s) => ({ ...s, precioCosto: e.target.value }))} />
                  <Input className="h-11" placeholder="Stock" value={productoForm.stock} onChange={(e) => setProductoForm((s) => ({ ...s, stock: e.target.value }))} />
                  <Button className="h-11 bg-emerald-600 hover:bg-emerald-700" onClick={guardarProductoForm}><Check className="w-4 h-4 mr-1" />{productoEditando ? 'Guardar' : 'Crear producto'}</Button>
                </div>
                <div className="flex gap-2 overflow-x-auto [&::-webkit-scrollbar]:hidden pb-1">
                  {ICON_LIBRARY.map(({ key, label, Component }) => (
                    <button key={key} type="button" title={label} onClick={() => setProductoForm(s => ({ ...s, icono: key }))} className={`relative flex-shrink-0 w-10 h-10 rounded-xl flex items-center justify-center transition-all hover:scale-110 border-2 ${productoForm.icono === key ? 'border-emerald-500 bg-emerald-50 text-emerald-600' : darkMode ? 'border-slate-700 bg-slate-800 text-slate-400' : 'border-slate-200 bg-white text-slate-500'}`}>
                      {productoForm.icono === key && <span className="absolute -top-1 -right-1 w-3 h-3 bg-emerald-500 rounded-full flex items-center justify-center"><Check className="w-2 h-2 text-white" /></span>}
                      <Component className="w-4 h-4" />
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2 items-center">
                  {COLOR_PALETTE.map((color) => (
                    <button key={color} type="button" onClick={() => setProductoForm(s => ({ ...s, color }))} className={`relative w-7 h-7 rounded-full transition-all hover:scale-110 flex items-center justify-center ${productoForm.color === color ? 'ring-2 ring-offset-2 ring-slate-400' : ''}`} style={{ backgroundColor: color }}>
                      {productoForm.color === color && <Check className={`w-3 h-3 ${isColorLight(color) ? 'text-slate-900' : 'text-white'}`} />}
                    </button>
                  ))}
                  <label className="cursor-pointer"><input type="color" className="sr-only" value={productoForm.color} onChange={e => setProductoForm(s => ({ ...s, color: e.target.value }))} /><span className={`w-7 h-7 rounded-full border-2 border-dashed flex items-center justify-center hover:scale-110 transition ${darkMode ? 'border-slate-600 bg-slate-800 text-slate-400' : 'border-slate-300 bg-white text-slate-400'}`}><Plus className="w-3.5 h-3.5" /></span></label>
                </div>
                {productoForm.tipoInventario === 'receta' && (
                  <div className="rounded-xl border border-dashed border-slate-300 p-4 bg-slate-50 space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="font-semibold text-sm">Ingredientes de la receta</p>
                      <Button type="button" variant="outline" size="sm" onClick={agregarLineaReceta}>+ Ingrediente</Button>
                    </div>
                    {productoRecetaLineas.map((linea, index) => (
                      <div key={`${linea.ingredientId}-${index}`} className="grid gap-2 md:grid-cols-4 items-end">
                        <select className="h-11 rounded-xl border px-3 bg-transparent text-sm" value={linea.ingredientId} onChange={(e) => actualizarLineaReceta(index, 'ingredientId', e.target.value)}>
                          <option value="">Ingrediente</option>
                          {ingredientes.map((ing) => <option key={ing.id} value={ing.id}>{ing.nombre}</option>)}
                        </select>
                        <Input className="h-11" placeholder="Cantidad" value={linea.cantidad} onChange={(e) => actualizarLineaReceta(index, 'cantidad', e.target.value)} />
                        <Input className="h-11" placeholder="Unidad" value={linea.unidad} onChange={(e) => actualizarLineaReceta(index, 'unidad', e.target.value)} />
                        <Button type="button" variant="secondary" className="h-11" onClick={() => quitarLineaReceta(index)}>Quitar</Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          {/* ── Cuenta Activa ── */}
          <div className={`rounded-2xl border p-4 space-y-3 ${darkMode ? 'border-white/10 bg-white/5' : 'border-amber-100 bg-amber-50'}`}>
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <p className="font-black text-base">
                      {mesaSeleccionada ? `Mesa: ${mesaSeleccionada.nombre}` : 'Carrito auxiliar'}
                    </p>
                    <div className="flex items-center gap-2">
                      <span className={`rounded-full px-3 py-1 text-xs font-bold border ${darkMode ? 'bg-white/10 border-white/15 text-white' : 'bg-white border-amber-200 text-slate-700'}`}>
                        {totalItemsCuentaActiva} ítems
                      </span>
                      <span className={`rounded-full px-3 py-1 text-xs font-bold border ${darkMode ? 'bg-amber-500/20 border-amber-500/30 text-amber-300' : 'bg-white border-amber-200 text-amber-700'}`}>
                        ${totalCuentaActiva.toLocaleString('es-CO')}
                      </span>
                    </div>
                  </div>

                  {cuentaActivaActual.length > 0 ? (
                    <div className="max-h-[320px] overflow-y-auto scrollbar-thin space-y-1 pr-1">
                      {cuentaActivaActual.map((it) => (
                        <div key={it.producto.id} className={`flex items-center justify-between rounded-xl px-3 py-2 border ${darkMode ? 'bg-white/5 border-white/10' : 'bg-white border-amber-100'}`}>
                          <span className={`text-sm font-semibold truncate flex-1 mr-2 ${darkMode ? 'text-white' : 'text-slate-800'}`}>{it.producto.nombre}</span>
                          <div className="flex items-center gap-2 flex-shrink-0">
                            <span className={`text-xs font-bold px-1.5 py-0.5 rounded-full ${darkMode ? 'bg-white/10 text-white' : 'bg-amber-100 text-slate-600'}`}>×{it.cantidad}</span>
                            <span className={`text-xs font-bold ${darkMode ? 'text-amber-300' : 'text-amber-700'}`}>${(it.producto.precio * it.cantidad).toLocaleString('es-CO')}</span>
                            <button type="button" onClick={() => handleRemoveFromQuickCart(it.producto.id)} className="p-1 rounded-full text-rose-400 hover:text-rose-600 hover:bg-rose-50 transition-colors">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className={`rounded-2xl border border-dashed py-8 text-center ${darkMode ? 'border-white/15 text-slate-400' : 'border-amber-200 text-slate-400'}`}>
                      <ShoppingCart className="w-8 h-8 mx-auto mb-2 opacity-40" />
                      <p className="text-sm font-medium">Toca un producto para agregarlo a la cuenta</p>
                    </div>
                  )}

                  {cuentaActivaActual.length > 0 && (
                    <div className="flex gap-2">
                      <Button className="flex-1 h-11 bg-amber-600 hover:bg-amber-700 font-bold text-white shadow-lg" onClick={() => abrirMesaEnPOS(mesaSeleccionada)}>
                        Pagar en POS — ${totalCuentaActiva.toLocaleString('es-CO')}
                      </Button>
                      {mesaSeleccionada && (
                        <Button className="h-11 px-4 font-bold text-white shadow-lg bg-violet-600 hover:bg-violet-700" onClick={() => setMesaDividiendo(mesaSeleccionada)} title="Dividir la cuenta entre varias personas">
                          <Users className="w-4 h-4 mr-1" />Dividir
                        </Button>
                      )}
                      {!mesaSeleccionada && mesasVisibles.length > 0 && (
                        <div className="relative">
                          <Button
                            className={`h-11 px-4 font-bold text-white shadow-lg ${darkMode ? 'bg-emerald-700 hover:bg-emerald-600' : 'bg-emerald-600 hover:bg-emerald-700'}`}
                            onClick={() => setShowAgregarMesaDropdown(v => !v)}
                          >
                            Agregar a Mesa <ChevronDown className="w-4 h-4 ml-1 inline-block" />
                          </Button>
                          {showAgregarMesaDropdown && (
                            <div className={`absolute right-0 bottom-12 z-50 rounded-2xl border shadow-2xl p-2 w-[min(340px,85vw)] max-h-[60vh] overflow-y-auto grid grid-cols-2 gap-1 ${darkMode ? 'bg-slate-800 border-slate-700' : 'bg-white border-slate-200'}`}>
                              {/* Todas las mesas: alto máximo con desplazamiento (antes la lista crecía
                                  hacia arriba y las primeras quedaban cortadas) y en orden 1, 2… 10. */}
                              {[...mesasVisibles].sort((x, y) => x.nombre.localeCompare(y.nombre, 'es', { numeric: true, sensitivity: 'base' })).map((m) => (
                                <button
                                  key={m.id}
                                  type="button"
                                  onClick={() => { transferirCarritoAuxiliarAMesa(m.id, m.nombre); abrirModalMesa(m); }}
                                  className={`w-full text-left px-3 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-2 transition-colors ${darkMode ? 'text-slate-200 hover:bg-slate-700' : 'text-slate-800 hover:bg-amber-50'}`}
                                >
                                  <Armchair className="w-4 h-4 opacity-60 flex-shrink-0" />
                                  {m.nombre}
                                  {totalMesa(m.id) > 0 && (
                                    <span className="ml-auto text-xs font-bold text-emerald-600">${totalMesa(m.id).toLocaleString('es-CO')}</span>
                                  )}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
          </div>
        );

      // ── Mesas ─────────────────────────────────────────────────────────────────
      // ── Encargos (tortas por pedido): el abono y el saldo se cobran en el POS ──
      case 'encargos': {
        const clienteEncargos = getLinkedClienteId();
        if (!clienteEncargos) {
          return <p className={`text-sm ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>Vincula esta caja a la nube (Configuración › Sincronización) para usar los encargos.</p>;
        }
        return (
          <EncargosPanel
            clienteId={clienteEncargos}
            nombreUsuario={usuarioActual?.nombreCompleto || usuarioActual?.username}
            oscuro={darkMode}
            onCobrar={(lineas) => {
              try {
                localStorage.setItem(STORAGE_TRANSFER_CART, JSON.stringify(lineas.map((l) => ({
                  producto: { id: l.id, codigo: 'ENCARGO', nombre: l.nombre, precio: l.precio, stock: 0, categoria: 'Encargos', costo: 0 },
                  cantidad: 1,
                }))));
                // No es una mesa: al cobrar no se debe vaciar ninguna cuenta de mesa.
                localStorage.removeItem('codecpos_panaderia_origen');
                localStorage.setItem('codecpos_mesa_activa', 'general');
                localStorage.setItem('codecpos_referencia_mesa', 'Encargo');
                navigate('/pos');
              } catch {
                toast.error('No se pudo pasar el cobro a la caja');
              }
            }}
          />
        );
      }

      case 'mesas':
        return (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className={`text-sm ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                Toca una mesa para gestionar su pedido
                {tiendaActual && (
                  <span className={`ml-2 font-semibold ${darkMode ? 'text-amber-400' : 'text-amber-600'}`}>· {tiendaActual.nombre}</span>
                )}
              </p>
              <div className="flex gap-2">
                <Button onClick={descargarPlantillaIngredientesExcel} variant="outline" className="h-10 px-4 text-sm font-semibold"><Download className="w-4 h-4 mr-1.5" />Plantilla Excel</Button>
                <label className="inline-flex items-center gap-2 h-10 px-4 rounded-xl border cursor-pointer text-sm font-semibold hover:bg-slate-50 transition">
                  <Upload className="w-4 h-4" />Cargar Excel
                  <input type="file" accept=".xlsx,.xls" className="hidden" onChange={async (e) => { const file = e.target.files?.[0]; if (file) await cargarIngredientesDesdeExcel(file); e.currentTarget.value = ''; }} />
                </label>
              </div>
            </div>

            <TerminalPrincipalMesas
              rol={rolMesas}
              principal={terminalPrincipal}
              mesasEsteEquipo={mesas.length}
              puedeAdministrar={puedeAdministrarPanaderia}
              oscuro={darkMode}
              onMarcar={hacerEstaLaPrincipal}
            />

            <div className="max-h-[280px] overflow-y-auto scrollbar-thin pr-1">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 pb-2">
                {mesasVisibles.map((m) => (
                  <button key={m.id} type="button" onClick={() => abrirModalMesa(m)}
                    className={`relative rounded-2xl border-2 p-3 flex flex-col items-center justify-center gap-1.5 text-center transition-all shadow-sm hover:-translate-y-0.5 ${
                      // Mesa ocupada (con cuenta abierta) en rojo; libre, verde como siempre.
                      totalMesa(m.id) > 0
                        ? (darkMode ? 'border-red-500/70 bg-red-900/25' : 'border-red-300 bg-red-50')
                        : m.activa ? (darkMode ? 'border-emerald-500/50 bg-emerald-900/20' : 'border-emerald-200 bg-emerald-50') : (darkMode ? 'border-slate-600 bg-slate-800/70' : 'border-slate-200 bg-slate-100')}`}
                  >
                    <Armchair className={`w-9 h-9 ${totalMesa(m.id) > 0 ? 'text-red-500' : m.activa ? 'text-emerald-500' : darkMode ? 'text-slate-400' : 'text-slate-500'}`} />
                    <span className="text-sm font-black leading-tight">{m.nombre}</span>
                    {totalMesa(m.id) > 0 && (
                      <span className="text-xs font-bold text-red-700 bg-red-100 px-2 py-0.5 rounded-full">${totalMesa(m.id).toLocaleString('es-CO')}</span>
                    )}
                    {cuentasImpresas[m.id] && totalMesa(m.id) > 0 && (
                      <span className={`absolute -top-2 left-1/2 -translate-x-1/2 whitespace-nowrap text-[10px] font-black uppercase tracking-wide px-2 py-0.5 rounded-full text-[#fff] shadow ${cuentasImpresas[m.id].total === totalMesa(m.id) ? 'bg-amber-500' : 'bg-red-500'}`}>
                        {cuentasImpresas[m.id].total === totalMesa(m.id) ? 'Por pagar' : 'Cuenta cambió'}
                      </span>
                    )}
                  </button>
                ))}
                {rolMesas !== 'copia' && <Button onClick={agregarMesa} className="rounded-2xl text-sm font-black flex flex-col gap-1.5 bg-gradient-to-br from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 text-white shadow-lg min-h-[100px]">
                  <Plus className="w-8 h-8" />Nueva Mesa
                </Button>}
              </div>
            </div>

            {mesasVisibles.length > 0 && puedeAdministrarPanaderia && rolMesas !== 'copia' && (
              <div className="flex flex-wrap gap-2 pt-1">
                <span className={`text-xs font-semibold self-center ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>Eliminar:</span>
                {mesasVisibles.map((m) => (
                  <Button key={`quitar-${m.id}`} variant="outline" className="h-8 text-xs px-3" onClick={() => quitarMesa(m.id)}>
                    {m.nombre} ×
                  </Button>
                ))}
              </div>
            )}

            {/* Combos disponibles para agregar rápidamente a una mesa */}
            {combos.length > 0 && (
              <div className={`rounded-2xl border p-4 space-y-3 ${darkMode ? 'border-yellow-900/40 bg-yellow-950/10' : 'border-amber-200 bg-amber-50'}`}>
                <div className="flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-amber-600" />
                  <p className="font-black text-sm text-amber-700 dark:text-amber-400">
                    Combos disponibles
                    {mesaSeleccionada ? ` — agregando a ${mesaSeleccionada.nombre}` : ' — selecciona una mesa primero o usa carrito auxiliar'}
                  </p>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                  {combos.map((c: ComboOncesItem) => (
                    <button key={c.id} type="button" onClick={() => toqueRapidoCombo(c)}
                      className={`rounded-2xl border-2 p-3 text-left transition-all hover:-translate-y-0.5 active:scale-95 ${darkMode ? 'border-amber-700/50 bg-amber-900/20 hover:bg-amber-900/40' : 'border-amber-200 bg-white hover:border-amber-400 hover:bg-amber-50'}`}>
                      <p className={`text-sm font-black leading-tight truncate ${darkMode ? 'text-white' : 'text-slate-800'}`}>{c.nombre}</p>
                      <p className="text-xs font-bold text-emerald-600 mt-1">${Number(c.precio || 0).toLocaleString('es-CO')}</p>
                      {c.codigo && <p className={`text-[10px] mt-0.5 ${darkMode ? 'text-slate-500' : 'text-slate-400'}`}>{c.codigo}</p>}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        );

      // ── Cocina / Bar ─────────────────────────────────────────────────────────
      case 'cocina': {
        const ESTADO_INFO: Record<EstadoComanda, { label: string; color: string }> = {
          pendiente:  { label: 'Pendiente',  color: darkMode ? 'border-amber-500/50 bg-amber-900/20' : 'border-amber-300 bg-amber-50' },
          preparando: { label: 'Preparando', color: darkMode ? 'border-sky-500/50 bg-sky-900/20' : 'border-sky-300 bg-sky-50' },
          listo:      { label: 'Listo',      color: darkMode ? 'border-emerald-500/50 bg-emerald-900/20' : 'border-emerald-300 bg-emerald-50' },
          entregado:  { label: 'Entregado',  color: '' },
          cancelado:  { label: 'Cancelado',  color: '' },
        };
        const SIGUIENTE_ESTADO: Partial<Record<EstadoComanda, EstadoComanda>> = {
          pendiente: 'preparando',
          preparando: 'listo',
          listo: 'entregado',
        };

        return (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className={`text-sm flex-1 min-w-[220px] ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                Todos los pedidos de las mesas. Para una tablet o pantalla de Cocina, Greca o Comidas rápidas, abre la pantalla de estación y elige cuál es: solo le llegará lo suyo.
              </p>
              <Button
                onClick={() => {
                  if (!getLinkedClienteId()) { toast.error('Esta caja no está vinculada a la nube: las estaciones necesitan conexión.'); return; }
                  setPantallaEstacionAbierta(true);
                }}
                className="h-12 px-5 rounded-2xl font-black bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 text-white shadow-lg"
              >
                <Maximize2 className="w-5 h-5 mr-2" />Pantalla de estación
              </Button>
            </div>
            {comandas.length === 0 ? (
              <div className={`rounded-2xl border p-10 text-center ${darkMode ? 'border-slate-700 bg-slate-800/40 text-slate-500' : 'border-slate-200 bg-slate-50 text-slate-400'}`}>
                <Flame className="w-10 h-10 mx-auto mb-2 opacity-50" />
                Sin pedidos pendientes en este momento
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {comandas.map((c) => (
                  <div key={c.id} className={`rounded-2xl border-2 p-4 space-y-2.5 ${ESTADO_INFO[c.estado].color}`}>
                    <div className="flex items-center justify-between">
                      <p className="font-black text-base">
                        {c.mesaNombre || c.mesaLocalId}
                        {c.estacionNombre && (
                          <span className="ml-2 align-middle text-[11px] font-bold px-2 py-0.5 rounded-full bg-orange-500 text-white">{c.estacionNombre}</span>
                        )}
                      </p>
                      <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${darkMode ? 'bg-slate-800 text-slate-300' : 'bg-white text-slate-600'}`}>
                        {ESTADO_INFO[c.estado].label}
                      </span>
                    </div>
                    <p className={`text-xs ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                      {new Date(c.createdAt).toLocaleTimeString('es-CO')}{c.meseroNombre ? ` · ${c.meseroNombre}` : ''}
                    </p>
                    <ul className="text-sm space-y-1">
                      {c.items.map((it, idx) => (
                        <li key={idx} className="font-semibold">{it.cantidad}x {it.nombre}</li>
                      ))}
                    </ul>
                    {c.nota && <p className={`text-xs italic ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>Nota: {c.nota}</p>}
                    <div className="flex gap-2 pt-1">
                      <Button variant="outline" className="h-9 text-xs px-3 flex-1" onClick={() => imprimirComanda(c)}>Imprimir</Button>
                      {SIGUIENTE_ESTADO[c.estado] && (
                        <Button className="h-9 text-xs px-3 flex-1 bg-orange-600 hover:bg-orange-700 font-bold text-white" onClick={() => avanzarEstadoComanda(c, SIGUIENTE_ESTADO[c.estado]!)}>
                          {ESTADO_INFO[SIGUIENTE_ESTADO[c.estado]!].label}
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      }

      // ── Ingredientes ──────────────────────────────────────────────────────────
      case 'ingredientes':
        return (
          <div className="max-h-[540px] overflow-y-auto scrollbar-thin scrollbar-thumb-gray-300 pr-2 space-y-4">
            <div className={`rounded-2xl border p-4 space-y-3 ${darkMode ? 'border-slate-700 bg-slate-800/40' : 'border-slate-200 bg-slate-50'}`}>
              <h4 className="font-black text-base">Nuevo ingrediente</h4>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
                <div className="space-y-1"><p className="text-xs font-bold text-slate-500">Nombre</p><Input className="h-12 text-sm" placeholder="Harina de trigo" value={nuevoIngrediente.nombre} onChange={e => setNuevoIngrediente(s => ({ ...s, nombre: e.target.value }))} /></div>
                <div className="space-y-1"><p className="text-xs font-bold text-slate-500">Unidad</p><Input className="h-12 text-sm" placeholder="g, ml, und" value={nuevoIngrediente.unidad} onChange={e => setNuevoIngrediente(s => ({ ...s, unidad: e.target.value }))} /></div>
                <div className="space-y-1"><p className="text-xs font-bold text-slate-500">Stock actual</p><Input className="h-12 text-sm" placeholder="0" value={nuevoIngrediente.stockActual} onChange={e => setNuevoIngrediente(s => ({ ...s, stockActual: e.target.value }))} /></div>
                <div className="space-y-1"><p className="text-xs font-bold text-slate-500">Stock mínimo</p><Input className="h-12 text-sm" placeholder="0" value={nuevoIngrediente.stockMinimo} onChange={e => setNuevoIngrediente(s => ({ ...s, stockMinimo: e.target.value }))} /></div>
                <div className="space-y-1"><p className="text-xs font-bold text-slate-500">Costo unitario</p><Input className="h-12 text-sm" placeholder="0" value={nuevoIngrediente.costoUnitario} onChange={e => setNuevoIngrediente(s => ({ ...s, costoUnitario: e.target.value }))} /></div>
              </div>
              <Button onClick={guardarIngrediente} className="h-11 px-6 bg-emerald-600 hover:bg-emerald-700 font-bold"><Plus className="w-4 h-4 mr-2" />Guardar ingrediente</Button>
            </div>

            <div className="rounded-2xl border overflow-hidden">
              <table className="w-full text-sm">
                <thead className={`${darkMode ? 'bg-slate-800' : 'bg-slate-100'}`}>
                  <tr><th className="p-2.5 text-left font-bold">Ingrediente</th><th className="p-2.5 text-left font-bold">Unidad</th><th className="p-2.5 text-left font-bold">Stock</th><th className="p-2.5 text-left font-bold">Mínimo</th></tr>
                </thead>
                <tbody>
                  {ingredientes.length === 0 ? (
                    <tr><td colSpan={4} className={`p-6 text-center text-sm ${darkMode ? 'text-slate-500' : 'text-slate-400'}`}>Sin ingredientes registrados</td></tr>
                  ) : ingredientes.map(i => (
                    <tr key={i.id} className={`border-t ${darkMode ? 'border-slate-700 hover:bg-slate-800/50' : 'border-slate-100 hover:bg-slate-50'}`}>
                      <td className="p-2.5">{i.nombre}</td>
                      <td className="p-2.5">{i.unidad}</td>
                      <td className={`p-2.5 font-semibold ${Number(i.stockActual) <= Number(i.stockMinimo) ? 'text-rose-500' : ''}`}>{i.stockActual}</td>
                      <td className="p-2.5">{i.stockMinimo}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className={`rounded-2xl border p-4 space-y-3 ${darkMode ? 'border-slate-700 bg-slate-800/40' : 'border-slate-200 bg-slate-50'}`}>
              <h4 className="font-black text-base">Registrar merma</h4>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="space-y-1 lg:col-span-2"><p className="text-xs font-bold text-slate-500">Ingrediente</p><select className="h-12 w-full rounded-xl border px-3 bg-transparent text-sm" value={nuevaMerma.ingredientId} onChange={e => setNuevaMerma(s => ({ ...s, ingredientId: e.target.value }))}><option value="">Selecciona el ingrediente</option>{ingredientes.map(i => <option key={i.id} value={i.id}>{i.nombre}</option>)}</select></div>
                <div className="space-y-1"><p className="text-xs font-bold text-slate-500">Cantidad</p><Input className="h-12 text-sm" placeholder="0" value={nuevaMerma.cantidad} onChange={e => setNuevaMerma(s => ({ ...s, cantidad: e.target.value }))} /></div>
                <div className="space-y-1"><p className="text-xs font-bold text-slate-500">Unidad</p><Input className="h-12 text-sm" placeholder="g, ml, und" value={nuevaMerma.unidad} onChange={e => setNuevaMerma(s => ({ ...s, unidad: e.target.value }))} /></div>
              </div>
              <div className="space-y-1"><p className="text-xs font-bold text-slate-500">Motivo</p><Input className="h-12 text-sm" placeholder="Ej: Producto vencido" value={nuevaMerma.motivo} onChange={e => setNuevaMerma(s => ({ ...s, motivo: e.target.value }))} /></div>
              <Button onClick={registrarMerma} className="h-11 px-6 bg-rose-600 hover:bg-rose-700 font-bold"><Trash2 className="w-4 h-4 mr-2" />Registrar merma</Button>
            </div>
          </div>
        );

      // ── Recetas ───────────────────────────────────────────────────────────────
      case 'recetas':
        return (
          <div className="max-h-[540px] overflow-y-auto scrollbar-thin scrollbar-thumb-sky-200 pr-2 space-y-4">
            {/* Recetario en Excel: ingredientes y recetas de todo el menú de una vez. */}
            {puedeAdministrarPanaderia && (
              <div className="flex flex-wrap gap-2">
                <label className={`inline-flex items-center gap-2 h-10 px-4 rounded-xl text-sm font-bold cursor-pointer bg-sky-600 !text-[#fff] ${importandoRecetario ? 'opacity-50 pointer-events-none' : ''}`}>
                  <Upload className="w-4 h-4" />{importandoRecetario ? 'Importando…' : 'Importar recetario (Excel)'}
                  <input type="file" accept=".xlsx,.xls" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.currentTarget.value = ''; if (f) void importarRecetario(f); }} />
                </label>
                <Button variant="outline" className="h-10 px-4 font-semibold" onClick={() => void import('../../lib/importarRecetario').then((m) => m.descargarPlantillaRecetario())}>
                  <Download className="w-4 h-4 mr-2" />Plantilla recetario
                </Button>
              </div>
            )}
            <div className={`rounded-2xl border p-4 ${darkMode ? 'border-slate-700 bg-slate-800/40' : 'border-slate-200 bg-slate-50'}`}>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <select className="h-12 rounded-xl border px-3 bg-transparent text-sm" value={productoRecetaId} onChange={e => setProductoRecetaId(e.target.value)}>
                  <option value="">Producto final</option>
                  {productos.map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                </select>
                <Input className="h-12" placeholder="Nombre de receta" value={nombreReceta} onChange={e => setNombreReceta(e.target.value)} />
                <Button onClick={guardarReceta} className="h-12 bg-sky-600 hover:bg-sky-700 font-bold"><Save className="w-4 h-4 mr-2" />Guardar receta</Button>
              </div>
            </div>
            {lineasReceta.map((l, idx) => (
              <div key={idx} className={`grid grid-cols-1 md:grid-cols-4 gap-3 rounded-2xl border p-3 ${darkMode ? 'border-slate-700 bg-slate-800/30' : 'border-slate-200 bg-white'}`}>
                <select className="h-12 rounded-xl border px-3 bg-transparent text-sm" value={l.ingredientId} onChange={e => setLineasReceta(prev => prev.map((x, i) => i === idx ? { ...x, ingredientId: e.target.value } : x))}><option value="">Ingrediente</option>{ingredientes.map(i => <option key={i.id} value={i.id}>{i.nombre}</option>)}</select>
                <Input className="h-12" placeholder="Cantidad" value={l.cantidad} onChange={e => setLineasReceta(prev => prev.map((x, i) => i === idx ? { ...x, cantidad: e.target.value } : x))} />
                <Input className="h-12" placeholder="Unidad" value={l.unidad} onChange={e => setLineasReceta(prev => prev.map((x, i) => i === idx ? { ...x, unidad: e.target.value } : x))} />
                <Button variant="outline" className="h-12" onClick={() => setLineasReceta(prev => prev.filter((_, i) => i !== idx))}>Quitar</Button>
              </div>
            ))}
            <Button variant="outline" className="h-11" onClick={() => setLineasReceta(prev => [...prev, { ingredientId: '', cantidad: '', unidad: 'g' }])}><Plus className="w-4 h-4 mr-2" />Agregar línea</Button>

            <div className={`rounded-2xl border p-4 ${darkMode ? 'border-slate-700 bg-slate-800/30' : 'border-slate-200 bg-white'}`}>
              <h4 className="font-black text-sm mb-3">Recetas creadas</h4>
              <div className="space-y-2 text-sm">
                {recetaResumen.length === 0 ? <p className={`text-sm ${darkMode ? 'text-slate-500' : 'text-slate-400'}`}>Sin recetas aún</p> : recetaResumen.map(r => (
                  <div key={r.id} className={`rounded-xl border p-3 ${darkMode ? 'border-slate-700' : 'border-slate-200'}`}>
                    <p className="font-bold">{r.nombre}</p>
                    <p className={`text-xs mt-0.5 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>Producto: {(productos.find(p => p.id === r.productoId)?.nombre) || r.productoId}</p>
                    <ul className="list-disc pl-4 mt-1.5 space-y-0.5">
                      {r.insumos.map((ri: any) => <li key={ri.id} className="text-xs">{ri.nombreIngrediente}: {ri.cantidad} {ri.unidad}</li>)}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          </div>
        );

      // ── Mermas ────────────────────────────────────────────────────────────────
      case 'mermas':
        return (
          <div className="max-h-[540px] overflow-y-auto scrollbar-thin scrollbar-thumb-rose-200 pr-2">
            <div className="rounded-2xl border overflow-hidden">
              <table className="w-full text-sm">
                <thead className={`${darkMode ? 'bg-slate-800' : 'bg-slate-100'}`}>
                  <tr>
                    <th className="p-2.5 text-left font-bold">Fecha</th>
                    <th className="p-2.5 text-left font-bold">Ingrediente</th>
                    <th className="p-2.5 text-left font-bold">Cantidad</th>
                    <th className="p-2.5 text-left font-bold">Motivo</th>
                  </tr>
                </thead>
                <tbody>
                  {mermas.length === 0 ? (
                    <tr><td colSpan={4} className={`p-6 text-center text-sm ${darkMode ? 'text-slate-500' : 'text-slate-400'}`}>Sin mermas registradas</td></tr>
                  ) : mermas.map((m: any) => (
                    <tr key={m.id} className={`border-t ${darkMode ? 'border-slate-700 hover:bg-slate-800/50' : 'border-slate-100 hover:bg-slate-50'}`}>
                      <td className="p-2.5">{new Date(m.fecha).toLocaleString('es-CO')}</td>
                      <td className="p-2.5">{ingredientes.find(i => i.id === m.ingredientId)?.nombre || m.ingredientId}</td>
                      <td className="p-2.5">{m.cantidad} {m.unidad}</td>
                      <td className="p-2.5">{m.motivo || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );

      // ── Combos ────────────────────────────────────────────────────────────────
      case 'combos':
        return (
          <div className="max-h-[540px] overflow-y-auto scrollbar-thin scrollbar-thumb-amber-200 pr-2 space-y-4">
            <div className={`rounded-2xl border p-4 space-y-3 ${darkMode ? 'border-slate-700 bg-slate-800/40' : 'border-slate-200 bg-slate-50'}`}>
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-black text-sm">{comboEditando ? `Editando: ${comboEditando.nombre}` : 'Nuevo combo'}</h4>
                {comboEditando && (
                  <Button variant="outline" className="h-8 text-xs px-3" onClick={() => { setComboEditando(null); setComboForm({ nombre: '', codigo: '', keyword: '', precio: '' }); setLineasCombo([{ tipo: 'producto', refId: '', cantidad: '1', unidad: 'und' }]); }}>
                    Cancelar edición
                  </Button>
                )}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <Input className="h-12" placeholder="Nombre combo" value={comboForm.nombre} onChange={e => setComboForm(s => ({ ...s, nombre: e.target.value }))} />
                <Input className="h-12" placeholder="Código (ej: DESA01)" value={comboForm.codigo} onChange={e => setComboForm(s => ({ ...s, codigo: e.target.value }))} />
                <Input className="h-12" placeholder="Keyword (ej: desayuno)" value={comboForm.keyword} onChange={e => setComboForm(s => ({ ...s, keyword: e.target.value }))} />
                <Input className="h-12" placeholder="Precio" value={comboForm.precio} onChange={e => setComboForm(s => ({ ...s, precio: e.target.value }))} />
              </div>
            </div>

            <div className="space-y-2">
              {lineasCombo.map((l, idx) => (
                <div key={idx} className={`grid grid-cols-1 md:grid-cols-5 gap-3 rounded-2xl border p-3 ${darkMode ? 'border-slate-700 bg-slate-800/30' : 'border-slate-200 bg-white'}`}>
                  <select className="h-12 rounded-xl border px-3 bg-transparent text-sm" value={l.tipo} onChange={e => setLineasCombo(prev => prev.map((x, i) => i === idx ? { ...x, tipo: e.target.value as any, refId: '' } : x))}><option value="producto">Producto</option><option value="ingrediente">Ingrediente</option></select>
                  <select className="h-12 rounded-xl border px-3 bg-transparent text-sm" value={l.refId} onChange={e => setLineasCombo(prev => prev.map((x, i) => i === idx ? { ...x, refId: e.target.value } : x))}><option value="">Selecciona</option>{(l.tipo === 'producto' ? productos : ingredientes).map((x: any) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select>
                  <Input className="h-12" placeholder="Cantidad" value={l.cantidad} onChange={e => setLineasCombo(prev => prev.map((x, i) => i === idx ? { ...x, cantidad: e.target.value } : x))} />
                  <Input className="h-12" placeholder="Unidad" value={l.unidad} onChange={e => setLineasCombo(prev => prev.map((x, i) => i === idx ? { ...x, unidad: e.target.value } : x))} />
                  <Button variant="outline" className="h-12" onClick={() => setLineasCombo(prev => prev.filter((_, i) => i !== idx))}>Quitar</Button>
                </div>
              ))}
              <div className="flex gap-2">
                <Button variant="outline" className="h-12" onClick={() => setLineasCombo(prev => [...prev, { tipo: 'producto', refId: '', cantidad: '1', unidad: 'und' }])}><Plus className="w-4 h-4 mr-2" />Componente</Button>
                <Button className={`h-12 font-bold ${comboEditando ? 'bg-blue-600 hover:bg-blue-700' : 'bg-amber-600 hover:bg-amber-700'}`} onClick={guardarCombo}>
                  <Save className="w-4 h-4 mr-2" />{comboEditando ? 'Actualizar combo' : 'Guardar combo'}
                </Button>
              </div>
            </div>

            <div className={`rounded-2xl border p-4 ${darkMode ? 'border-slate-700 bg-slate-800/30' : 'border-slate-200 bg-white'}`}>
              <h4 className="font-black text-sm mb-3">Combos creados ({combos.length})</h4>
              <div className="space-y-2 text-sm">
                {combos.length === 0 ? <p className={`text-sm ${darkMode ? 'text-slate-500' : 'text-slate-400'}`}>Sin combos aún</p> : combos.map((c: any) => (
                  <div key={c.id} className={`rounded-xl border p-3 ${comboEditando?.id === c.id ? (darkMode ? 'border-blue-500/60 bg-blue-900/20' : 'border-blue-300 bg-blue-50') : (darkMode ? 'border-slate-700' : 'border-slate-200')}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <p className="font-bold truncate">{c.nombre} · <span className="text-emerald-600">${Number(c.precio || 0).toLocaleString('es-CO')}</span></p>
                        <p className={`text-xs mt-0.5 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>Código: {c.codigo || '-'} · Keyword: {c.keyword || '-'}</p>
                        <ul className="list-disc pl-4 mt-1.5 space-y-0.5">
                          {(c.componentes || []).map((cp: any, i: number) => <li key={`${c.id}-${i}`} className="text-xs">{cp.nombre} ({cp.tipo}) · {cp.cantidad} {cp.unidad || ''}</li>)}
                        </ul>
                      </div>
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        <button type="button" title="Editar combo" onClick={() => abrirEdicionCombo(c)}
                          className={`p-1.5 rounded-lg transition-colors ${darkMode ? 'text-blue-400 hover:bg-blue-900/40' : 'text-blue-600 hover:bg-blue-50'}`}>
                          <Edit className="w-4 h-4" />
                        </button>
                        <button type="button" title="Eliminar combo" onClick={() => eliminarCombo(c.id)}
                          className={`p-1.5 rounded-lg transition-colors ${darkMode ? 'text-rose-400 hover:bg-rose-900/40' : 'text-rose-600 hover:bg-rose-50'}`}>
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  // ── JSX principal ─────────────────────────────────────────────────────────────
  return (
    <div className={`h-full overflow-y-auto p-5 ${darkMode ? 'bg-transparent text-white' : 'bg-slate-50 text-slate-900'}`}>
      {/* Va directo sobre <body>: dentro de la sección animada un `fixed` queda
          recortado a la página en vez de cubrir toda la pantalla. */}
      {pantallaEstacionAbierta && getLinkedClienteId() && createPortal(
        <div
          data-theme={darkMode ? 'dark' : 'light'}
          style={{ colorScheme: darkMode ? 'dark' : 'light' }}
          className="fixed inset-0 z-[60] overflow-y-auto bg-slate-950"
        >
          <PantallaEstaciones
            clienteId={getLinkedClienteId()!}
            esAdmin={puedeAdministrarPanaderia}
            tienda={tiendaActivaId}
            onSalir={() => setPantallaEstacionAbierta(false)}
          />
        </div>,
        document.body,
      )}
      {ordenandoCategorias && (
        <OrdenarCategoriasModal
          categorias={categoriasPos}
          oscuro={darkMode}
          icono={(c) => renderIcon(c.icono, 'w-6 h-6')}
          onCerrar={() => setOrdenandoCategorias(false)}
          onGuardar={(ordenadas) => {
            guardarCategorias(ordenadas);
            setOrdenandoCategorias(false);
            toast.success('Orden de categorías guardado');
          }}
        />
      )}
      {planImportacion && createPortal(
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/50 p-4" onClick={() => !aplicandoImportacion && setPlanImportacion(null)}>
          <div className={`w-full max-w-lg rounded-3xl p-5 space-y-3 shadow-2xl max-h-[85vh] flex flex-col ${darkMode ? 'bg-slate-900 text-white border border-slate-700' : 'bg-white text-slate-900'}`} onClick={(e) => e.stopPropagation()}>
            <p className="text-xl font-black">Revisa antes de cargar</p>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-2xl bg-emerald-500/15 p-3"><p className="text-2xl font-black text-emerald-600">{planImportacion.nuevos}</p><p className="text-xs font-bold">Nuevos</p></div>
              <div className="rounded-2xl bg-sky-500/15 p-3"><p className="text-2xl font-black text-sky-600">{planImportacion.actualizados}</p><p className="text-xs font-bold">Actualizados</p></div>
              <div className="rounded-2xl bg-slate-500/15 p-3"><p className="text-2xl font-black">{planImportacion.sinCambios}</p><p className="text-xs font-bold">Sin cambios</p></div>
            </div>
            {planImportacion.categoriasNuevas.length > 0 && (
              <div className="overflow-y-auto">
                <p className={`text-xs font-bold uppercase tracking-wide mb-2 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>Categorías nuevas, con su color y emoji</p>
                <div className="flex flex-wrap gap-2">
                  {planImportacion.categoriasNuevas.map((nombre) => {
                    const c = planImportacion.categorias.find((x) => x.nombre === nombre);
                    return <span key={nombre} className="h-9 px-3 rounded-full text-sm font-bold text-[#fff] flex items-center gap-1.5" style={{ background: c?.color }}>{c && esEmoji(c.icono) ? c.icono : ''} {nombre}</span>;
                  })}
                </div>
              </div>
            )}
            {planImportacion.omitidas.length > 0 && (
              <p className="text-xs text-amber-600 font-semibold">{planImportacion.omitidas.length} fila(s) no se cargan: {planImportacion.omitidas.slice(0, 3).map((o) => `fila ${o.fila} (${o.motivo})`).join(', ')}{planImportacion.omitidas.length > 3 ? '…' : ''}</p>
            )}
            <div className="flex gap-2 pt-1">
              <Button variant="outline" className="h-12 flex-1 rounded-2xl" disabled={aplicandoImportacion} onClick={() => setPlanImportacion(null)}>Cancelar</Button>
              <Button className="h-12 flex-1 rounded-2xl bg-emerald-600 hover:bg-emerald-700 font-black text-[#fff]" disabled={aplicandoImportacion} onClick={() => void aplicarImportacion()}>
                {aplicandoImportacion ? 'Cargando…' : 'Cargar al menú'}
              </Button>
            </div>
          </div>
        </div>,
        document.body,
      )}
      {menuAcciones && createPortal(
        <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/50 p-4" onClick={() => setMenuAcciones(null)}>
          <div className={`w-full max-w-sm rounded-3xl p-4 space-y-2 shadow-2xl ${darkMode ? 'bg-slate-900 text-white border border-slate-700' : 'bg-white text-slate-900'}`} onClick={(e) => e.stopPropagation()}>
            <p className={`text-xs font-bold uppercase tracking-wide ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>{menuAcciones.tipo === 'categoria' ? 'Categoría' : 'Producto'}</p>
            <p className="text-xl font-black truncate pb-1">{menuAcciones.nombre}</p>
            <button onClick={editarDesdeMenu} className="w-full h-14 rounded-2xl bg-sky-600 text-[#fff] text-lg font-black flex items-center justify-center gap-2 active:scale-[0.98]">
              <Edit className="w-5 h-5" />Editar
            </button>
            <button onClick={eliminarDesdeMenu} className="w-full h-14 rounded-2xl bg-red-600 text-[#fff] text-lg font-black flex items-center justify-center gap-2 active:scale-[0.98]">
              <Trash2 className="w-5 h-5" />Eliminar
            </button>
            <button onClick={() => setMenuAcciones(null)} className={`w-full h-12 rounded-2xl text-base font-bold ${darkMode ? 'bg-slate-800 text-slate-200' : 'bg-slate-100 text-slate-700'}`}>
              Cancelar
            </button>
          </div>
        </div>,
        document.body,
      )}
      {mesaDividiendo && (
        <DividirCuentaModal
          mesaId={mesaDividiendo.id}
          mesaNombre={mesaDividiendo.nombre}
          items={(cuentasMesas[mesaDividiendo.id] || []).map((it) => ({ producto: { id: String(it.producto.id), nombre: it.producto.nombre, precio: Number(it.producto.precio) || 0 }, cantidad: Number(it.cantidad) || 0 }))}
          oscuro={darkMode}
          onCobrar={(persona, partes) => cobrarParteDeMesa(mesaDividiendo, persona, partes)}
          onCerrar={() => setMesaDividiendo(null)}
        />
      )}
      {modoFacil && (
        <ModoFacilAlimentos
          categorias={[...categoriasPos.map((c) => ({ id: c.id, nombre: c.nombre, color: c.color, icono: c.icono })), ...inventarioFacil.categorias]}
          productos={[...(productosPos as ProductoFacil[]), ...inventarioFacil.productos]}
          mesas={mesasVisibles}
          cuentaMostrador={cuentaLibre}
          cuentasMesas={cuentasMesas}
          mesaActiva={mesaSeleccionada}
          hayCocina={!!getLinkedClienteId()}
          icono={(k, clase) => renderIcon(k, clase)}
          onAgregar={(prod) => ajustarEnCuentaFacil(prod.id, 1)}
          onQuitarUno={(id) => ajustarEnCuentaFacil(id, -1)}
          onElegirMesa={(m) => setMesaSeleccionada(mesaPorId(m))}
          onPasarAMesa={(m) => { transferirCarritoAuxiliarAMesa(m.id, m.nombre); setMesaSeleccionada(mesaPorId(m)); }}
          onEnviarCocina={(m) => { const mesa = mesaPorId(m); if (mesa) void enviarMesaACocina(mesa); }}
          onCobrar={(m) => abrirMesaEnPOS(mesaPorId(m))}
          onDividir={(m) => { const mesa = mesaPorId(m); if (mesa) setMesaDividiendo(mesa); }}
          onSalir={() => cambiarModoFacil(false)}
          oscuro={darkMode}
        />
      )}
      {envioEstaciones && getLinkedClienteId() && (
        <DialogoEnvioEstaciones
          clienteId={getLinkedClienteId()!}
          mesa={envioEstaciones.mesa}
          items={envioEstaciones.items}
          estaciones={estacionesCaja.filter((e) => e.activa)}
          mesero={usuarioActual?.nombreCompleto || usuarioActual?.username}
          oscuro={darkMode}
          onCerrar={() => setEnvioEstaciones(null)}
          onEnviado={(enviados) => { marcarEnviado(envioEstaciones.mesa.id, enviados); setEnvioEstaciones(null); }}
        />
      )}
      <div className="max-w-5xl mx-auto space-y-4">

        {/* Header premium */}
        <div className={`rounded-3xl p-5 bg-gradient-to-r from-amber-600 via-orange-600 to-rose-600 shadow-2xl`}>
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-white/15 backdrop-blur-sm flex items-center justify-center shadow-lg flex-shrink-0">
                <Coffee className="w-7 h-7 text-white" />
              </div>
              <div>
                <h1 className="text-2xl font-black text-white tracking-tight">Alimentos y Bebidas</h1>
                <p className="text-white/70 text-sm">Gestiona tus categorias y productos desde aqui</p>
              </div>
            </div>
            <div className="flex items-center gap-3 flex-shrink-0">
              <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold ${moduloPanaderiaOncesActivo ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30' : 'bg-rose-500/20 text-rose-200 border border-rose-400/30'}`}>
                <span className={`w-2 h-2 rounded-full ${moduloPanaderiaOncesActivo ? 'bg-emerald-400' : 'bg-rose-400'}`} />
                {moduloPanaderiaOncesActivo ? 'Activo' : 'Inactivo'}
              </div>
              <button
                type="button"
                onClick={() => cambiarModoFacil(true)}
                className="h-12 px-5 rounded-2xl bg-white text-orange-700 text-base font-black shadow-lg flex items-center gap-2 active:scale-95"
                title="Pantalla completa con botones grandes"
              >
                <Maximize2 className="w-5 h-5" />Modo fácil
              </button>
            </div>
          </div>
        </div>

        {/* Secciones draggables */}
        <div className="space-y-3">
          {sectionOrder.map((id) => {
            const config = SECTION_CONFIG[id];
            return (
              <SectionShell
                key={id}
                id={id}
                label={config.label}
                icon={config.icon}
                gradient={config.gradient}
                isDragging={dragSectionId === id}
                isDragOver={dragOverSectionId === id}
                isCollapsed={!!collapsed[id]}
                onDragStart={(e) => handleSectionDragStart(e, id)}
                onDragOver={(e) => handleSectionDragOver(e, id)}
                onDrop={() => handleSectionDrop(id)}
                onDragEnd={handleSectionDragEnd}
                onArrastrar={(e) => arrastrarSeccion(e, id)}
                onToggle={() => toggleCollapse(id)}
                darkMode={darkMode}
              >
                {renderSectionContent(id)}
              </SectionShell>
            );
          })}
        </div>
      </div>

      {/* Modal de mesa */}
      {mesaSeleccionada && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className={`w-full max-w-2xl rounded-3xl border p-5 space-y-4 shadow-2xl ${darkMode ? 'border-slate-700 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-900'}`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center">
                  <Armchair className="w-5 h-5 text-white" />
                </div>
                <h3 className="text-lg font-black">Pedido · {mesaSeleccionada.nombre}</h3>
              </div>
              <Button variant="outline" onClick={cerrarModalMesa} className="h-9">Cerrar</Button>
            </div>

            {/* 🔎 Buscador de productos para la mesa */}
            <div className="space-y-2">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <input
                    ref={inputBusquedaMesa}
                    autoFocus
                    value={busquedaMesa}
                    onChange={(e) => setBusquedaMesa(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter' && resultadosMesa[0]) { e.preventDefault(); agregarItemMesa(resultadosMesa[0]); } }}
                    placeholder="Buscar producto: nombre, categoría o código…"
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                    className={`w-full h-14 pl-11 pr-11 rounded-2xl border-2 text-lg font-semibold outline-none focus:border-amber-500 ${darkMode ? 'bg-slate-950 border-slate-700 text-white placeholder:text-slate-500' : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400'}`}
                  />
                  {busquedaMesa && (
                    <button type="button" onClick={() => { setBusquedaMesa(''); inputBusquedaMesa.current?.focus(); }} className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-xl flex items-center justify-center text-slate-400" aria-label="Borrar búsqueda">✕</button>
                  )}
                </div>
                {/* Cantidad con botones grandes: se aplica al producto que se toque. */}
                <div className={`flex items-center rounded-2xl border-2 ${darkMode ? 'border-slate-700' : 'border-slate-300'}`}>
                  <button type="button" onClick={() => setCantidadMesa(String(Math.max(1, (Number(cantidadMesa) || 1) - 1)))} className="w-11 h-14 flex items-center justify-center" aria-label="Menos"><Minus className="w-5 h-5" /></button>
                  <span className="w-8 text-center text-lg font-black">{Math.max(1, Number(cantidadMesa) || 1)}</span>
                  <button type="button" onClick={() => setCantidadMesa(String((Number(cantidadMesa) || 1) + 1))} className="w-11 h-14 flex items-center justify-center" aria-label="Más"><Plus className="w-5 h-5" /></button>
                </div>
              </div>
              {busquedaMesa.trim() && (
                resultadosMesa.length === 0 ? (
                  <p className={`text-sm text-center py-3 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>No hay productos con «{busquedaMesa.trim()}»</p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-[38vh] overflow-y-auto pr-1">
                    {resultadosMesa.map((p: any) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => agregarItemMesa(p)}
                        className={`text-left rounded-2xl border-2 p-3 min-h-[72px] transition-all active:scale-[0.97] ${darkMode ? 'bg-slate-800 border-slate-700 hover:border-emerald-500' : 'bg-white border-slate-200 hover:border-emerald-500'}`}
                      >
                        <span className="block font-bold text-sm leading-tight line-clamp-2">{p.nombre}</span>
                        <span className="flex items-center justify-between gap-2 mt-1">
                          <span className={`text-xs truncate ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>{p.categoria || ''}</span>
                          <span className="text-sm font-black text-emerald-600 shrink-0">${Number(p.precio || 0).toLocaleString('es-CO')}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                )
              )}
            </div>

            {/* Combos rápidos en el modal */}
            {combos.length > 0 && (
              <div className={`rounded-2xl border p-3 space-y-2 ${darkMode ? 'border-amber-900/40 bg-amber-950/10' : 'border-amber-200 bg-amber-50'}`}>
                <p className="text-xs font-bold text-amber-700 flex items-center gap-1.5"><TrendingUp className="w-3.5 h-3.5" />Combos — toca para agregar</p>
                <div className="flex flex-wrap gap-2">
                  {combos.map((c: ComboOncesItem) => (
                    <button key={c.id} type="button" onClick={() => toqueRapidoCombo(c)}
                      className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold transition-all hover:scale-105 active:scale-95 ${darkMode ? 'border-amber-700/50 bg-amber-900/20 text-white hover:bg-amber-900/50' : 'border-amber-300 bg-white text-slate-800 hover:border-amber-500 hover:bg-amber-100'}`}>
                      <span className="font-black">{c.nombre}</span>
                      <span className="text-emerald-600 font-bold">${Number(c.precio || 0).toLocaleString('es-CO')}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="rounded-2xl border overflow-hidden">
              <table className="w-full text-sm">
                <thead className={`${darkMode ? 'bg-slate-800' : 'bg-slate-100'}`}>
                  <tr>
                    <th className="p-2.5 text-left font-bold">Producto</th>
                    <th className="p-2.5 text-left font-bold">Cant.</th>
                    <th className="p-2.5 text-left font-bold">Unitario</th>
                    <th className="p-2.5 text-left font-bold">Subtotal</th>
                    <th className="p-2.5 text-left font-bold">Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {(cuentasMesas[mesaSeleccionada.id] || []).length === 0 ? (
                    <tr><td colSpan={5} className="p-4 text-center text-sm text-slate-400">Sin productos en esta mesa</td></tr>
                  ) : (cuentasMesas[mesaSeleccionada.id] || []).map((it) => (
                    <tr key={it.producto.id} className={`border-t ${darkMode ? 'border-slate-700' : 'border-slate-100'}`}>
                      <td className="p-2.5">{it.producto.nombre}</td>
                      <td className="p-2.5">{it.cantidad}</td>
                      <td className="p-2.5">${Number(it.producto.precio || 0).toLocaleString('es-CO')}</td>
                      <td className="p-2.5 font-semibold">${(Number(it.producto.precio || 0) * Number(it.cantidad || 0)).toLocaleString('es-CO')}</td>
                      <td className="p-2.5"><Button variant="outline" className="h-8 text-xs px-3" onClick={() => quitarItemMesa(it.producto.id)}>Quitar</Button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <div>
                <p className="text-lg font-black">Total: <span className="text-emerald-600">${totalMesa(mesaSeleccionada.id).toLocaleString('es-CO')}</span></p>
                {cuentasImpresas[mesaSeleccionada.id] && (
                  <p className={`text-xs font-bold ${cuentasImpresas[mesaSeleccionada.id].total === totalMesa(mesaSeleccionada.id) ? 'text-amber-600' : 'text-red-500'}`}>
                    {cuentasImpresas[mesaSeleccionada.id].total === totalMesa(mesaSeleccionada.id)
                      ? `Cuenta impresa a las ${new Date(cuentasImpresas[mesaSeleccionada.id].fecha).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })} · pendiente de pago`
                      : 'La cuenta cambió después de imprimirla: reimprímela'}
                  </p>
                )}
              </div>
              <div className="flex gap-2">
                <Button variant="outline" className="h-11 font-bold px-6 border-orange-400 text-orange-600 hover:bg-orange-50" onClick={() => enviarMesaACocina(mesaSeleccionada)}>
                  <Flame className="w-4 h-4 mr-2" />Enviar a Cocina
                </Button>
                <Button variant="outline" className="h-11 font-bold px-5 border-sky-400 text-sky-600 hover:bg-sky-50" onClick={() => void imprimirCuentaMesa(mesaSeleccionada)}>
                  <Printer className="w-4 h-4 mr-2" />{cuentasImpresas[mesaSeleccionada.id] ? 'Reimprimir cuenta' : 'Imprimir cuenta'}
                </Button>
                <Button variant="outline" className="h-11 font-bold px-5 border-violet-400 text-violet-600 hover:bg-violet-50" onClick={() => setMesaDividiendo(mesaSeleccionada)} disabled={(cuentasMesas[mesaSeleccionada.id] || []).length === 0}>
                  <Users className="w-4 h-4 mr-2" />Dividir cuenta
                </Button>
                <Button className="h-11 bg-amber-600 hover:bg-amber-700 font-bold px-6" onClick={() => abrirMesaEnPOS(mesaSeleccionada)}>
                  Cobrar
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
