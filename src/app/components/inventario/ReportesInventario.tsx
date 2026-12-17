/** Inventario › Reportes: entradas por fecha y qué reponer. */
import { useState } from 'react';
import { ClipboardList, ShoppingCart } from 'lucide-react';
import { ReporteEntradas } from './ReporteEntradas';
import { ReporteReposicion, type DatosReposicion } from './ReporteReposicion';

interface Props {
  oscuro: boolean;
  clienteId?: string | null;
  tiendaId?: string | null;
  nombreTienda?: (id: string) => string;
  cargarReposicion: (desde: Date) => Promise<DatosReposicion>;
}

export function ReportesInventario({ cargarReposicion, ...entradas }: Props) {
  const [vista, setVista] = useState<'entradas' | 'reponer'>('entradas');
  const { oscuro } = entradas;
  return (
    <div className="space-y-4">
      <div className={`grid grid-cols-2 gap-1 p-1 rounded-2xl max-w-md ${oscuro ? 'bg-slate-800' : 'bg-gray-100'}`}>
        {([['entradas', 'Entradas', ClipboardList], ['reponer', 'Qué reponer', ShoppingCart]] as const).map(([id, nombre, Icono]) => (
          <button key={id} type="button" onClick={() => setVista(id)}
            className={`h-10 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 ${vista === id ? 'bg-teal-600 text-[#fff]' : oscuro ? 'text-slate-300' : 'text-gray-600'}`}>
            <Icono className="w-4 h-4" /> {nombre}
          </button>
        ))}
      </div>
      {vista === 'entradas' ? <ReporteEntradas {...entradas} /> : <ReporteReposicion oscuro={oscuro} cargar={cargarReposicion} />}
    </div>
  );
}
