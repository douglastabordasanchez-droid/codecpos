/**
 * Logo del negocio desde la web y el celular. Es el mismo logo de Electron
 * (Configuración > Logo de la empresa): se guarda en el bucket empresa-logos
 * y en empresa_configuraciones.logo_path, así que sale en la factura de la
 * web, del celular y de la caja, arriba y como marca de agua.
 */
import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Loader2, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { getSupabaseClient } from '../../app/lib/supabase/config';
import { avisarLogoNegocioCambiado } from '../../app/lib/logoNegocio';

const BUCKET = 'empresa-logos';
const LADO_MAXIMO = 1000;
const TIPOS = ['image/png', 'image/jpeg', 'image/webp'];

/** Lleva la imagen a PNG de máximo 1000 px por lado: pesa poco y conserva el fondo transparente. */
async function prepararLogo(archivo: File): Promise<Blob> {
  const bmp = await createImageBitmap(archivo);
  const escala = Math.min(1, LADO_MAXIMO / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bmp.width * escala));
  canvas.height = Math.max(1, Math.round(bmp.height * escala));
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close?.();
  return new Promise((ok, mal) => canvas.toBlob((b) => (b ? ok(b) : mal(new Error('No se pudo leer la imagen'))), 'image/png'));
}

export function LogoDelNegocio({ clienteId, nombreNegocio }: { clienteId: string; nombreNegocio?: string }) {
  const [logo, setLogo] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const mostrar = (blob: Blob | null) => {
    // El enlace anterior lo libera el efecto de abajo al cambiar el logo.
    setLogo(blob ? URL.createObjectURL(blob) : null);
  };

  useEffect(() => {
    let vivo = true;
    (async () => {
      const client = getSupabaseClient();
      if (!client) { setCargando(false); return; }
      const { data } = await client.from('empresa_configuraciones').select('logo_path').eq('cliente_id', clienteId).maybeSingle();
      const ruta = (data as { logo_path?: string | null } | null)?.logo_path;
      if (ruta) {
        const { data: archivo } = await client.storage.from(BUCKET).download(ruta);
        if (vivo && archivo) mostrar(archivo);
      }
      if (vivo) setCargando(false);
    })().catch(() => { if (vivo) setCargando(false); });
    return () => { vivo = false; };
  }, [clienteId]);

  useEffect(() => () => { if (logo) URL.revokeObjectURL(logo); }, [logo]);

  const subir = async (archivo: File | undefined) => {
    if (!archivo) return;
    if (!TIPOS.includes(archivo.type)) { toast.error('Usa una imagen PNG, JPG o WEBP'); return; }
    if (archivo.size > 10 * 1024 * 1024) { toast.error('La imagen supera 10 MB'); return; }
    setGuardando(true);
    try {
      const client = getSupabaseClient()!;
      const png = await prepararLogo(archivo);
      const ruta = `${clienteId}/logo.png`;
      const { error } = await client.storage.from(BUCKET).upload(ruta, png, { contentType: 'image/png', upsert: true, cacheControl: '60' });
      if (error) throw error;
      const { error: e2 } = await client.rpc('actualizar_logo_negocio', { p_logo_path: ruta });
      if (e2) throw e2;
      mostrar(png);
      avisarLogoNegocioCambiado();
      toast.success('Logo guardado', { description: 'Ya sale en tus facturas. La caja lo toma en la próxima sincronización.' });
    } catch (e: any) {
      toast.error('No se pudo guardar el logo', { description: e?.message });
    }
    setGuardando(false);
    if (input.current) input.current.value = '';
  };

  const quitar = async () => {
    setGuardando(true);
    try {
      const { error } = await getSupabaseClient()!.rpc('actualizar_logo_negocio', { p_logo_path: null });
      if (error) throw error;
      mostrar(null);
      avisarLogoNegocioCambiado();
      toast.success('Logo quitado de las facturas');
    } catch (e: any) {
      toast.error('No se pudo quitar el logo', { description: e?.message });
    }
    setGuardando(false);
  };

  if (cargando) {
    return <div className="flex justify-center py-6"><Loader2 className="w-5 h-5 text-amber-400 animate-spin" /></div>;
  }

  return (
    <div className="space-y-4">
      <p className="text-slate-500 text-xs">
        Tu logo sale arriba en la factura y grande y suave en el fondo como marca de agua. Es el mismo de la caja: lo que cambies aquí vale en la web, el celular y Electron.
      </p>

      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => subir(e.target.files?.[0])} />

      {/* Vista previa de la factura: logo arriba y marca de agua detrás de los productos. */}
      <div className="rounded-xl overflow-hidden border border-slate-800">
        <div className="relative bg-white text-slate-800 px-4 py-4" style={{ aspectRatio: '1 / 1.05' }}>
          {logo && (
            <img src={logo} alt="" aria-hidden className="absolute inset-0 m-auto max-w-[70%] max-h-[55%] object-contain pointer-events-none" style={{ opacity: 0.08 }} />
          )}
          <div className="relative flex items-start gap-3">
            <div className="w-14 h-12 shrink-0 flex items-center justify-center">
              {logo
                ? <img src={logo} alt="Logo del negocio" className="max-w-full max-h-full object-contain" />
                : <span className="w-full h-full rounded-md border border-dashed border-slate-300 flex items-center justify-center text-[9px] text-slate-400">Tu logo</span>}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[12px] font-bold truncate">{nombreNegocio || 'Mi negocio'}</p>
              <p className="text-[9px] text-slate-500">NIT · Dirección · Teléfono</p>
            </div>
            <div className="border border-slate-300 rounded px-2 py-1 text-right">
              <p className="text-[8px] text-slate-500 leading-tight">Factura</p>
              <p className="text-[10px] font-bold leading-tight">FE 000123</p>
            </div>
          </div>
          <div className="relative mt-4 border border-slate-200 rounded">
            <div className="grid grid-cols-[1fr_auto] text-[9px] font-semibold bg-slate-100 px-2 py-1"><span>Producto</span><span>Total</span></div>
            {['Producto de ejemplo', 'Otro producto', 'Servicio'].map((p, i) => (
              <div key={p} className="grid grid-cols-[1fr_auto] text-[9px] px-2 py-1 border-t border-slate-100"><span>{p}</span><span>${(i + 1) * 12}.000</span></div>
            ))}
          </div>
          <div className="relative mt-3 text-right text-[11px] font-bold">Total $72.000</div>
        </div>
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          disabled={guardando}
          onClick={() => input.current?.click()}
          className="flex-1 h-11 rounded-xl bg-amber-500 text-slate-950 text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60"
        >
          {guardando ? <Loader2 className="w-4 h-4 animate-spin" /> : logo ? <Upload className="w-4 h-4" /> : <ImagePlus className="w-4 h-4" />}
          {logo ? 'Cambiar logo' : 'Subir logo'}
        </button>
        {logo && (
          <button
            type="button"
            disabled={guardando}
            onClick={quitar}
            aria-label="Quitar logo"
            className="h-11 px-4 rounded-xl border border-slate-700 text-slate-300 text-sm flex items-center gap-2 disabled:opacity-60"
          >
            <Trash2 className="w-4 h-4" /> Quitar
          </button>
        )}
      </div>
      <p className="text-slate-600 text-[11px]">PNG con fondo transparente se ve mejor. Se ajusta solo a 1000 px.</p>
    </div>
  );
}
