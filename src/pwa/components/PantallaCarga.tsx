/**
 * Pantalla de carga con el logo de Codec POS, y la pantalla que reemplaza el
 * error crudo de React Router ("Hey developer…"): reintenta sola un par de
 * veces mostrando la animación y, si sigue fallando, ofrece reintentar o ir
 * al inicio. Los últimos errores quedan en este equipo (codecpos-errores).
 */
import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useRouteError } from 'react-router';
import { RotateCw, House } from 'lucide-react';
import logo from '/logo.png';

export function PantallaCarga({ texto = 'Cargando' }: { texto?: string }) {
  return (
    <div className="min-h-[100dvh] w-full flex flex-col items-center justify-center gap-6 bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950">
      <style>{`
        @keyframes codec-latido { 0%,100% { transform: scale(1); } 50% { transform: scale(1.06); } }
        @keyframes codec-brillo { 0%,100% { opacity: .35; transform: scale(.9); } 50% { opacity: .8; transform: scale(1.15); } }
        @keyframes codec-giro { to { transform: rotate(360deg); } }
        @keyframes codec-punto { 0%,80%,100% { opacity: .2; } 40% { opacity: 1; } }
      `}</style>
      <div className="relative h-36 w-36 flex items-center justify-center">
        <span className="absolute inset-4 rounded-full blur-2xl" style={{ background: 'radial-gradient(circle, rgba(251,191,36,.55), rgba(251,191,36,0) 70%)', animation: 'codec-brillo 1.8s ease-in-out infinite' }} />
        <span className="absolute inset-0 rounded-full" style={{ border: '3px solid rgba(251,191,36,.15)', borderTopColor: '#fbbf24', animation: 'codec-giro 1.1s linear infinite' }} />
        <img src={logo} alt="Codec POS" className="relative h-20 w-20 object-contain drop-shadow-[0_6px_18px_rgba(251,191,36,.35)]" style={{ animation: 'codec-latido 1.8s ease-in-out infinite' }} />
      </div>
      <div className="text-center">
        <p className="text-white text-lg font-black tracking-tight">Codec POS</p>
        <p className="text-slate-400 text-sm flex items-center justify-center gap-0.5">
          {texto}
          {[0, 1, 2].map((i) => <span key={i} style={{ animation: `codec-punto 1.2s ${i * 0.2}s infinite` }}>.</span>)}
        </p>
      </div>
    </div>
  );
}

const CLAVE_REINTENTOS = 'codecpos-error-reintentos';

function guardarError(error: unknown, ruta: string) {
  const e = error as { message?: string; stack?: string; status?: number; statusText?: string } | undefined;
  const mensaje = String(e?.message || e?.statusText || error || 'Error desconocido').slice(0, 500);
  const pila = String(e?.stack || '').slice(0, 4000);
  try {
    const lista = JSON.parse(localStorage.getItem('codecpos-errores') || '[]');
    lista.unshift({ ruta, mensaje, pila, cuando: new Date().toISOString() });
    localStorage.setItem('codecpos-errores', JSON.stringify(lista.slice(0, 10)));
  } catch { /* sin almacenamiento */ }
}

/** errorElement de las rutas: nunca muestra el error crudo. */
export function ErrorDeRuta() {
  const error = useRouteError();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const [agotado, setAgotado] = useState(false);

  useEffect(() => {
    console.error('[Codec POS] Error al mostrar', pathname, error);
    guardarError(error, pathname);
    // Hasta 2 reintentos en 30 s: casi siempre es algo que aún no había cargado.
    let estado = { n: 0, desde: Date.now() };
    try { estado = JSON.parse(sessionStorage.getItem(CLAVE_REINTENTOS) || '') || estado; } catch { /* primero */ }
    if (Date.now() - estado.desde > 30_000) estado = { n: 0, desde: Date.now() };
    if (estado.n >= 2) { setAgotado(true); return; }
    sessionStorage.setItem(CLAVE_REINTENTOS, JSON.stringify({ n: estado.n + 1, desde: estado.desde }));
    const t = setTimeout(() => {
      if (estado.n === 0) navigate(pathname + search, { replace: true });
      else window.location.reload();
    }, 900);
    return () => clearTimeout(t);
  }, [error]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!agotado) return <PantallaCarga />;

  const reintentar = () => { sessionStorage.removeItem(CLAVE_REINTENTOS); window.location.reload(); };
  const alInicio = () => { sessionStorage.removeItem(CLAVE_REINTENTOS); window.location.href = '/app/'; };
  return (
    <div className="min-h-[100dvh] w-full flex items-center justify-center p-6 bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950">
      <div className="w-full max-w-sm rounded-3xl border border-slate-800 bg-slate-900/70 p-6 text-center">
        <img src={logo} alt="Codec POS" className="h-14 w-14 object-contain mx-auto mb-4" />
        <p className="text-white text-lg font-black">Esta pantalla no cargó bien</p>
        <p className="text-slate-400 text-sm mt-1">Ya quedó registrado para revisarlo. Prueba otra vez o vuelve al inicio.</p>
        <div className="grid grid-cols-2 gap-2 mt-5">
          <button onClick={reintentar} className="h-12 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-600 text-white text-sm font-bold flex items-center justify-center gap-2"><RotateCw className="w-4 h-4" /> Reintentar</button>
          <button onClick={alInicio} className="h-12 rounded-2xl border border-slate-700 text-slate-200 text-sm font-bold flex items-center justify-center gap-2"><House className="w-4 h-4" /> Inicio</button>
        </div>
      </div>
    </div>
  );
}
