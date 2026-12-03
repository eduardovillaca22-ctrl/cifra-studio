/* /api/health — diagnóstico: versão do Node, nomes das variáveis de banco (sem valores) e se o banco responde */
export default async function handler(req, res) {
  const out = { node: process.version, dbVars: Object.keys(process.env).filter((k) => /(_URL|DATABASE|POSTGRES|PG)/.test(k) && !/^VERCEL/.test(k)).sort() };
  try {
    const m = await import('../lib/server.js');
    out.libLoaded = true;
    out.hasDb = !!m.sql;
    if (m.sql) {
      const r = await m.sql`select 1 as ok`;
      out.dbOk = r[0].ok === 1;
      await m.ensureSchema();
      out.schemaOk = true;
    }
  } catch (e) {
    out.error = String((e && e.stack) || e).split('\n').slice(0, 6).join('\n').replace(/postgres(ql)?:\/\/[^\s'"]+/g, 'postgres://***');
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(out, null, 2));
}
