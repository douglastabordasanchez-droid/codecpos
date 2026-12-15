/**
 * Campo de categoría con buscador para crear o editar un producto.
 *
 * Arriba salen las de tu negocio (las de su tipo y las que ya usas); debajo,
 * las de todos los demás tipos de negocio, para que una tienda pueda vender
 * también impresoras, escáneres o lo que necesite. Si no está, se escribe y
 * queda como categoría nueva.
 */
import { useMemo, useRef, useState } from 'react';
import { Search, Plus, Check } from 'lucide-react';
import { categoriasParaProducto, categoriasDeTodosLosNegocios } from '../../../data/tipos-negocio';

const sinTildes = (t: string) => t.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').trim();

interface Props {
  valor: string;
  onCambiar: (categoria: string) => void;
  tipoNegocio: string;
  darkMode?: boolean;
  requerido?: boolean;
}

export function CampoCategoria({ valor, onCambiar, tipoNegocio, darkMode, requerido }: Props) {
  const [abierto, setAbierto] = useState(false);
  const cierre = useRef<number>();

  const { propias, otras } = useMemo(() => {
    const propias = categoriasParaProducto(tipoNegocio);
    const ya = new Set(propias.map(sinTildes));
    return { propias, otras: categoriasDeTodosLosNegocios().filter((c) => !ya.has(sinTildes(c))) };
  }, [tipoNegocio]);

  const q = sinTildes(valor);
  const filtrar = (lista: string[]) => (q ? lista.filter((c) => sinTildes(c).includes(q)) : lista);
  const propiasVista = filtrar(propias);
  const otrasVista = filtrar(otras);
  const exacta = [...propias, ...otras].some((c) => sinTildes(c) === q);

  const elegir = (c: string) => { onCambiar(c); setAbierto(false); };
  const m = (claro: string, oscuro: string) => (darkMode ? oscuro : claro);

  const fila = (c: string) => (
    <button key={c} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => elegir(c)}
      className={`w-full text-left px-3 py-2 text-sm flex items-center gap-2 ${m('hover:bg-purple-50 text-gray-900', 'hover:bg-slate-700 text-white')}`}>
      <span className="flex-1">{c}</span>
      {sinTildes(c) === q && <Check className="w-4 h-4 text-emerald-500" />}
    </button>
  );
  const titulo = (t: string) => (
    <p className={`px-3 pt-2 pb-1 text-[11px] font-bold uppercase tracking-wide ${m('text-gray-500', 'text-slate-400')}`}>{t}</p>
  );

  return (
    <div className="relative">
      <Search className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 ${m('text-gray-400', 'text-slate-500')}`} />
      <input
        value={valor}
        onChange={(e) => { onCambiar(e.target.value); setAbierto(true); }}
        onFocus={() => { window.clearTimeout(cierre.current); setAbierto(true); }}
        onBlur={() => { cierre.current = window.setTimeout(() => setAbierto(false), 150); }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setAbierto(false);
          if (e.key === 'Enter' && abierto) {
            e.preventDefault();
            const primera = propiasVista[0] || otrasVista[0];
            if (!exacta && primera && q) elegir(primera); else setAbierto(false);
          }
        }}
        placeholder="Busca la categoría o escribe una nueva (ej: Impresoras)"
        required={requerido}
        autoComplete="off"
        className={`w-full pl-9 pr-3 py-3 rounded-xl border-2 text-base ${m('bg-white border-gray-300 text-gray-900', 'bg-slate-800 border-slate-600 text-white')}`}
      />
      {abierto && (
        <div className={`absolute z-50 left-0 right-0 mt-1 max-h-72 overflow-y-auto rounded-xl border shadow-xl ${m('bg-white border-gray-200', 'bg-slate-800 border-slate-600')}`}>
          {q && !exacta && (
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => elegir(valor.trim())}
              className={`w-full text-left px-3 py-2 text-sm font-semibold flex items-center gap-2 border-b ${m('text-purple-700 hover:bg-purple-50 border-gray-100', 'text-purple-300 hover:bg-slate-700 border-slate-700')}`}>
              <Plus className="w-4 h-4" /> Crear la categoría «{valor.trim()}»
            </button>
          )}
          {propiasVista.length > 0 && <>{titulo('De tu negocio')}{propiasVista.map(fila)}</>}
          {otrasVista.length > 0 && <>{titulo('De otros tipos de negocio')}{otrasVista.map(fila)}</>}
          {propiasVista.length + otrasVista.length === 0 && !q && (
            <p className={`px-3 py-3 text-sm ${m('text-gray-500', 'text-slate-400')}`}>No hay categorías todavía.</p>
          )}
        </div>
      )}
    </div>
  );
}
