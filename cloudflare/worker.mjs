// Bot Objectifs chez Cloudflare : marche même quand le PC est éteint.
// - Telegram appelle /telegram (webhook) à chaque message ou bouton.
// - Le cron (toutes les 5 min) déclenche les rappels.
// - Le PC se synchronise via /sync (clé SYNC_SECRET).
// Toutes les données vivent dans un seul Durable Object (« Store »), qui traite les demandes une par une.
// Secrets à créer dans Cloudflare : BOT_TOKEN (jeton @BotFather) et SYNC_SECRET (la clé affichée dans l'app).
import { createBot, DEFAULT_STATE } from '../bot/core.mjs';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

async function sha256(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
// clé que Telegram renvoie avec chaque message : prouve que l'appel vient bien de Telegram
export const webhookSecret = async (env) => (await sha256(`objectifs:${env.BOT_TOKEN}:${env.SYNC_SECRET}`)).slice(0, 48);

function sameText(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const authorized = (req, env) => !!env.SYNC_SECRET && env.SYNC_SECRET.length >= 32 && sameText(req.headers.get('Authorization') || '', `Bearer ${env.SYNC_SECRET}`);

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const store = () => env.STORE.get(env.STORE.idFromName('main'));
    if (url.pathname === '/') return new Response('Objectifs : le bot tourne.', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    if (url.pathname === '/telegram' && req.method === 'POST') {
      if (!sameText(req.headers.get('X-Telegram-Bot-Api-Secret-Token') || '', await webhookSecret(env))) return new Response('forbidden', { status: 403 });
      return store().fetch(new Request('https://store/telegram', { method: 'POST', body: await req.text() }));
    }
    if (['/health', '/sync', '/setup', '/teardown'].includes(url.pathname)) {
      if (!authorized(req, env)) return json({ error: 'Clé de synchro refusée' }, 401);
      const r = new Request(`https://store${url.pathname}${url.search}`, { method: req.method, body: ['GET', 'HEAD'].includes(req.method) ? undefined : await req.text(), headers: { 'X-Origin': url.origin } });
      return store().fetch(r);
    }
    return new Response('not found', { status: 404 });
  },
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(env.STORE.get(env.STORE.idFromName('main')).fetch(new Request('https://store/tick', { method: 'POST' })));
  },
};

export class Store {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; this.storage = ctx.storage; }

  async api(method, body) {
    if (!this.env.BOT_TOKEN) throw new Error('Secret BOT_TOKEN manquant');
    const r = await fetch(`https://api.telegram.org/bot${this.env.BOT_TOKEN}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
    const j = await r.json().catch(() => ({}));
    if (!j.ok) throw new Error(j.description || `HTTP ${r.status}`);
    return j.result;
  }
  async state() { return { ...DEFAULT_STATE, ...((await this.storage.get('state')) || {}) }; }
  bot(state) {
    const storage = this.storage;
    return createBot({
      api: (m, b) => this.api(m, b),
      chatId: state.chatId,
      store: {
        async load() { return { data: (await storage.get('data')) || null, state: { ...DEFAULT_STATE, ...((await storage.get('state')) || {}) } }; },
        async save(data, st, changed) {
          await storage.put('state', st);
          if (changed) await storage.put({ data, rev: ((await storage.get('rev')) || 0) + 1 });
        },
      },
    });
  }

  async fetch(req) {
    const url = new URL(req.url), p = url.pathname;
    const state = await this.state();
    const ready = state.chatId && (await this.storage.get('data'));
    try {
      if (p === '/telegram') {
        const u = JSON.parse(await req.text());
        if (ready && u.update_id > (state.lastUpdate || 0)) {
          await this.storage.put('state', { ...state, lastUpdate: u.update_id });
          await this.bot(state).handleUpdate(u);
        }
        return json({ ok: true }); // toujours 200 : sinon Telegram renvoie le même message en boucle
      }
      if (p === '/tick') { if (ready) await this.bot(state).tick(); return json({ ok: true }); }
      if (p === '/health') {
        let bot = null; try { bot = (await this.api('getMe')).username; } catch (e) { bot = { error: e.message }; }
        return json({ ok: true, bot, rev: (await this.storage.get('rev')) || 0, chatId: !!state.chatId });
      }
      if (p === '/sync' && req.method === 'GET') {
        const rev = (await this.storage.get('rev')) || 0;
        if (url.searchParams.get('since') === String(rev)) return json({ rev, same: true, evening: state.evening });
        return json({ rev, data: (await this.storage.get('data')) || null, evening: state.evening });
      }
      if (p === '/sync' && req.method === 'PUT') {
        const b = JSON.parse(await req.text()), rev = (await this.storage.get('rev')) || 0;
        if (b.evening >= 18 && b.evening <= 23) await this.storage.put('state', { ...state, evening: b.evening });
        if (!b.data) return json({ rev });
        if (b.baseRev !== rev) return json({ error: 'stale', rev, data: (await this.storage.get('data')) || null }, 409);
        if (!b.data.goal) return json({ error: 'données invalides' }, 400);
        await this.storage.put({ data: b.data, rev: rev + 1 });
        return json({ rev: rev + 1 });
      }
      if (p === '/setup' && req.method === 'POST') {
        const b = JSON.parse(await req.text());
        if (!b.chatId) return json({ error: 'chatId manquant' }, 400);
        await this.storage.put('state', { ...state, chatId: b.chatId, ...(b.evening ? { evening: b.evening } : {}) });
        await this.api('setWebhook', { url: `${req.headers.get('X-Origin')}/telegram`, secret_token: await webhookSecret(this.env), allowed_updates: ['message', 'callback_query'], max_connections: 1 });
        await this.bot({ ...state, chatId: b.chatId }).setup();
        return json({ ok: true });
      }
      if (p === '/teardown' && req.method === 'POST') { await this.api('deleteWebhook', {}); return json({ ok: true }); }
      return json({ error: 'not found' }, 404);
    } catch (e) {
      return json({ error: String(e.message || e) }, p === '/telegram' || p === '/tick' ? 200 : 500);
    }
  }
}
