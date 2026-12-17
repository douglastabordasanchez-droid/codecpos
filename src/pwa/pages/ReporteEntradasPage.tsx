/** Inventario › Reporte de entradas, en la web y el celular. */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import { ReporteEntradas } from '../../app/components/inventario/ReporteEntradas';
import { getSupabaseClient } from '../../app/lib/supabase/config';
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
  if (!empleado) return null;

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 pb-24">
      <div className="px-5 pt-6 pb-3 flex items-center gap-3">
        <button onClick={() => navigate('/inventario')} className="w-10 h-10 rounded-full bg-slate-800 flex items-center justify-center text-slate-200" aria-label="Volver">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="min-w-0">
          <h1 className="text-white text-xl font-black leading-tight">Reporte de entradas</h1>
          <p className="text-slate-400 text-xs">Qué entró al inventario, cuándo y quién lo ingresó.</p>
        </div>
      </div>
      <SucursalFiltro />
      <div className="px-5">
        <ReporteEntradas oscuro clienteId={empleado.cliente_id} tiendaId={esAdmin ? sucursal?.id : (empleado.tienda_id || 'tienda_principal')}
          nombreTienda={(id) => tiendas.get(id) || (id === 'tienda_principal' ? 'Principal' : id)} />
      </div>
    </div>
  );
}
