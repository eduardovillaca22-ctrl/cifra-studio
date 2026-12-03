/* /api/public — músicas públicas de todos os usuários (só leitura)
   GET ?q=texto        -> lista (busca em título, artista e letra)
   GET ?owner=&id=     -> uma música completa */
import { sql, ensureSchema, sessionUser, send } from '../lib/server.js';

export default async function handler(req, res) {
  if (!sql) return send(res, 503, { error: 'Banco de dados não configurado no servidor.' });
  const uid = sessionUser(req);
  if (!uid) return send(res, 401, { error: 'not logged' });
  if (req.method !== 'GET') return send(res, 405, { error: 'Método não permitido' });
  try {
    await ensureSchema();
    const url = new URL(req.url, 'http://x');
    const owner = url.searchParams.get('owner');
    const id = url.searchParams.get('id');
    if (owner && id) {
      const r = await sql`select s.user_id, s.id, s.data, s.updated_at, u.name
        from cifra_songs s join cifra_users u on u.id = s.user_id
        where s.user_id = ${owner} and s.id = ${id} and s.is_public and not s.deleted`;
      if (!r.length) return send(res, 404, { error: 'not public' });
      return send(res, 200, { ok: true, song: { owner: r[0].user_id, ownerName: r[0].name || 'Autor', id: r[0].id, updatedAt: Number(r[0].updated_at), data: r[0].data } });
    }
    const q = (url.searchParams.get('q') || '').trim().slice(0, 80);
    const like = '%' + q.replace(/[%_\\]/g, (m) => '\\' + m) + '%';
    const rows = q
      ? await sql`select s.user_id, s.id, s.title, s.artist, s.data->>'key' as key, s.data->>'cover' as cover, s.updated_at, u.name
          from cifra_songs s join cifra_users u on u.id = s.user_id
          where s.is_public and not s.deleted and (s.title ilike ${like} or s.artist ilike ${like} or s.data::text ilike ${like})
          order by s.updated_at desc limit 40`
      : await sql`select s.user_id, s.id, s.title, s.artist, s.data->>'key' as key, s.data->>'cover' as cover, s.updated_at, u.name
          from cifra_songs s join cifra_users u on u.id = s.user_id
          where s.is_public and not s.deleted order by s.updated_at desc limit 40`;
    return send(res, 200, { ok: true, songs: rows.map((r) => ({ owner: r.user_id, ownerName: r.name || 'Autor', id: r.id, title: r.title || 'Sem título', artist: r.artist || '', key: r.key || '', cover: r.cover || null, updatedAt: Number(r.updated_at), mine: r.user_id === uid })) });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Erro no servidor' });
  }
}
