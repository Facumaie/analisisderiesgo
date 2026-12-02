// netlify/functions/rss-proxy.js
// Proxy de feeds RSS/Atom para la solapa Noticias (evita CORS sin usar proxies públicos de terceros).
//   GET /.netlify/functions/rss-proxy?url=<feed codificado>
// Solo permite los hosts que la app realmente usa (lista blanca) y limita tamaño y tiempo.
const PERMITIDOS = new Set(['news.google.com', 'www.reddit.com']);
const MAX_BYTES = 2 * 1024 * 1024;

const texto = (status, body, extra = {}) => ({
  statusCode: status,
  headers: { 'Content-Type': 'text/plain; charset=utf-8', ...extra },
  body,
});

exports.handler = async (event) => {
  let destino;
  try {
    destino = new URL((event.queryStringParameters || {}).url || '');
  } catch (e) {
    return texto(400, 'URL inválida');
  }
  if (destino.protocol !== 'https:' || !PERMITIDOS.has(destino.hostname)) return texto(403, 'Host no permitido');

  try {
    const r = await fetch(destino, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; AIR-DSED/3.2; +rss)',
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*',
      },
      signal: AbortSignal.timeout(9000),
      redirect: 'follow',
    });
    if (!r.ok) return texto(r.status === 404 ? 404 : 502, `El origen respondió ${r.status}`);
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > MAX_BYTES) return texto(502, 'Respuesta demasiado grande');
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=300, s-maxage=600' },
      body: buf.toString('utf8'),
    };
  } catch (e) {
    return texto(502, 'No se pudo obtener el feed: ' + e.message);
  }
};
