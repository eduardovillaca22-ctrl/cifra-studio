/* /api/auth — criar conta, entrar, sair, ver e atualizar a conta */
import { sql, ensureSchema, ensurePresets, hashPassword, checkPassword, setSession, clearSession, sessionUser, send, readBody, publicUser, okImg } from '../lib/server.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export default async function handler(req, res) {
  if (!sql) return send(res, 503, { error: 'Banco de dados não configurado no servidor.' });
  try {
    await ensureSchema();
    if (req.method === 'GET') {
      const uid = sessionUser(req);
      if (!uid) return send(res, 200, { ok: true, user: null });
      const rows = await sql`select id, email, name, avatar from cifra_users where id = ${uid}`;
      if (rows[0]) await ensurePresets(uid);
      return send(res, 200, { ok: true, user: rows[0] ? publicUser(rows[0]) : null });
    }
    if (req.method !== 'POST') return send(res, 405, { error: 'Método não permitido' });
    if (!String(req.headers['content-type'] || '').includes('application/json')) return send(res, 415, { error: 'Envie JSON' });

    const b = await readBody(req);
    const email = String(b.email || '').trim().toLowerCase();
    const password = String(b.password || '');

    switch (b.action) {
      case 'signup': {
        if (!EMAIL_RE.test(email)) return send(res, 400, { error: 'invalid email' });
        if (password.length < 6) return send(res, 400, { error: 'at least 6' });
        const name = String(b.name || '').trim().slice(0, 80) || email.split('@')[0];
        const exists = await sql`select 1 from cifra_users where email = ${email}`;
        if (exists.length) return send(res, 409, { error: 'already registered' });
        const rows = await sql`insert into cifra_users (email, name, pass) values (${email}, ${name}, ${hashPassword(password)}) returning id, email, name, avatar`;
        await ensurePresets(rows[0].id);
        setSession(res, rows[0].id);
        return send(res, 200, { ok: true, user: publicUser(rows[0]) });
      }
      case 'login': {
        const rows = await sql`select id, email, name, avatar, pass from cifra_users where email = ${email}`;
        if (!rows.length || !checkPassword(password, rows[0].pass)) { await wait(400); return send(res, 401, { error: 'invalid login credentials' }); }
        await ensurePresets(rows[0].id);
        setSession(res, rows[0].id);
        return send(res, 200, { ok: true, user: publicUser(rows[0]) });
      }
      case 'logout':
        clearSession(res);
        return send(res, 200, { ok: true });
      case 'update': {
        const uid = sessionUser(req);
        if (!uid) return send(res, 401, { error: 'not logged' });
        const rows = await sql`select id, email, name, pass from cifra_users where id = ${uid}`;
        if (!rows.length) return send(res, 401, { error: 'not logged' });
        if (b.newPassword) {
          if (String(b.newPassword).length < 6) return send(res, 400, { error: 'at least 6' });
          if (!checkPassword(String(b.currentPassword || ''), rows[0].pass)) { await wait(400); return send(res, 401, { error: 'wrong current password' }); }
          await sql`update cifra_users set pass = ${hashPassword(String(b.newPassword))} where id = ${uid}`;
        }
        if (typeof b.name === 'string' && b.name.trim()) await sql`update cifra_users set name = ${b.name.trim().slice(0, 80)} where id = ${uid}`;
        if ('avatar' in b) await sql`update cifra_users set avatar = ${okImg(b.avatar)} where id = ${uid}`;
        const u = await sql`select id, email, name, avatar from cifra_users where id = ${uid}`;
        return send(res, 200, { ok: true, user: publicUser(u[0]) });
      }
      default:
        return send(res, 400, { error: 'Ação desconhecida' });
    }
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Erro no servidor' });
  }
}
