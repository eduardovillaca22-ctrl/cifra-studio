/* /api/sync — baixa o que mudou (GET ?since=rev) e envia alterações (POST) */
import { sql, ensureSchema, sessionUser, send, readBody, okImg } from '../lib/server.js';

const MAX_ITEMS = 300;

export default async function handler(req, res) {
  if (!sql) return send(res, 503, { error: 'Banco de dados não configurado no servidor.' });
  const uid = sessionUser(req);
  if (!uid) return send(res, 401, { error: 'not logged' });
  try {
    await ensureSchema();
    if (req.method === 'GET') {
      const since = Math.max(0, parseInt(req.query && req.query.since, 10) || parseInt(new URL(req.url, 'http://x').searchParams.get('since'), 10) || 0);
      const songs = await sql`select id, data, updated_at, deleted, rev from cifra_songs where user_id = ${uid} and rev > ${since} order by rev`;
      const folders = await sql`select id, name, parent_id, created_at, image, deleted, rev from cifra_folders where user_id = ${uid} and rev > ${since} order by rev`;
      let rev = since;
      const s = songs.map((r) => { rev = Math.max(rev, Number(r.rev)); return { id: r.id, data: r.deleted ? null : r.data, updatedAt: Number(r.updated_at), deleted: r.deleted }; });
      const f = folders.map((r) => { rev = Math.max(rev, Number(r.rev)); return { id: r.id, name: r.name, parentId: r.parent_id, createdAt: Number(r.created_at) || 0, image: r.image || null, deleted: r.deleted }; });
      return send(res, 200, { ok: true, rev, songs: s, folders: f });
    }
    if (req.method !== 'POST') return send(res, 405, { error: 'Método não permitido' });
    if (!String(req.headers['content-type'] || '').includes('application/json')) return send(res, 415, { error: 'Envie JSON' });

    const b = await readBody(req);
    const songs = Array.isArray(b.songs) ? b.songs.slice(0, MAX_ITEMS) : [];
    const folders = Array.isArray(b.folders) ? b.folders.slice(0, MAX_ITEMS) : [];
    const delSongs = (Array.isArray(b.deleteSongs) ? b.deleteSongs : []).map(String).slice(0, MAX_ITEMS);
    const delFolders = (Array.isArray(b.deleteFolders) ? b.deleteFolders : []).map(String).slice(0, MAX_ITEMS);

    for (const f of folders) {
      if (!f || !f.id) continue;
      await sql`insert into cifra_folders (user_id, id, name, parent_id, created_at, image, deleted, rev)
        values (${uid}, ${String(f.id)}, ${String(f.name || '').slice(0, 200)}, ${f.parentId || null}, ${Number(f.createdAt) || Date.now()}, ${okImg(f.image)}, false, nextval('cifra_rev'))
        on conflict (user_id, id) do update set name = excluded.name, parent_id = excluded.parent_id, image = excluded.image, deleted = false, rev = nextval('cifra_rev')`;
    }
    for (const s of songs) {
      if (!s || !s.id) continue;
      const updated = Number(s.updatedAt) || Date.now();
      // só o autor publica: cópias salvas de músicas de outras pessoas nunca ficam públicas
      const isPublic = s.visibility === 'public' && (!s.owner || s.owner.id === uid) && !s.ref;
      // vence a versão mais recente (se outro aparelho salvou depois, a dele fica)
      await sql`insert into cifra_songs (user_id, id, folder_id, title, artist, data, updated_at, is_public, deleted, rev)
        values (${uid}, ${String(s.id)}, ${s.folderId || null}, ${String(s.title || '').slice(0, 300)}, ${String(s.artist || '').slice(0, 300)}, ${JSON.stringify(s)}::jsonb, ${updated}, ${isPublic}, false, nextval('cifra_rev'))
        on conflict (user_id, id) do update set folder_id = excluded.folder_id, title = excluded.title, artist = excluded.artist, data = excluded.data, is_public = excluded.is_public,
          updated_at = excluded.updated_at, deleted = false, rev = nextval('cifra_rev')
        where cifra_songs.updated_at <= excluded.updated_at`;
    }
    if (delSongs.length) await sql`update cifra_songs set deleted = true, is_public = false, data = '{}'::jsonb, rev = nextval('cifra_rev') where user_id = ${uid} and id = any(${delSongs}::text[])`;
    if (delFolders.length) await sql`update cifra_folders set deleted = true, rev = nextval('cifra_rev') where user_id = ${uid} and id = any(${delFolders}::text[])`;
    return send(res, 200, { ok: true });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Erro no servidor' });
  }
}
