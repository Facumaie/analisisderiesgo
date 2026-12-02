// netlify/functions/posiciones.js
// Tabla de posiciones desde la API pública de ESPN, normalizada para la app AIR.
//   GET /.netlify/functions/posiciones?liga=arg.1
//   → { liga, actualizado, filas:[{ equipo, pos, pts, pj, nota, grupo }] }
// Soporta ligas con varias zonas (Liga Profesional y Primera Nacional): cada fila trae "grupo".
const LIGAS = new Set(['arg.1', 'arg.2', 'arg.3', 'arg.4', 'arg.5']);
const BASE = 'https://site.api.espn.com/apis/v2/sports/soccer';

const resp = (status, body, extra = {}) => ({
  statusCode: status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', ...extra },
  body: JSON.stringify(body),
});

async function pedir(url, intentos = 2) {
  let ultimo;
  for (let i = 0; i < intentos; i++) {
    try {
      const r = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; AIR-DSED/3.2)', Accept: 'application/json' },
        signal: AbortSignal.timeout(9000),
      });
      if (!r.ok) throw new Error(`ESPN respondió ${r.status}`);
      return await r.json();
    } catch (e) {
      ultimo = e;
      if (i < intentos - 1) await new Promise((res) => setTimeout(res, 700));
    }
  }
  throw ultimo;
}

const stat = (stats, ...nombres) => {
  for (const n of nombres) {
    const s = (stats || []).find((x) => x.name === n || x.type === n);
    if (s && s.value != null) return s.value;
  }
  return null;
};

exports.handler = async (event) => {
  const liga = (event.queryStringParameters || {}).liga;
  if (!LIGAS.has(liga)) return resp(400, { error: 'Liga no soportada' });
  try {
    const data = await pedir(`${BASE}/${liga}/standings`);
    const grupos = Array.isArray(data.children) && data.children.length ? data.children : [data];
    const filas = [];
    for (const g of grupos) {
      const entradas = g.standings?.entries || [];
      const grupo = grupos.length > 1 ? String(g.name || g.abbreviation || '').replace(/^Group\s+/i, 'Zona ') : '';
      entradas.forEach((e, i) => {
        const equipo = e.team?.displayName || e.team?.name;
        if (!equipo) return;
        filas.push({
          equipo,
          pos: Number(stat(e.stats, 'rank')) || i + 1,
          pts: Number(stat(e.stats, 'points')) || 0,
          pj: Number(stat(e.stats, 'gamesPlayed')) || 0,
          nota: e.note?.description || '',
          grupo,
        });
      });
    }
    if (!filas.length) return resp(502, { error: 'ESPN no devolvió posiciones para esta liga' });
    // 5 min en el navegador, 15 min en el CDN de Netlify: no se le pega a ESPN en cada consulta
    return resp(200, { liga, actualizado: new Date().toISOString(), filas }, {
      'Cache-Control': 'public, max-age=300, s-maxage=900',
    });
  } catch (e) {
    return resp(502, { error: 'No se pudo consultar ESPN: ' + e.message });
  }
};
