// Edge Function: escáner de facturas de Mis finanzas. Recibe la foto de una
// factura o recibo y devuelve fecha, valor total, comercio y la categoría de
// gasto que mejor le queda, para dejar el formulario listo. Usa el mismo
// secreto de OpenRouter que analizar-foto-producto, pero un modelo con mejor
// visión porque aquí importa leer bien los números.
//
// Seguridad: la llama la app con la sesión real; se verifica el JWT y que la
// persona tenga al menos un libro de finanzas antes de gastar una llamada.

import { createClient } from 'npm:@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const OPENROUTER_API_KEY = Deno.env.get('OPENROUTER_API_KEY') ?? '';

// Lee bien números pequeños y fotos torcidas; cuesta del orden de 10 a 40 pesos por foto.
const MODELO = 'openai/gpt-4o';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface Categoria { id: string; nombre: string }
interface Body {
  imageBase64?: string;
  categorias?: { personal?: Categoria[]; empresa?: Categoria[] };
  hoy?: string;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    if (!OPENROUTER_API_KEY) return json({ ok: false, error: 'El lector de facturas no está configurado en el servidor' }, 500);

    const authHeader = req.headers.get('Authorization') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '');
    if (!token) return json({ ok: false, error: 'No autenticado' }, 401);
    const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { global: { headers: { Authorization: authHeader } } });
    const { data: userData, error: userError } = await client.auth.getUser(token);
    if (userError || !userData?.user) return json({ ok: false, error: 'Sesión inválida' }, 401);

    // Solo quien tiene Mis finanzas y puede escribir en algún libro.
    const { data: libros } = await client.rpc('finanzas_mis_libros');
    if (!Array.isArray(libros) || !libros.some((l: { rol?: string }) => l?.rol !== 'lector')) {
      return json({ ok: false, error: 'Cuenta no autorizada' }, 403);
    }

    const body: Body = await req.json().catch(() => ({}));
    const imagen = (body.imageBase64 || '').trim();
    if (!imagen.startsWith('data:image/')) return json({ ok: false, error: 'Falta la foto o el formato no es válido' }, 400);
    if (imagen.length > 6_000_000) return json({ ok: false, error: 'La foto es muy pesada' }, 400);

    const personal = limpiarCategorias(body.categorias?.personal);
    const empresa = limpiarCategorias(body.categorias?.empresa);
    const hoy = /^\d{4}-\d{2}-\d{2}$/.test(body.hoy || '') ? body.hoy! : new Date().toISOString().slice(0, 10);

    const r = await leerConIA(imagen, personal, empresa, hoy);
    if (!r) return json({ ok: false, error: 'No se pudo leer la factura. Toma la foto de frente, con buena luz y que se vea el total.' });
    return json({ ok: true, ...r });
  } catch (e) {
    return json({ ok: false, error: e instanceof Error ? e.message : 'Error inesperado' }, 500);
  }
});

function limpiarCategorias(lista?: Categoria[]): Categoria[] {
  if (!Array.isArray(lista)) return [];
  return lista.slice(0, 40)
    .map((c) => ({ id: String(c?.id || '').slice(0, 40), nombre: String(c?.nombre || '').slice(0, 60) }))
    .filter((c) => c.id);
}

async function leerConIA(imagen: string, personal: Categoria[], empresa: Categoria[], hoy: string) {
  const lista = (cs: Categoria[]) => cs.map((c) => `${c.id} (${c.nombre})`).join(', ') || 'otros (Otros)';
  const sistema =
    'Lees fotos de facturas, tirillas y recibos de Colombia para anotar un gasto en unas finanzas personales. ' +
    'Responde SOLO un JSON válido con esta forma: ' +
    '{"es_factura": boolean, "total": number, "fecha": "AAAA-MM-DD" | null, "comercio": string | null, ' +
    '"resumen": string, "ambito": "personal" | "empresa", "categoria": string, "confianza": "alta" | "media" | "baja"}. ' +
    'Reglas: "total" es el TOTAL A PAGAR final en pesos colombianos, como número entero sin puntos ni signos ' +
    '(en Colombia el punto separa miles: "64.960" es 64960; ",00" son centavos y se ignoran). No uses el subtotal, ' +
    'el IVA, el efectivo entregado ni el cambio. "fecha" es la fecha de la compra; si el año no se ve, asume el de hoy ' +
    `(${hoy}); si no hay fecha, null. "comercio" es el nombre del negocio tal como sale. "resumen" son de 2 a 6 palabras ` +
    'en español de lo que se compró (ej. "Mercado en D1", "Pan y gaseosa"). ' +
    `Por defecto "ambito" es "personal"; usa "empresa" solo si es claramente para un negocio de software o equipos de cómputo. ` +
    `"categoria" debe ser EXACTAMENTE uno de estos id. Si ambito es personal: ${lista(personal)}. ` +
    `Si ambito es empresa: ${lista(empresa)}. ` +
    'Si la foto no es una factura o no se puede leer el total, responde "es_factura": false y "confianza": "baja".';

  const resp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${OPENROUTER_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: MODELO,
      temperature: 0,
      max_tokens: 300,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: sistema },
        { role: 'user', content: [
          { type: 'text', text: 'Lee esta factura.' },
          { type: 'image_url', image_url: { url: imagen, detail: 'high' } },
        ] },
      ],
    }),
  });
  if (!resp.ok) return null;
  const data = await resp.json();
  const contenido = data?.choices?.[0]?.message?.content;
  if (!contenido) return null;

  let p: any;
  try { p = JSON.parse(contenido); } catch { return null; }
  const total = Math.round(Number(String(p?.total ?? '').replace(/[^\d.]/g, '')));
  if (!p?.es_factura || !Number.isFinite(total) || total <= 0) return null;

  const ambito = p?.ambito === 'empresa' && empresa.length ? 'empresa' : 'personal';
  const validas = ambito === 'empresa' ? empresa : personal;
  const categoria = validas.some((c) => c.id === p?.categoria) ? p.categoria : (validas.find((c) => c.id === 'otros')?.id ?? validas[0]?.id ?? 'otros');
  const fecha = typeof p?.fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.fecha) && p.fecha <= hoy ? p.fecha : null;
  const comercio = p?.comercio ? String(p.comercio).trim().slice(0, 60) : null;
  const resumen = String(p?.resumen || '').trim().slice(0, 80);

  return {
    total, fecha, comercio, ambito, categoria,
    descripcion: [resumen, comercio && !resumen.toLowerCase().includes(comercio.toLowerCase()) ? comercio : null].filter(Boolean).join(' · ') || comercio || 'Factura',
    confianza: ['alta', 'media', 'baja'].includes(p?.confianza) ? p.confianza : 'media',
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}
