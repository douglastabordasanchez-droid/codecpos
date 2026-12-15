import { useEffect, useRef } from 'react';

/**
 * Lectores de código de barras sin Enter al final.
 *
 * Muchos lectores vienen configurados para «escribir» el código y nada más:
 * el código queda en el buscador y el producto no se suma hasta que alguien
 * oprime Enter. Este hook mira el texto del buscador y, si llegó tan rápido
 * como lo escribe un lector (no una persona) y el código existe, lo agrega
 * solo y limpia el buscador.
 *
 * Una persona que escribe el código a mano no dispara nada (va despacio): para
 * ella sigue el Enter de siempre. La espera corta al final evita sumar un
 * código más corto que sea el comienzo de otro (el lector termina antes).
 */
export function useCodigoSinEnter(
  texto: string,
  /** Devuelve true si encontró el producto y lo agregó. */
  agregarPorCodigo: (codigo: string) => boolean,
  opciones: { minimo?: number; espera?: number; msPorCaracter?: number } = {},
) {
  const { minimo = 6, espera = 160, msPorCaracter = 35 } = opciones;
  const inicio = useRef(0);
  const anterior = useRef('');
  const agregarRef = useRef(agregarPorCodigo);
  agregarRef.current = agregarPorCodigo;

  useEffect(() => {
    const valor = texto.trim();
    // Empieza una escritura nueva cuando el buscador pasa de vacío a tener algo.
    if (!anterior.current.trim() && valor) inicio.current = Date.now();
    anterior.current = texto;
    if (valor.length < minimo || /\s/.test(valor)) return;
    const t = window.setTimeout(() => {
      const tardo = Date.now() - inicio.current - espera;
      if (tardo > valor.length * msPorCaracter + 80) return; // lo escribió una persona
      agregarRef.current(valor);
    }, espera);
    return () => window.clearTimeout(t);
  }, [texto, minimo, espera, msPorCaracter]);
}
