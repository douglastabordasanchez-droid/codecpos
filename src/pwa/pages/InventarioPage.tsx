import { useEffect, useState } from 'react';
import { obtenerInventarioUniversal, productoEnSede } from '../../app/lib/inventarioSede';
import { useNavigate } from 'react-router';
import { Plus, Search, Package, Upload, PackagePlus, ClipboardList } from 'lucide-react';
import { Input } from '../../app/components/ui/input';
import { Button } from '../../app/components/ui/button';
import { getSupabaseClient } from '../../app/lib/supabase/config';
import { usePwaAuth } from '../contexts/PwaAuthContext';
import { soloAgregar } from '../lib/restriccionesEmpleado';
import { getSucursalActiva, suscribirSucursalActiva } from '../lib/sucursalActiva';
import { SucursalFiltro } from '../components/SucursalFiltro';

interface ProductoFila {
  id: string;
  nombre: string;
  categoria: string | null;
  precio_venta: number;
  stock: number;
  stock_minimo: number | null;
  foto_url: string | null;
  activo: boolean;
}

export default function InventarioPage() {
  const navigate = useNavigate();
  const { empleado } = usePwaAuth();
  const [productos, setProductos] = useState<ProductoFila[]>([]);
  const [busqueda, setBusqueda] = useState('');
  const [cargando, setCargando] = useState(true);

  // 🏪 Misma sucursal efectiva que Vender/Alimentos y Bebidas — ver sucursalActiva.ts.
  const esAdmin = !!empleado && ['admin', 'super_usuario'].includes(empleado.rol);
  const [sucursalActiva, setSucursalActivaLocal] = useState(getSucursalActiva());
  useEffect(() => suscribirSucursalActiva(() => setSucursalActivaLocal(getSucursalActiva())), []);
  const tiendaEfectiva = esAdmin ? (sucursalActiva?.id ?? null) : (empleado?.tienda_id ?? null);

  const cargar = async () => {
    if (!empleado) return;
    setCargando(true);
    const client = getSupabaseClient();
    // El servidor entrega máximo 1.000 filas por consulta: se piden por páginas para que
    // un negocio con miles de referencias vea todo su inventario (antes se cortaba en 1.000).
    let filas: ProductoFila[] = [];
    for (let desde = 0; ; desde += 1000) {
      const { data } = await client!
        .from('productos')
        .select('id, nombre, categoria, precio_venta, stock, stock_minimo, foto_url, activo, tienda_id')
        .eq('cliente_id', empleado.cliente_id)
        .order('nombre')
        .order('id')
        .range(desde, desde + 999);
      filas = filas.concat((data as ProductoFila[]) || []);
      if (!data || data.length < 1000) break;
    }

    // Inventario independiente: la sede elegida ve solo sus productos (vacía si no tiene).
    const universal = await obtenerInventarioUniversal(empleado.cliente_id).catch(() => false);
    filas = filas.filter((p: any) => productoEnSede(p.tienda_id, tiendaEfectiva, universal));

    // 🏪 Multi-Tienda: mostrar el stock de la sucursal activa (tiendas_stock),
    // no siempre el de Tienda Principal (productos.stock) — mismo criterio
    // que VenderPage.tsx.
    if (tiendaEfectiva && tiendaEfectiva !== 'tienda_principal') {
      const stockTienda: Array<{ producto_id: string; cantidad: number }> = [];
      for (let desde = 0; ; desde += 1000) {
        const { data } = await client!
          .from('tiendas_stock')
          .select('producto_id, cantidad')
          .eq('cliente_id', empleado.cliente_id)
          .eq('tienda_id', tiendaEfectiva)
          .order('producto_id')
          .range(desde, desde + 999);
        stockTienda.push(...((data as any[]) || []));
        if (!data || data.length < 1000) break;
      }
      const stockPorProducto = new Map((stockTienda || []).map((s: any) => [s.producto_id, Number(s.cantidad) || 0]));
      filas = filas.map((p) => ({ ...p, stock: stockPorProducto.get(p.id) ?? 0 }));
    }

    setProductos(filas);
    setCargando(false);
  };

  useEffect(() => {
    cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empleado?.cliente_id, tiendaEfectiva]);

  const filtrados = productos.filter((p) =>
    p.nombre.toLowerCase().includes(busqueda.toLowerCase()) ||
    (p.categoria || '').toLowerCase().includes(busqueda.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 pb-24">
      <div className="px-5 pt-8 pb-4 flex items-center justify-between">
        <div>
          <h1 className="text-white text-xl font-black">Inventario</h1>
          <p className="text-slate-400 text-sm">{productos.length} productos</p>
        </div>
        <div className="flex items-center gap-2">
        {!soloAgregar(empleado) && (
          <button
            onClick={() => navigate('/inventario/entrada')}
            className="h-11 px-3 rounded-full bg-emerald-600 text-[#fff] text-sm font-bold inline-flex items-center gap-1.5"
            title="Sumar al inventario lo que llegó del proveedor"
          >
            <PackagePlus className="w-4 h-4" /> Entrada
          </button>
        )}
        {esAdmin && (
          <button
            onClick={() => navigate('/inventario/importar')}
            className="h-11 px-3 rounded-full bg-slate-800 border border-slate-700 hover:bg-slate-700 text-slate-200 text-sm font-semibold inline-flex items-center gap-1.5"
            title="Cargar muchos productos con una plantilla de Excel"
          >
            <Upload className="w-4 h-4" /> Importar
          </button>
        )}
        <Button
          onClick={() => navigate('/inventario/nuevo')}
          size="icon"
          className="h-11 w-11 rounded-full bg-gradient-to-r from-amber-500 to-orange-600 shadow-lg shadow-orange-500/20"
        >
          <Plus className="w-5 h-5" />
        </Button>
        </div>
      </div>

      {!soloAgregar(empleado) && (
        <div className="px-5 mb-3">
          <button
            onClick={() => navigate('/inventario/reporte')}
            className="w-full h-11 px-4 rounded-2xl bg-slate-900/70 border border-slate-800 text-slate-200 text-sm font-semibold inline-flex items-center justify-center gap-2"
          >
            <ClipboardList className="w-4 h-4 text-teal-400" /> Reportes: entradas por fecha y qué reponer
          </button>
        </div>
      )}

      <SucursalFiltro />

      <div className="px-5 mb-4 relative">
        <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
        <Input
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar producto o categoría..."
          className="h-11 pl-9 bg-slate-900/70 border-slate-800 text-white"
        />
      </div>

      <div className="px-5 space-y-2">
        {cargando && <p className="text-slate-500 text-sm text-center py-8">Cargando...</p>}

        {!cargando && filtrados.length === 0 && (
          <p className="text-slate-500 text-sm text-center py-8">Sin productos todavía</p>
        )}

        {filtrados.map((p) => {
          const stockBajo = p.stock_minimo != null && p.stock <= p.stock_minimo;
          return (
            <button
              key={p.id}
              onClick={() => { if (!soloAgregar(empleado)) navigate(`/inventario/${p.id}`); }}
              className="w-full flex items-center gap-3 bg-slate-900/70 backdrop-blur border border-slate-800 rounded-xl p-3 text-left shadow-sm"
            >
              <div className="w-11 h-11 rounded-lg bg-slate-800 flex items-center justify-center overflow-hidden shrink-0">
                {p.foto_url ? (
                  <img src={p.foto_url} alt="" className="w-full h-full object-cover" />
                ) : (
                  <Package className="w-5 h-5 text-amber-400" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-white font-semibold text-sm truncate">{p.nombre}</p>
                <p className="text-slate-400 text-xs">{p.categoria || 'Sin categoría'}</p>
              </div>
              <div className="text-right">
                <p className="text-white font-bold text-sm">${p.precio_venta.toLocaleString('es-CO')}</p>
                <p className={`text-xs ${stockBajo ? 'text-red-400 font-bold' : 'text-slate-500'}`}>
                  Stock: {p.stock}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
