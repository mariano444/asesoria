# Guía de publicación (30 minutos, sin programar)

Necesitás 3 cosas: una API key de Gemini, una cuenta gratuita de Cloudflare y tu hosting actual (con HTTPS).

## 1. API key de Gemini
1. Entrá a https://aistudio.google.com → "Get API key" → creá una key.
2. Activá facturación y **poné un límite de gasto mensual** (la voz automática consume cuota en cada visita).

## 2. Servicio seguro (guarda la key para que no quede en la página)
1. En https://dash.cloudflare.com → **Workers & Pages → Create → Create Worker** → ponele un nombre (ej: `asesor-agencia`) → Deploy.
2. **Edit code** → borrá todo, pegá el contenido de `worker.js` → Deploy.
3. **Settings → Variables and Secrets** → agregá:
   - `GEMINI_API_KEY` (tipo **Secret**) = tu API key.
   - `ALLOWED_ORIGINS` (tipo Text) = el dominio de tu página con https, ej: `https://www.tuagencia.com.ar` (si hay más de uno, separados por coma).
   - `CHAT_MODEL` (opcional) = modelo de chat, ej: `gemini-2.5-flash`.
4. Probá abriendo `https://TU-WORKER.workers.dev/health`: tiene que decir `"hasKey":true`.

## 3. Configurar el asesor
1. Abrí `admin.html` **desde tu computadora** (doble clic; no lo subas al hosting).
2. Completá: nombre de la agencia, WhatsApp, vendedor, planes y, en "Conexión con Gemini", la **URL de tu worker**.
3. Revisá el modelo de chat (el de voz `gemini-3.1-flash-live-preview` figura en la documentación de Google).
4. "Ver vista previa" para probar y luego **Descargar config.json**.

## 4. Subir al hosting
Subí a la misma carpeta, con HTTPS: `index.html` y `config.json`. (No subas `admin.html`.)

## 5. Prueba final (hacela en el celular y en la computadora)
- Al abrir la página aparece el permiso del micrófono; al aceptar, la asesora saluda y explica el sistema.
- Preguntale por un auto para trabajar con un presupuesto: debe mostrar tarjetas con modelos y precios.
- Decile "no, nada más, gracias": se despide y la llamada se corta sola.
- Quedate en silencio: pregunta si tenés otra duda y luego corta.
- Tocá "Quiero empezar": abre WhatsApp con tus datos.
- Rechazá el micrófono: tiene que seguir funcionando por escrito.

## Mantenimiento
- **Precios de autos**: están en `index.html` (lista `CARS`) y cambian todos los meses. Actualizalos una vez por mes o pegá un catálogo propio en el admin.
- **Límites por IP**: el worker limita 5 llamadas y 40 mensajes cada 10 minutos por IP, pero en memoria. Para un límite firme, agregá una regla de Rate Limiting en Cloudflare (Security → WAF → Rate limiting) sobre `/token`.
- **Costos**: mirá el consumo en Google AI Studio la primera semana.
