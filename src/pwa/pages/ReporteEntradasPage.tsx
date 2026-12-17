/** Inventario › Reportes (entradas y qué reponer), en la web y el celular. */
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import { ReportesInventario } from '../../app/components/inventario/ReportesInventario';
import { obtenerInventarioUniversal, productoEnSede } from '../../app/lib/inventarioSede';
import { getSupabaseClient } from '../../app/lib/supabase/config';
import { useTheme } from '../contexts/ThemeContext';
import { traerTodo } from '../lib/nubeConsultas';
import { usePwaAuth } from '../contexts/PwaAuthContext';
import { SucursalFiltro } from '../components/SucursalFiltro';
import { getSucursalActiva, suscribirSucursalActiva } from '../lib/sucursalActiva';

export default function ReporteEntradasPage() {
  const navigate = useNavigate();
  const { empleado } = usePwaAuth();
  const esAdmin = !!empleado && ['admin', 'super_usuario'].includes(empleado.rol);
  const [sucursal, setSucursal] = useState(getSucursalActiva());
  const [tiendas, setTiendas] = useState<Map<string, string>>(new Map());
  useEffect(() => suscribirSucursalActiva(() => setSucursal(getSucursalActiva())), []);
  useEffect(() => {
    if (!empleado) return;
    void getSupabaseClient()?.from('tiendas').select('local_id, nombre').eq('cliente_id', empleado.cliente_id)
      .then(({ data }) => setTiendas(new Map((data || []).map((t: any) => [t.local_id, t.nombre]))));
  }, [empleado?.cliente_id]);
  const { tema } = useTheme();
  const clienteId = empleado?.cliente_id;
  const sede = esAdmin ? sucursal?.id : (empleado?.tienda_id || 'tienda_principal');

  const cargarReposicion = useCallback(async (desde: Date) => {
    const client = getSupabaseClient();
    if (!client || !clienteId) throw new Error('No hay conexión con la nube');
    const enOtraSede = !!sede && sede !== 'tienda_principal';
    const [filas, stockSedes, ventas, universal] = await Promise.all([
      traerTodo<any>((a, b) => client.from('productos').select('id, nombre, codigo_barras, categoria, stock, costo, tipo_producto, unidad, tienda_id')
        .eq('cliente_id', clienteId).eq('activo', true).order('id').range(a, b)),
      // Una sede toma su propio stock; con «todas» se suma el de cada una al de la principal.
      sede === 'tienda_principal' ? Promise.resolve([]) : traerTodo<any>((a, b) => {
        let q = client.from('tiendas_stock').select('producto_id, cantidad, tienda_id').eq('cliente_id', clienteId).neq('tienda_id', 'tienda_principal');
        if (enOtraSede) q = q.eq('tienda_id', sede);
        return q.order('producto_id').order('tienda_id').range(a, b);
      }),
      traerTodo<any>((a, b) => {
        let q = client.from('ventas').select('id').eq('cliente_id', clienteId).eq('estado', 'completada').gte('created_at', desde.toISOString());
        if (enOtraSede) q = q.eq('tienda_id', sede);
        else if (sede) q = q.or('tienda_id.is.null,tienda_id.eq.tienda_principal');
        return q.order('id').range(a, b);
      }),
      obtenerInventarioUniversal(clienteId).catch(() => false),
    ]);
    const stockSede = new Map<string, number>();
    for (const s of stockSedes) stockSede.set(s.producto_id, (stockSede.get(s.producto_id) || 0) + (Number(s.cantidad) || 0));

    // De a 150 ventas: la lista viaja en la dirección y una más larga no cabe.
    const grupos: string[][] = [];
    for (let i = 0; i < ventas.length; i += 150) grupos.push(ventas.slice(i, i + 150).map((v) => v.id));
    const items: any[] = [];
    for (const grupo of grupos) {
      items.push(...await traerTodo<any>((a, b) => client.from('venta_items').select('id, producto_id, nombre, cantidad').in('venta_id', grupo).order('id').range(a, b)));
    }
    return {
      productos: filas.filter((p) => p.tipo_producto !== 'servicio' && (!sede || productoEnSede(p.tienda_id, sede, universal))).map((p) => ({
        id: p.id, nombre: p.nombre, codigo: p.codigo_barras || undefined, categoria: p.categoria || undefined, costo: Number(p.costo) || 0,
        stock: (enOtraSede ? 0 : Number(p.stock) || 0) + (stockSede.get(p.id) || 0),
        porPeso: p.tipo_producto === 'granel' || ['kg', 'kilo', 'kilogramo'].includes(String(p.unidad || '').toLowerCase()),
      })),
      ventas: items.map((i) => ({ productoId: i.producto_id, nombre: i.nombre, cantidad: Number(i.cantidad) || 0 })),
    };
  }, [clienteId, sede]);

  if (!empleado) return null;

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 pb-24">
      <div className="px-5 pt-6 pb-3 flex items-center gap-3">
        <button onClick={() => navigate('/inventario')} className="w-10 h-10 rounded-full bg-slate-800 flex items-center justify-center text-slate-200" aria-label="Volver">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="min-w-0">
          <h1 className="text-white text-xl font-black leading-tight">Reportes de inventario</h1>
          <p className="text-slate-400 text-xs">Qué entró, cuándo y quién lo ingresó, y qué falta reponer.</p>
        </div>
      </div>
      <SucursalFiltro />
      <div className="px-5">
        <ReportesInventario oscuro={tema === 'dark'} clienteId={empleado.cliente_id} tiendaId={sede} cargarReposicion={cargarReposicion}
          nombreTienda={(id) => tiendas.get(id) || (id === 'tienda_principal' ? 'Principal' : id)} />
      </div>
    </div>
  );
}
