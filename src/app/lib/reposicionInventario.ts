/**
 * Qué reponer: cruza lo vendido en los últimos días con lo que queda y dice
 * cuánto dura cada producto y cuánto pedir. Cálculo puro; los datos los pone
 * la caja (catálogo y ventas del equipo) o la web (la nube).
 */
export interface ProductoReposicion {
  id: string;
  nombre: string;
  codigo?: string;
  categoria?: string;
  stock: number;
  costo?: number;
  /** Se vende por kilo: el pedido sugerido lleva decimales. */
  porPeso?: boolean;
}

export type EstadoReposicion = 'agotado' | 'por_agotarse' | 'suficiente' | 'sin_movimiento';

export const NOMBRE_ESTADO_REPOSICION: Record<EstadoReposicion, string> = {
  agotado: 'Agotado',
  por_agotarse: 'Por agotarse',
  suficiente: 'Suficiente',
  sin_movimiento: 'Sin ventas',
};

export interface FilaReposicion extends ProductoReposicion {
  vendido: number;
  /** Para cuántos días alcanza lo que queda, al ritmo de venta actual. */
  diasRestantes: number | null;
  sugerido: number;
  costoPedido: number;
  estado: EstadoReposicion;
}

/** Con menos días que estos se avisa que está por agotarse. */
const DIAS_ALERTA = 7;
const ORDEN: Record<EstadoReposicion, number> = { agotado: 0, por_agotarse: 1, suficiente: 2, sin_movimiento: 3 };

export function calcularReposicion(
  productos: ProductoReposicion[],
  vendidoPorProducto: Map<string, number>,
  opciones: { diasVentas: number; diasCubrir: number },
): FilaReposicion[] {
  return productos.flatMap((p): FilaReposicion[] => {
    const vendido = Math.max(0, vendidoPorProducto.get(p.id) || 0);
    const stock = Number(p.stock) || 0;
    // Ni hay ni se vende: no aporta nada al pedido.
    if (vendido === 0 && stock <= 0) return [];
    const porDia = vendido / Math.max(1, opciones.diasVentas);
    const diasRestantes = porDia > 0 ? Math.max(0, stock) / porDia : null;
    const falta = porDia * opciones.diasCubrir - Math.max(0, stock);
    // El redondeo a milésimas evita que 10,0000001 se vuelva 11.
    const limpio = Math.round(falta * 1000) / 1000;
    const sugerido = limpio <= 0 ? 0 : p.porPeso ? Math.ceil(limpio * 10) / 10 : Math.ceil(limpio);
    const estado: EstadoReposicion = vendido === 0 ? 'sin_movimiento'
      : stock <= 0 ? 'agotado'
        : diasRestantes! <= DIAS_ALERTA ? 'por_agotarse' : 'suficiente';
    return [{ ...p, stock, vendido, diasRestantes, sugerido, costoPedido: sugerido * (p.costo || 0), estado }];
  }).sort((a, b) => ORDEN[a.estado] - ORDEN[b.estado] || b.vendido - a.vendido || a.nombre.localeCompare(b.nombre, 'es'));
}
