import { beforeEach, describe, expect, it, vi } from 'vitest';
import { dejarPesoPendiente, tomarPesosPendientes } from './pesoPendiente';

describe('peso pendiente para la caja', () => {
  beforeEach(() => {
    const m = new Map<string, string>();
    vi.stubGlobal('sessionStorage', {
      getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, v), removeItem: (k: string) => m.delete(k),
    });
  });
  it('entrega lo pesado una sola vez', () => {
    dejarPesoPendiente('pernil', 1.25);
    dejarPesoPendiente('queso', 0.5);
    expect(tomarPesosPendientes()).toEqual([{ id: 'pernil', kg: 1.25 }, { id: 'queso', kg: 0.5 }]);
    expect(tomarPesosPendientes()).toEqual([]);
  });
});
