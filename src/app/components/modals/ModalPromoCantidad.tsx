/**
 * Promoción «precio por cantidad» en tres pasos: el producto, cuánto lleva y
 * en cuánto se lo deja. Ej: pernil a $5.000 la libra, 5 libras por $20.000.
 * El porcentaje de ahorro se calcula solo; la caja la aplica al llegar a la
 * cantidad y la factura muestra cuánto se ahorró el cliente.
 */
import { useEffect, useMemo, useState } from 'react';
import { Search, Tag, X, Check, Scale, Package } from 'lucide-react';
import { toast } from 'sonner';
import { dbManager } from '../../lib/indexedDB';
import { useBusinessContext } from '../../contexts/BusinessContext';
import { crearPromocion, actualizarPromocion, type Promocion } from '../../lib/promocionesService';
import {
  cantidadParaGuardar, cantidadParaMostrar, porcentajeAhorro, precioUnitarioPromo, textoPromo, KILOS_POR_LIBRA, type UnidadPromo,
} from '../../lib/promoPrecioCantidad';

interface ProductoLista { id: string; nombre: string; precio: number; pesable?: boolean; categoria?: string; codigo?: string }

const pesos = (n: number) => `$${Math.round(Number(n) || 0).toLocaleString('es-CO')}`;
const sinTildes = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function ModalPromoCantidad({ promo, onCerrar, onGuardada }: {
  promo?: Promocion | null; onCerrar: () => void; onGuardada: () => void;
}) {
  const esSalsamentaria = useBusinessContext().tipoNegocio === 'salsamentaria';
  const [productos, setProductos] = useState<ProductoLista[]>([]);
  const [busqueda, setBusqueda] = useState('');
  const [productoId, setProductoId] = useState<string>(promo?.productos?.[0] || '');
  const unidadInicial = (promo?.unidadCantidad as UnidadPromo) || 'unidad';
  const [unidad, setUnidad] = useState<UnidadPromo>(unidadInicial);
  const [cantidad, setCantidad] = useState<number>(promo ? cantidadParaMostrar(Number(promo.cantidadMinima) || 0, unidadInicial) : 0);
  const [precioPaquete, setPrecioPaquete] = useState<number>(Number(promo?.valorDescuento) || 0);
  const [hasta, setHasta] = useState<string>(promo?.fechaFin && new Date(promo.fechaFin).getFullYear() < new Date().getFullYear() + 5 ? promo.fechaFin.slice(0, 10) : '');
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    dbManager.getAllProductos().then((l: any[]) => setProductos((l || []).map((p) => ({
      id: String(p.id), nombre: String(p.nombre || ''), precio: Number(p.precio) || 0, pesable: !!p.pesable || (esSalsamentaria && p.tipoProducto === 'granel'), categoria: p.categoria, codigo: p.codigo,
    })))).catch(() => setProductos([]));
  }, [esSalsamentaria]);

  const producto = productos.find((p) => p.id === productoId);
  const pesable = !!producto?.pesable;

  // Un producto pesado se escribe en libras o kilos; uno por unidad, en unidades.
  useEffect(() => {
    if (!producto) return;
    if (pesable && unidad === 'unidad') setUnidad('libra');
    if (!pesable && unidad !== 'unidad') setUnidad('unidad');
  }, [productoId, pesable]); // eslint-disable-line react-hooks/exhaustive-deps

  const encontrados = useMemo(() => {
    const q = sinTildes(busqueda.trim());
    if (!q) return productos.slice(0, 8);
    return productos.filter((p) => sinTildes(`${p.nombre} ${p.codigo || ''} ${p.categoria || ''}`).includes(q)).slice(0, 8);
  }, [busqueda, productos]);

  // Precio normal en la unidad que se escribió (los pesados tienen precio por kilo).
  const precioNormalUnidad = !producto ? 0 : unidad === 'libra' ? producto.precio * KILOS_POR_LIBRA : producto.precio;
  const normal = precioNormalUnidad * cantidad;
  const ahorro = Math.max(0, normal - precioPaquete);
  const pct = porcentajeAhorro(precioNormalUnidad, cantidad, precioPaquete);
  const unitarioPromo = precioUnitarioPromo(cantidad, precioPaquete);
  const nombreUnidad = unidad === 'libra' ? 'libra' : unidad === 'kilo' ? 'kilo' : 'unidad';
  const plural = (n: number) => (n === 1 ? nombreUnidad : unidad === 'unidad' ? 'unidades' : `${nombreUnidad}s`);
  const listo = !!producto && cantidad > 0 && precioPaquete > 0 && precioPaquete < normal;

  const guardar = async () => {
    if (!producto) { toast.error('Escoge el producto'); return; }
    if (!(cantidad > 0)) { toast.error('Escribe cuánto debe llevar'); return; }
    if (!(precioPaquete > 0)) { toast.error('Escribe en cuánto se lo dejas'); return; }
    if (precioPaquete >= normal) { toast.error(`Así no hay ahorro: normal cuesta ${pesos(normal)}`); return; }
    setGuardando(true);
    try {
      const guardada = cantidadParaGuardar(cantidad, unidad);
      const texto = textoPromo({ cantidad: guardada, precioPaquete, unidadCantidad: unidad });
      const datos: Partial<Promocion> = {
        nombre: `${producto.nombre}: ${texto}`,
        descripcion: `Desde ${cantidad} ${plural(cantidad)}, cada ${nombreUnidad} a ${pesos(unitarioPromo)} (normal ${pesos(precioNormalUnidad)}). Ahorro ${pct} %.`,
        tipo: 'precio_cantidad',
        aplicaA: 'productos',
        productos: [producto.id],
        cantidadMinima: guardada,
        unidadCantidad: unidad,
        valorDescuento: precioPaquete,
        fechaInicio: promo?.fechaInicio || new Date(new Date().setHours(0, 0, 0, 0)).toISOString(),
        fechaFin: hasta ? new Date(`${hasta}T23:59:59`).toISOString() : new Date(new Date().getFullYear() + 10, 11, 31).toISOString(),
        activa: promo?.activa ?? true,
        prioridad: 5,
      };
      if (promo) await actualizarPromocion(promo.id, datos);
      else await crearPromocion(datos);
      toast.success(promo ? 'Promoción actualizada' : 'Promoción creada', { description: 'La caja la aplica sola cuando el cliente llegue a la cantidad.' });
      onGuardada();
    } catch (e: any) {
      toast.error('No se pudo guardar', { description: e?.message });
    } finally {
      setGuardando(false);
    }
  };

  const tarjeta = 'rounded-2xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 p-4';
  const titulo = 'text-sm font-bold text-gray-800 dark:text-gray-100 mb-2 flex items-center gap-2';
  const numero = (n: number) => <span className="h-6 w-6 rounded-full bg-emerald-500 text-white text-xs font-black flex items-center justify-center">{n}</span>;
  const input = 'w-full h-12 rounded-xl border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 text-lg font-bold text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500';

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4" onClick={onCerrar}>
      <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-3xl bg-gray-50 dark:bg-slate-900 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 z-10 flex items-center gap-3 px-5 py-4 bg-gradient-to-r from-emerald-600 to-teal-600 text-white">
          <span className="h-11 w-11 rounded-full bg-white/20 flex items-center justify-center"><Tag className="w-5 h-5" /></span>
          <div className="flex-1 min-w-0">
            <h2 className="text-lg font-black">{promo ? 'Editar promoción' : 'Promoción por cantidad'}</h2>
            <p className="text-white/80 text-xs">Ejemplo: 5 libras de pernil por $20.000</p>
          </div>
          <button onClick={onCerrar} className="h-10 w-10 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center" aria-label="Cerrar"><X className="w-5 h-5" /></button>
        </div>

        <div className="p-5 space-y-4">
          {/* 1. Producto */}
          <div className={tarjeta}>
            <p className={titulo}>{numero(1)} ¿Qué producto?</p>
            {producto ? (
              <div className="flex items-center gap-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-300 dark:border-emerald-500/40 p-3">
                <span className="h-10 w-10 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0">{pesable ? <Scale className="w-5 h-5" /> : <Package className="w-5 h-5" />}</span>
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-gray-900 dark:text-white truncate">{producto.nombre}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    {pesable ? `${pesos(producto.precio)} el kilo · ${pesos(producto.precio * KILOS_POR_LIBRA)} la libra` : `${pesos(producto.precio)} la unidad`}
                  </p>
                </div>
                <button onClick={() => setProductoId('')} className="text-sm font-bold text-emerald-700 dark:text-emerald-300 px-2">Cambiar</button>
              </div>
            ) : (
              <>
                <div className="relative">
                  <Search className="w-5 h-5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input autoFocus value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Busca: pernil, queso, arepa..." className={`${input} pl-10 text-base font-semibold`} />
                </div>
                <div className="mt-2 divide-y divide-gray-100 dark:divide-slate-700">
                  {encontrados.map((p) => (
                    <button key={p.id} onClick={() => setProductoId(p.id)} className="w-full flex items-center justify-between gap-3 py-2.5 px-1 text-left hover:bg-gray-50 dark:hover:bg-slate-700/40 rounded-lg">
                      <span className="text-sm font-semibold text-gray-800 dark:text-gray-100 truncate">{p.nombre}</span>
                      <span className="text-sm text-gray-500 dark:text-gray-400 shrink-0">{pesos(p.precio)}{p.pesable ? '/kg' : ''}</span>
                    </button>
                  ))}
                  {encontrados.length === 0 && <p className="text-sm text-gray-500 py-3">No encontré ese producto.</p>}
                </div>
              </>
            )}
          </div>

          {/* 2. Cantidad */}
          <div className={`${tarjeta} ${!producto ? 'opacity-50 pointer-events-none' : ''}`}>
            <p className={titulo}>{numero(2)} ¿Cuánto debe llevar?</p>
            <div className="flex gap-2">
              <input type="number" min={0} step="any" inputMode="decimal" value={cantidad || ''} onChange={(e) => setCantidad(Number(e.target.value) || 0)} placeholder="5" className={`${input} w-28 text-center`} />
              <div className="flex-1 grid grid-cols-2 gap-2">
                {(pesable ? (['libra', 'kilo'] as UnidadPromo[]) : (['unidad'] as UnidadPromo[])).map((u) => (
                  <button key={u} onClick={() => setUnidad(u)}
                    className={`h-12 rounded-xl text-sm font-bold border ${unidad === u ? 'bg-emerald-500 border-emerald-500 text-white' : 'bg-white dark:bg-slate-900 border-gray-300 dark:border-slate-600 text-gray-700 dark:text-gray-300'} ${!pesable ? 'col-span-2' : ''}`}>
                    {u === 'libra' ? 'Libras' : u === 'kilo' ? 'Kilos' : 'Unidades'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 3. Precio */}
          <div className={`${tarjeta} ${!producto || !cantidad ? 'opacity-50 pointer-events-none' : ''}`}>
            <p className={titulo}>{numero(3)} ¿En cuánto se lo dejas?</p>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-lg font-bold text-gray-400">$</span>
              <input inputMode="numeric" value={precioPaquete ? precioPaquete.toLocaleString('es-CO') : ''} onChange={(e) => setPrecioPaquete(Number(e.target.value.replace(/\D/g, '')) || 0)} placeholder="20.000" className={`${input} pl-8`} />
            </div>
            {producto && cantidad > 0 && <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">Normal, {cantidad} {plural(cantidad)} cuestan {pesos(normal)}.</p>}
          </div>

          {/* Resumen que se arma solo */}
          {producto && cantidad > 0 && precioPaquete > 0 && (
            precioPaquete >= normal ? (
              <div className="rounded-2xl border border-amber-300 bg-amber-50 dark:bg-amber-500/10 dark:border-amber-500/40 p-4 text-sm text-amber-800 dark:text-amber-200">
                Con ese precio el cliente no ahorra nada: normal cuesta {pesos(normal)}.
              </div>
            ) : (
              <div className="rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white p-4 shadow-lg">
                <p className="text-white/80 text-xs font-bold uppercase tracking-wide">Así queda</p>
                <p className="text-2xl font-black mt-1">{cantidad} {plural(cantidad)} por {pesos(precioPaquete)}</p>
                <div className="grid grid-cols-2 gap-2 mt-3">
                  <div className="rounded-xl bg-black/15 p-2.5">
                    <p className="text-white/75 text-[11px] font-semibold">El cliente ahorra</p>
                    <p className="text-lg font-black">{pesos(ahorro)} <span className="text-sm font-bold text-white/80">({pct} %)</span></p>
                  </div>
                  <div className="rounded-xl bg-black/15 p-2.5">
                    <p className="text-white/75 text-[11px] font-semibold">Cada {nombreUnidad} sale a</p>
                    <p className="text-lg font-black">{pesos(unitarioPromo)} <span className="text-sm font-bold text-white/70 line-through">{pesos(precioNormalUnidad)}</span></p>
                  </div>
                </div>
                <p className="text-white/85 text-xs mt-3">Si lleva más de {cantidad} {plural(cantidad)}, lo de más también va a {pesos(unitarioPromo)}. Si lleva menos, paga el precio normal.</p>
              </div>
            )
          )}

          {/* Opcional: hasta cuándo */}
          <div className={tarjeta}>
            <p className={titulo}>Hasta cuándo <span className="font-normal text-gray-400">(opcional)</span></p>
            <div className="flex gap-2 items-center">
              <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className={`${input} text-base font-semibold flex-1`} />
              {hasta && <button onClick={() => setHasta('')} className="h-12 px-3 rounded-xl text-sm font-bold text-gray-600 dark:text-gray-300 border border-gray-300 dark:border-slate-600">Sin fecha</button>}
            </div>
            {!hasta && <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">Sin fecha queda hasta que la apagues.</p>}
          </div>

          <button onClick={guardar} disabled={!listo || guardando}
            className="w-full h-14 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-600 text-white text-lg font-black flex items-center justify-center gap-2 shadow-lg disabled:opacity-50">
            <Check className="w-5 h-5" /> {promo ? 'Guardar cambios' : 'Crear promoción'}
          </button>
        </div>
      </div>
    </div>
  );
}
