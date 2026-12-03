/* Código compartilhado das funções do servidor (Vercel): banco Neon, sessão e senhas */
import { neon } from '@neondatabase/serverless';
import crypto from 'node:crypto';

// o Vercel pode criar a variável com outro prefixo (ex.: STORAGE_URL); procura qualquer uma que aponte para o Postgres
const isPg = (v) => /^postgres(ql)?:///.test(v || '');
const DB_URL = [process.env.DATABASE_URL, process.env.POSTGRES_URL, process.env.STORAGE_URL, process.env.DATABASE_URL_UNPOOLED].find(isPg)
  || Object.keys(process.env).filter((k) => /_URL$/.test(k) && !/UNPOOLED|NO_SSL|PRISMA/.test(k)).map((k) => process.env[k]).find(isPg)
  || '';
export const sql = DB_URL ? neon(DB_URL) : null;
const SECRET = process.env.SESSION_SECRET || crypto.createHash('sha256').update('cifra-studio:' + DB_URL).digest('hex');
const COOKIE = 'cifra_session';
const MAX_AGE = 60 * 60 * 24 * 60; // 60 dias

// ---------- tabelas (criadas sozinhas na primeira vez) ----------
let ready = null;
export function ensureSchema() {
  if (!ready) {
    ready = (async () => {
      await sql`create table if not exists cifra_users (
        id uuid primary key default gen_random_uuid(),
        email text unique not null,
        name text,
        pass text not null,
        created_at timestamptz not null default now())`;
      await sql`create sequence if not exists cifra_rev`;
      await sql`create table if not exists cifra_folders (
        user_id uuid not null references cifra_users(id) on delete cascade,
        id text not null,
        name text not null default '',
        parent_id text,
        created_at bigint,
        deleted boolean not null default false,
        rev bigint not null default nextval('cifra_rev'),
        primary key (user_id, id))`;
      await sql`create table if not exists cifra_songs (
        user_id uuid not null references cifra_users(id) on delete cascade,
        id text not null,
        folder_id text,
        title text,
        artist text,
        data jsonb not null default '{}'::jsonb,
        updated_at bigint not null default 0,
        deleted boolean not null default false,
        rev bigint not null default nextval('cifra_rev'),
        primary key (user_id, id))`;
      await sql`create index if not exists cifra_songs_rev on cifra_songs (user_id, rev)`;
      await sql`create index if not exists cifra_folders_rev on cifra_folders (user_id, rev)`;
      await sql`alter table cifra_users add column if not exists presets_done boolean not null default false`;
      await sql`alter table cifra_users add column if not exists avatar text`;
      await sql`alter table cifra_folders add column if not exists image text`;
      await sql`alter table cifra_songs add column if not exists is_public boolean not null default false`;
      await sql`create index if not exists cifra_songs_public on cifra_songs (is_public, updated_at desc) where is_public`;
    })().catch((e) => { ready = null; throw e; });
  }
  return ready;
}

// ---------- pastas sugeridas (criadas uma única vez por conta) ----------
export const PRESET_FOLDERS = [
  { id: 'preset-can', name: 'Consigo tocar' },
  { id: 'preset-want', name: 'Quero tocar' },
  { id: 'preset-fav', name: 'Favoritas' },
];
export async function ensurePresets(uid) {
  const r = await sql`update cifra_users set presets_done = true where id = ${uid} and presets_done = false returning id`;
  if (!r.length) return;
  let t = Date.now();
  for (const f of PRESET_FOLDERS) {
    await sql`insert into cifra_folders (user_id, id, name, parent_id, created_at, deleted, rev)
      values (${uid}, ${f.id}, ${f.name}, null, ${t++}, false, nextval('cifra_rev')) on conflict (user_id, id) do nothing`;
  }
}

// ---------- senhas ----------
export function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}
export function checkPassword(pw, stored) {
  const [kind, s, h] = String(stored || '').split('$');
  if (kind !== 'scrypt' || !s || !h) return false;
  const expected = Buffer.from(h, 'base64');
  const got = crypto.scryptSync(pw, Buffer.from(s, 'base64'), expected.length);
  return crypto.timingSafeEqual(expected, got);
}

// ---------- sessão em cookie assinado ----------
const b64u = (buf) => Buffer.from(buf).toString('base64url');
function sign(payload) {
  const body = b64u(JSON.stringify(payload));
  const mac = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  return body + '.' + mac;
}
function verify(token) {
  if (!token || !token.includes('.')) return null;
  const [body, mac] = token.split('.');
  const good = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  if (mac.length !== good.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(good))) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString());
    return p.exp > Date.now() ? p : null;
  } catch (e) { return null; }
}
function cookies(req) {
  const out = {};
  String(req.headers.cookie || '').split(';').forEach((c) => { const i = c.indexOf('='); if (i > 0) out[c.slice(0, i).trim()] = decodeURIComponent(c.slice(i + 1).trim()); });
  return out;
}
export function setSession(res, userId) {
  const token = sign({ uid: userId, exp: Date.now() + MAX_AGE * 1000 });
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${MAX_AGE}`);
}
export function clearSession(res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
}
export function sessionUser(req) {
  const p = verify(cookies(req)[COOKIE]);
  return p ? p.uid : null;
}

// ---------- utilidades ----------
export function send(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}
export async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch (e) { return {}; } }
  const chunks = [];
  for await (const c of req) chunks.push(c);
  try { return JSON.parse(Buffer.concat(chunks).toString() || '{}'); } catch (e) { return {}; }
}
export const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name || '', avatar: u.avatar || null });
export const okImg = (v) => (typeof v === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(v) && v.length < 400000 ? v : null);
