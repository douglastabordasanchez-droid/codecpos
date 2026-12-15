/**
 * Aviso de promoción dentro de la ventana del peso: dice la promo del
 * producto, si con lo que hay en la báscula ya aplica (y cuánto se ahorra) o
 * cuánto falta, y deja vender justo la cantidad de la promo con un toque.
 */
import { Tag, Sparkles } from 'lucide-react';
import { faltaParaPromo, textoPromo, type PromoCantidadAplicada } from '../../app/lib/promoPrecioCantidad';

const money = (n: number) => `$${Math.round(n).toLocaleString('es-CO')}`;

/** Total del peso con la promo si ya llegó a la cantidad. */
export function totalConPromo(pesoKg: number, precioKg: number, promo?: PromoCantidadAplicada | null): number {
  const aplica = !!promo && pesoKg + 0.0005 >= promo.cantidad;
  return Math.round(pesoKg * (aplica ? promo!.precioUnitario : precioKg));
}

export function AvisoPromoPeso({ promo, pesoKg, precioKg, onVenderPromo, claro = false }: {
  promo: PromoCantidadAplicada;
  pesoKg: number;
  precioKg: number;
  /** Agrega justo la cantidad de la promo (5 lb, por ejemplo). */
  onVenderPromo?: () => void;
  claro?: boolean;
}) {
  const aplica = pesoKg + 0.0005 >= promo.cantidad;
  const ahorro = Math.round(pesoKg * precioKg) - totalConPromo(pesoKg, precioKg, promo);
  const texto = textoPromo(promo);
  return (
    <div className={`rounded-2xl border-2 px-4 py-3 ${aplica
      ? (claro ? 'border-emerald-400 bg-emerald-50' : 'border-emerald-500/60 bg-emerald-500/10')
      : (claro ? 'border-amber-300 bg-amber-50' : 'border-amber-500/50 bg-amber-500/10')}`}>
      <div className="flex items-center gap-2">
        {aplica ? <Sparkles className="w-5 h-5 text-emerald-500 shrink-0" /> : <Tag className="w-5 h-5 text-amber-500 shrink-0" />}
        <p className={`font-black text-base ${claro ? 'text-gray-900' : 'text-white'}`}>Promo: {texto}</p>
      </div>
      <p className={`text-sm mt-1 ${aplica ? 'text-emerald-600 font-bold' : (claro ? 'text-amber-700' : 'text-amber-300')}`}>
        {aplica
          ? `¡Ya aplica! El cliente se ahorra ${money(ahorro)}`
          : pesoKg > 0 ? `Faltan ${faltaParaPromo(promo, pesoKg)} para la promo` : 'Pesa el producto para ver si llega a la promo'}
      </p>
      {onVenderPromo && !aplica && (
        <button type="button" onClick={onVenderPromo}
          className="mt-2 w-full h-11 rounded-xl bg-amber-500 hover:bg-amber-600 font-bold" style={{ color: '#fff' }}>
          Vender la promo completa: {texto}
        </button>
      )}
    </div>
  );
}
