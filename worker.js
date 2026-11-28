/**
 * Servicio seguro para el asesor de la agencia (Cloudflare Worker).
 * - Guarda la API key de Gemini (NUNCA va en la página).
 * - POST /token  -> entrega un permiso temporal (1 uso, 12 min) para la voz en vivo.
 * - POST /chat   -> reenvía el chat de texto a Gemini con la key guardada.
 * - GET  /health -> chequeo rápido de la configuración.
 *
 * Variables a configurar en Cloudflare (Settings > Variables and Secrets):
 *   GEMINI_API_KEY   (Secret)  tu API key de Google AI Studio
 *   ALLOWED_ORIGINS  (Text)    dominios permitidos, separados por coma. Ej: https://www.tuagencia.com.ar,https://tuagencia.com.ar
 *   CHAT_MODEL       (Text, opcional) modelo de chat por defecto. Ej: gemini-2.5-flash
 */
const API = 'https://generativelanguage.googleapis.com';
const MEM = new Map();           // límites por IP (por instancia; ver nota en la guía)
let GOOD = null;                 // combinación de versión/forma que funcionó

const json = (o, status, h) => new Response(JSON.stringify(o), { status: status || 200, headers: { 'Content-Type': 'application/json', ...(h || {}) } });

function limited(ip, kind, max, windowMs) {
  const k = kind + ':' + ip, now = Date.now();
  const arr = (MEM.get(k) || []).filter(t => now - t < windowMs);
  if (arr.length >= max) { MEM.set(k, arr); return true; }
  arr.push(now); MEM.set(k, arr);
  if (MEM.size > 5000) MEM.clear();
  return false;
}

async function createToken(env) {
  const now = Date.now();
  const body = {
    uses: 1,
    expireTime: new Date(now + 12 * 60e3).toISOString(),            // la llamada se corta sola a los 8 min
    newSessionExpireTime: new Date(now + 90e3).toISOString()        // hay que empezar la llamada en 90 s
  };
  const tries = [['v1alpha', body], ['v1alpha', { authToken: body }], ['v1beta', body], ['v1beta', { authToken: body }]];
  if (GOOD) tries.unshift(GOOD.map((x, i) => (i === 1 ? (GOOD[2] ? { authToken: body } : body) : x)).slice(0, 2));
  let last = '';
  for (const [ver, b] of tries) {
    const r = await fetch(`${API}/${ver}/auth_tokens`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      body: JSON.stringify(b)
    });
    if (r.ok) {
      const j = await r.json();
      if (j.name) { GOOD = [ver, b, !!b.authToken]; return { token: j.name, ver }; }
    }
    last = ver + ' ' + r.status + ' ' + (await r.text()).slice(0, 200);
  }
  console.log('createToken falló:', last);
  throw new Error(env.DEBUG ? last : 'token');
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), origin = req.headers.get('Origin') || '';
    const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(x => x.trim().replace(/\/+$/, '')).filter(Boolean);
    const cors = { 'Access-Control-Allow-Origin': origin, 'Vary': 'Origin', 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };

    if (url.pathname === '/health') return json({ ok: true, hasKey: !!env.GEMINI_API_KEY, origins: allowed.length });
    if (!allowed.length) return json({ error: 'Falta configurar ALLOWED_ORIGINS' }, 500);
    if (!origin || !allowed.includes(origin)) return json({ error: 'origen no permitido' }, 403);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (req.method !== 'POST') return json({ error: 'método no permitido' }, 405, cors);
    if (!env.GEMINI_API_KEY) return json({ error: 'servicio sin configurar' }, 500, cors);

    const ip = req.headers.get('CF-Connecting-IP') || 'x';

    if (url.pathname === '/token') {
      if (limited(ip, 'tok', 5, 10 * 60e3)) return json({ error: 'demasiados intentos' }, 429, cors);
      try { return json(await createToken(env), 200, cors); }
      catch (e) { return json({ error: 'no se pudo crear el permiso' }, 502, cors); }
    }

    if (url.pathname === '/chat') {
      if (limited(ip, 'chat', 40, 10 * 60e3)) return json({ error: 'demasiados mensajes' }, 429, cors);
      const raw = await req.text();
      if (raw.length > 150000) return json({ error: 'mensaje demasiado largo' }, 413, cors);
      let b; try { b = JSON.parse(raw); } catch (e) { return json({ error: 'json inválido' }, 400, cors); }
      let model = String(b.model || '');
      if (!/^gemini-[A-Za-z0-9._-]+$/.test(model)) model = env.CHAT_MODEL || 'gemini-2.5-flash';
      delete b.model;
      const r = await fetch(`${API}/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
        body: JSON.stringify(b)
      });
      return new Response(await r.text(), { status: r.status, headers: { 'Content-Type': 'application/json', ...cors } });
    }
    return json({ error: 'no encontrado' }, 404, cors);
  }
};
