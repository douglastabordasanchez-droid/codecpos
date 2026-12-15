export interface TipoNegocio {
  id: string;
  nombre: string;
  /** Nombre del icono de lucide-react que representa este tipo de negocio */
  icono: string;
  categorias: string[];
  atributosEspeciales: string[];
  iva?: {
    sugerencia: 'exento' | 'normal' | 'reducido' | 'mixto';
    productos_exentos?: string[];
  };
}

export const TIPOS_NEGOCIO: Record<string, TipoNegocio> = {
  minimercado: {
    id: 'minimercado',
    nombre: 'Minimercado / Tienda de Barrio',
    icono: 'Store',
    categorias: [
      'Abarrotes',
      'Lácteos',
      'Carnes y Pescados',
      'Frutas y Verduras',
      'Panadería',
      'Bebidas',
      'Aseo Hogar',
      'Aseo Personal',
      'Snacks y Dulces',
      'Enlatados',
      'Granos y Cereales',
      'Condimentos',
      'Huevos',
      'Embutidos',
    ],
    atributosEspeciales: ['peso', 'fechaVencimiento', 'lote'],
    iva: {
      sugerencia: 'exento',
      productos_exentos: ['pan', 'leche', 'huevos', 'carne', 'frutas', 'verduras'],
    },
  },

  ropa: {
    id: 'ropa',
    nombre: 'Tienda de Ropa',
    icono: 'Shirt',
    categorias: [
      'Camisas',
      'Pantalones',
      'Vestidos',
      'Faldas',
      'Ropa Interior',
      'Ropa Deportiva',
      'Zapatos',
      'Accesorios',
      'Ropa de Bebé',
      'Ropa de Niños',
      'Ropa de Hombre',
      'Ropa de Mujer',
      'Chaquetas',
      'Trajes de Baño',
    ],
    atributosEspeciales: ['talla', 'color', 'material', 'marca'],
    iva: {
      sugerencia: 'normal',
    },
  },

  drogueria: {
    id: 'drogueria',
    nombre: 'Droguería / Farmacia',
    icono: 'Pill',
    categorias: [
      'Antibióticos',
      'Analgésicos',
      'Antiinflamatorios',
      'Vitaminas y Suplementos',
      'Medicamentos de Venta Libre',
      'Cuidado Personal',
      'Insumos Médicos',
      'Productos Naturales',
      'Cuidado del Bebé',
      'Primeros Auxilios',
      'Antiácidos',
      'Antigripales',
      'Medicamentos Genéricos',
      'Dermocosméticos',
    ],
    atributosEspeciales: ['fechaVencimiento', 'lote', 'registroInvima', 'principioActivo'],
    iva: {
      sugerencia: 'exento',
      productos_exentos: ['medicamentos', 'antibióticos', 'vitaminas'],
    },
  },

  ferreteria: {
    id: 'ferreteria',
    nombre: 'Ferretería',
    icono: 'Hammer',
    categorias: [
      'Herramientas Manuales',
      'Herramientas Eléctricas',
      'Plomería',
      'Eléctricos',
      'Pinturas y Acabados',
      'Materiales de Construcción',
      'Tornillería',
      'Candados y Cerrajería',
      'Jardinería',
      'Adhesivos y Selladores',
      'Tuberías y Accesorios',
      'Iluminación',
      'Cables y Conectores',
      'Seguridad Industrial',
    ],
    atributosEspeciales: ['marca', 'garantia', 'medida', 'material'],
    iva: {
      sugerencia: 'normal',
    },
  },

  papeleria: {
    id: 'papeleria',
    nombre: 'Papelería',
    icono: 'Pencil',
    categorias: [
      'Cuadernos y Libretas',
      'Útiles Escolares',
      'Papelería Corporativa',
      'Archivadores y Carpetas',
      'Artículos de Oficina',
      'Tintas y Toners',
      'Arte y Manualidades',
      'Impresión',
      'Mochilas y Bolsos',
      'Calculadoras',
      'Marcadores y Resaltadores',
      'Pegamentos y Cintas',
      'Tijeras y Cortapapeles',
      'Tecnología',
    ],
    atributosEspeciales: ['marca', 'tamaño', 'color'],
    iva: {
      sugerencia: 'normal',
    },
  },

  panaderia: {
    id: 'panaderia',
    nombre: 'Panadería / Pastelería',
    icono: 'ChefHat',
    categorias: [
      'Pan Artesanal',
      'Pan Dulce',
      'Tortas y Pasteles',
      'Galletas',
      'Postres',
      'Productos Salados',
      'Pan Integral',
      'Pan Sin Gluten',
      'Croissants y Hojaldres',
      'Empanadas',
      'Cupcakes',
      'Pan de Masa Madre',
      'Brownies y Ponqués',
      'Productos Congelados',
    ],
    atributosEspeciales: ['fechaVencimiento', 'fechaElaboracion', 'ingredientes'],
    iva: {
      sugerencia: 'exento',
    },
  },

  carniceria: {
    id: 'carniceria',
    nombre: 'Carnicería',
    icono: 'Scissors',
    categorias: [
      'Res',
      'Cerdo',
      'Pollo',
      'Pescado',
      'Embutidos',
      'Vísceras',
      'Carnes Premium',
      'Cortes Especiales',
      'Carnes Maduradas',
      'Productos del Mar',
      'Cordero',
      'Carnes Procesadas',
      'Productos Congelados',
      'Orgánicos',
    ],
    atributosEspeciales: ['peso', 'fechaVencimiento', 'corte', 'origen'],
    iva: {
      sugerencia: 'exento',
    },
  },

  salsamentaria: {
    id: 'salsamentaria',
    nombre: 'Salsamentaria / Avícola',
    icono: 'Drumstick',
    categorias: [
      'Pollo',
      'Huevos',
      'Quesos',
      'Lácteos',
      'Arepas',
      'Carnes frías',
      'Embutidos',
      'Cerdo',
      'Res',
      'Congelados',
      'Salsas y aderezos',
      'Panadería',
      'Bebidas',
      'Abarrotes',
      'Desechables',
    ],
    atributosEspeciales: ['peso', 'fechaVencimiento', 'lote'],
    iva: {
      sugerencia: 'mixto',
      // Pollo, huevos, queso fresco, arepas y carnes van sin IVA; embutidos,
      // salsas y bebidas suelen llevarlo.
      productos_exentos: ['pollo', 'huevo', 'queso', 'lacteo', 'arepa', 'cerdo', 'res', 'carne'],
    },
  },

  restaurante: {
    id: 'restaurante',
    nombre: 'Restaurante / Comidas Rápidas',
    icono: 'UtensilsCrossed',
    categorias: [
      'Entradas',
      'Platos Fuertes',
      'Sopas y Caldos',
      'Ensaladas',
      'Hamburguesas',
      'Pizzas',
      'Bebidas',
      'Postres',
      'Combos',
      'Comida Rápida',
      'Comida Típica',
      'Vegetariano',
      'Infantil',
      'Extras',
    ],
    atributosEspeciales: ['ingredientes', 'porcion', 'tiempoPreparacion'],
    iva: {
      sugerencia: 'normal',
    },
  },

  licores: {
    id: 'licores',
    nombre: 'Licorería',
    icono: 'Wine',
    categorias: [
      'Cervezas',
      'Vinos',
      'Whisky',
      'Aguardiente',
      'Ron',
      'Vodka',
      'Tequila',
      'Licores',
      'Cócteles',
      'Bebidas sin Alcohol',
      'Vinos Importados',
      'Licores Artesanales',
      'Champagne y Espumosos',
      'Snacks',
    ],
    atributosEspeciales: ['graduacionAlcoholica', 'origen', 'añejamiento', 'marca'],
    iva: {
      sugerencia: 'normal',
    },
  },

  tecnologia: {
    id: 'tecnologia',
    nombre: 'Tienda de Tecnología',
    icono: 'Laptop',
    categorias: [
      'Celulares y Tablets',
      'Computadores',
      'Accesorios',
      'Audio y Video',
      'Gaming',
      'Smart Home',
      'Wearables',
      'Cámaras',
      'Almacenamiento',
      'Redes y Conectividad',
      'Componentes',
      'Periféricos',
      'Software',
      'Impresoras',
      'Escáneres',
      'Tintas y tóneres',
      'Cables y cargadores',
      'Repuestos',
    ],
    atributosEspeciales: ['marca', 'modelo', 'garantia', 'serial'],
    iva: {
      sugerencia: 'normal',
    },
  },

  belleza: {
    id: 'belleza',
    nombre: 'Productos de Belleza',
    icono: 'Sparkles',
    categorias: [
      'Maquillaje',
      'Cuidado de la Piel',
      'Cuidado del Cabello',
      'Perfumes',
      'Uñas',
      'Cuidado Facial',
      'Cuidado Corporal',
      'Higiene Personal',
      'Tratamientos Capilares',
      'Accesorios de Belleza',
      'Productos Naturales',
      'Productos para Hombre',
      'Productos para Bebés',
      'Dermocosméticos',
    ],
    atributosEspeciales: ['marca', 'tono', 'fechaVencimiento', 'registroInvima'],
    iva: {
      sugerencia: 'normal',
    },
  },

  veterinaria: {
    id: 'veterinaria',
    nombre: 'Veterinaria / Mascotas',
    icono: 'PawPrint',
    categorias: [
      'Alimentos para Perros',
      'Alimentos para Gatos',
      'Medicamentos Veterinarios',
      'Accesorios para Mascotas',
      'Juguetes',
      'Higiene y Cuidado',
      'Suplementos',
      'Snacks y Premios',
      'Camas y Transportadoras',
      'Collares y Correas',
      'Otros Animales',
      'Antipulgas y Garrapatas',
      'Areneros',
      'Peceras y Acuarios',
    ],
    atributosEspeciales: ['fechaVencimiento', 'especieAnimal', 'edadRecomendada'],
    iva: {
      sugerencia: 'normal',
    },
  },

  jugueteria: {
    id: 'jugueteria',
    nombre: 'Juguetería',
    icono: 'Star',
    categorias: [
      'Juguetes para Bebés',
      'Muñecas y Figuras de Acción',
      'Juegos de Mesa',
      'Juguetes Educativos',
      'Construcción y Bloques',
      'Vehículos y Control Remoto',
      'Peluches',
      'Juegos al Aire Libre',
      'Arte y Manualidades',
      'Electrónicos',
      'Disfraces',
      'Coleccionables',
      'Rompecabezas',
      'Instrumentos Musicales',
    ],
    atributosEspeciales: ['edadRecomendada', 'marca', 'material'],
    iva: {
      sugerencia: 'normal',
    },
  },

  deportes: {
    id: 'deportes',
    nombre: 'Artículos Deportivos',
    icono: 'Trophy',
    categorias: [
      'Fútbol',
      'Basketball',
      'Tenis',
      'Gimnasio y Fitness',
      'Ciclismo',
      'Natación',
      'Running',
      'Artes Marciales',
      'Camping y Outdoor',
      'Yoga y Pilates',
      'Patinaje',
      'Deportes Extremos',
      'Suplementos Deportivos',
      'Ropa Deportiva',
    ],
    atributosEspeciales: ['marca', 'talla', 'material', 'deporte'],
    iva: {
      sugerencia: 'normal',
    },
  },

  libreria: {
    id: 'libreria',
    nombre: 'Librería',
    icono: 'BookOpen',
    categorias: [
      'Ficción',
      'No Ficción',
      'Infantil y Juvenil',
      'Educación',
      'Autoayuda',
      'Novelas',
      'Cómics y Manga',
      'Ciencia y Tecnología',
      'Historia',
      'Arte y Fotografía',
      'Religión y Espiritualidad',
      'Cocina',
      'Bestsellers',
      'Libros Usados',
    ],
    atributosEspeciales: ['autor', 'editorial', 'isbn', 'idioma'],
    iva: {
      sugerencia: 'exento',
    },
  },
};

export const CATEGORIAS_MINIMERCADO = TIPOS_NEGOCIO.minimercado.categorias;

/**
 * Obtener categorías según el tipo de negocio
 */
/** Categorías que sirven en casi cualquier negocio (una panadería también vende gaseosa y yogur). */
export const CATEGORIAS_GENERALES = [
  'Bebidas', 'Gaseosas', 'Jugos', 'Agua', 'Bebidas calientes', 'Lácteos', 'Leches', 'Yogures', 'Quesos',
  'Snacks y paquetes', 'Dulces y chocolates', 'Galletas', 'Abarrotes', 'Granos', 'Enlatados', 'Embutidos',
  'Huevos', 'Frutas y verduras', 'Panadería', 'Repostería', 'Congelados', 'Aseo', 'Cuidado personal', 'Otros',
];

/** Categorías que ya usan los productos de este equipo (las que el negocio creó). */
function categoriasEnUso(): string[] {
  try {
    const lista = JSON.parse(localStorage.getItem('pos-productos') || '[]');
    return (Array.isArray(lista) ? lista : []).map((p: { categoria?: string }) => String(p?.categoria || '').trim()).filter(Boolean);
  } catch {
    return [];
  }
}

/**
 * Lista para crear o editar un producto: las del tipo de negocio + las generales + las que
 * ya usa el negocio + la actual del producto (que nunca desaparece). Sin repetidas y en orden.
 */
export function categoriasParaProducto(tipoNegocio: string, categoriaActual?: string): string[] {
  const vistas = new Map<string, string>();
  const sumar = (c?: string) => {
    const limpio = String(c || '').trim();
    if (!limpio) return;
    const clave = limpio.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
    if (!vistas.has(clave)) vistas.set(clave, limpio);
  };
  sumar(categoriaActual);
  obtenerCategoriasPorTipo(tipoNegocio).forEach(sumar);
  CATEGORIAS_GENERALES.forEach(sumar);
  categoriasEnUso().forEach(sumar);
  return [...vistas.values()].sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }));
}

/** Todas las categorías de todos los tipos de negocio y las generales, sin repetidas y en orden. */
export function categoriasDeTodosLosNegocios(): string[] {
  const vistas = new Map<string, string>();
  const sumar = (c?: string) => {
    const limpio = String(c || '').trim();
    if (!limpio) return;
    const clave = limpio.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
    if (!vistas.has(clave)) vistas.set(clave, limpio);
  };
  Object.values(TIPOS_NEGOCIO).forEach((t) => (t.categorias || []).forEach(sumar));
  CATEGORIAS_GENERALES.forEach(sumar);
  return [...vistas.values()].sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }));
}

export function obtenerCategoriasPorTipo(tipoNegocio: string): string[] {
  return TIPOS_NEGOCIO[tipoNegocio]?.categorias || CATEGORIAS_MINIMERCADO;
}

/**
 * Obtener atributos especiales según el tipo de negocio
 */
export function obtenerAtributosPorTipo(tipoNegocio: string): string[] {
  return TIPOS_NEGOCIO[tipoNegocio]?.atributosEspeciales || [];
}

/**
 * Obtener sugerencia de IVA según el tipo de negocio y categoría
 */
export function obtenerSugerenciaIVA(tipoNegocio: string, categoria?: string): boolean {
  const tipo = TIPOS_NEGOCIO[tipoNegocio];
  if (!tipo?.iva) return false;
  
  if (tipo.iva.sugerencia === 'exento') return false;
  if (tipo.iva.sugerencia === 'normal') return true;
  
  // Verificar si la categoría está en productos exentos
  if (tipo.iva.productos_exentos && categoria) {
    const categoriaLower = categoria.toLowerCase();
    return !tipo.iva.productos_exentos.some(p => categoriaLower.includes(p));
  }
  
  return false;
}

const sinTildes = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/**
 * Convierte cualquier forma del tipo de negocio al código del catálogo:
 * "Tienda de Ropa" → "ropa", "Juguetería" → "jugueteria", "retail" → "minimercado".
 * Igual que normalizar_tipo_negocio() en la base de datos (migración 0106).
 */
export function normalizarTipoNegocio(valor?: string | null): string {
  const v = sinTildes(String(valor || ''));
  if (!v) return 'minimercado';
  if (TIPOS_NEGOCIO[v]) return v;
  const porNombre = Object.values(TIPOS_NEGOCIO).find((t) => sinTildes(t.nombre) === v || sinTildes(t.nombre).split(' / ').includes(v));
  if (porNombre) return porNombre.id;
  const alias: Record<string, string> = {
    retail: 'minimercado', farmacia: 'drogueria', tienda_ropa: 'ropa', miscelanea: 'minimercado', deposito: 'ferreteria',
    servicios: 'minimercado', otros: 'minimercado', licoreria: 'licores', 'tienda de barrio': 'minimercado',
    salsamentaria: 'salsamentaria', avicola: 'salsamentaria', 'salsamentaria avicola': 'salsamentaria', 'avicola y salsamentaria': 'salsamentaria',
  };
  return alias[v] || v;
}

/**
 * Negocios que atienden mesas con meseros (panadería, restaurante / comidas
 * rápidas): en ellos el inicio muestra el filtro por mesero.
 */
const TIPOS_CON_MESEROS = new Set(['panaderia', 'restaurante']);
export function negocioConMeseros(tipo?: string | null): boolean {
  return TIPOS_CON_MESEROS.has(normalizarTipoNegocio(tipo));
}
