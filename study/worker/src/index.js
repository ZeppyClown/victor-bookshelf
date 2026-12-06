import '../../data/town.js';
import '../../js/api.js';
/* Outpost Worker + Durable Object `World` (single instance "main").
   Public-hosting rules:
   - Reads are public: GET /api/state (anyone can watch the outpost).
   - Every mutating route needs `Authorization: Bearer <password>`, checked against the secret OUTPOST_PASSWORD with a
     constant-time compare. POST /api/unlock only checks the password (the desk's "Unlock" button): {ok: true|false}.
     No secret set: mutations get 503 in production; they are allowed in dev (DEV_TIME_SCALE set, or the request is to
     localhost / 127.0.0.1, i.e. `wrangler dev`).
   - Failed auth is rate-limited per client IP: 10 per minute (fixed window, kept in DO storage), then 429.
   - CORS: only https://zeppyclown.github.io, http://127.0.0.1:* and http://localhost:* get Access-Control-Allow-Origin.
   - /api/debug/raw only exists when DEV_TIME_SCALE is set. */
const ORIGINS = [/^https:\/\/zeppyclown\.github\.io$/, /^http:\/\/127\.0\.0\.1(:\d+)?$/, /^http:\/\/localhost(:\d+)?$/];
const FAIL_MAX = 10, FAIL_WINDOW = 60000;
const scaleOf = env => env.DEV_TIME_SCALE ? Number(env.DEV_TIME_SCALE) : 1;

export function corsHeaders(request) {
  const origin = request.headers.get('Origin'), h = {
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '600', Vary: 'Origin'};
  if (origin && ORIGINS.some(r => r.test(origin))) h['Access-Control-Allow-Origin'] = origin;
  return h;
}
const json = (request, data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), {status, headers: {...corsHeaders(request), 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extra}});

export const isDev = (env, url) => !!env.DEV_TIME_SCALE || ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname);
export const isMutation = method => !['GET', 'HEAD', 'OPTIONS'].includes(method);

// Constant-time: compare SHA-256 digests (fixed length, so the password length doesn't leak either).
export async function samePassword(given, secret) {
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([given, secret].map(x => crypto.subtle.digest('SHA-256', enc.encode(String(x)))));
  if (crypto.subtle.timingSafeEqual) return crypto.subtle.timingSafeEqual(a, b);
  const x = new Uint8Array(a), y = new Uint8Array(b); let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}
const bearer = request => { const m = /^Bearer (.+)$/.exec(request.headers.get('Authorization') || ''); return m ? m[1] : null; };

export class World {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; }

  // null = go ahead; otherwise the error Response.
  async authorize(request, now) {
    const secret = this.env.OUTPOST_PASSWORD;
    if (!secret) {
      if (isDev(this.env, request.url)) return null;
      return json(request, {error: 'This desk is read-only: no password is configured on the server.'}, 503);
    }
    const ip = request.headers.get('CF-Connecting-IP') || 'local';
    const fails = await this.ctx.storage.get('authFails') || {};
    for (const k of Object.keys(fails)) if (now - fails[k].t >= FAIL_WINDOW) delete fails[k];
    const mine = fails[ip];
    if (mine && mine.n >= FAIL_MAX) {
      return json(request, {error: 'Too many wrong passwords. Try again in a minute.'}, 429, {'Retry-After': String(Math.ceil((mine.t + FAIL_WINDOW - now) / 1000))});
    }
    const given = bearer(request);
    if (given && await samePassword(given, secret)) {
      if (mine) { delete fails[ip]; await this.ctx.storage.put('authFails', fails); }
      return null;
    }
    fails[ip] = mine ? {n: mine.n + 1, t: mine.t} : {n: 1, t: now};
    await this.ctx.storage.put('authFails', fails);
    return json(request, {error: given ? 'Wrong password.' : 'Unlock the desk to make changes.'}, 401, {'WWW-Authenticate': 'Bearer'});
  }

  async handle(request) {
    const now = Date.now(), scale = scaleOf(this.env), path = new URL(request.url).pathname;
    // Dev-only: the stored world exactly as the last writer left it, with NO reconcile and no write.
    // Only exists when DEV_TIME_SCALE is set (wrangler dev); used by tests/server-api.mjs to prove alarms work alone.
    if (path === '/api/debug/raw' && this.env.DEV_TIME_SCALE && request.method === 'GET') {
      return json(request, {now, world: await this.ctx.storage.get('world') || null, alarm: await this.ctx.storage.getAlarm()});
    }
    if (isMutation(request.method)) {
      const denied = await this.authorize(request, now);
      // POST /api/unlock only checks the password. A wrong one is a normal answer there ({ok:false}, still counted
      // by the rate limit), so the desk's unlock form doesn't log a failed request; every other route answers 401.
      if (path === '/api/unlock' && request.method === 'POST') {
        if (denied && denied.status === 401) return json(request, {ok: false, error: (await denied.json()).error});
        return denied || json(request, {ok: true});
      }
      if (denied) return denied;
    }
    const s = await this.ctx.storage.get('world') || globalThis.StudyRules.initial(now);
    globalThis.StudyRules.reconcile(s, now, scale);
    let result, status = 200;
    try {
      let body = {};
      if (!['GET', 'HEAD'].includes(request.method)) {
        const text = await request.text();
        try { body = text.trim() ? JSON.parse(text) : {}; } catch { throw Object.assign(new Error('Invalid JSON'), {status: 400}); }
        if (!body || typeof body !== 'object' || Array.isArray(body)) throw Object.assign(new Error('Invalid JSON'), {status: 400});
      }
      result = globalThis.StudyRules.run(s, request.method, path, body, now, scale);
    } catch (e) { status = e.status || 500; result = {error: e.message}; }
    // Tell the desk whether it can edit: 'required' (send the password), 'open' (dev, no password set),
    // 'off' (production with no password set: read-only for everyone). Not stored.
    if (result && result.session) result.auth = this.env.OUTPOST_PASSWORD ? 'required' : isDev(this.env, request.url) ? 'open' : 'off';
    await this.ctx.storage.put('world', s);
    if (s.session.phaseEndsAt) await this.ctx.storage.setAlarm(s.session.phaseEndsAt); else await this.ctx.storage.deleteAlarm();
    return json(request, result, status);
  }
  async fetch(request) { return this.ctx.blockConcurrencyWhile(() => this.handle(request)); }
  // Phase changes happen here even with no tab open: focus end -> break, break end -> idle.
  async alarm() {
    await this.ctx.blockConcurrencyWhile(async () => {
      const s = await this.ctx.storage.get('world');
      if (!s) return;
      globalThis.StudyRules.reconcile(s, Date.now(), scaleOf(this.env));
      await this.ctx.storage.put('world', s);
      if (s.session.phaseEndsAt) await this.ctx.storage.setAlarm(s.session.phaseEndsAt);
    });
  }
}
export default {
  fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, {status: 204, headers: corsHeaders(request)});
    if (!new URL(request.url).pathname.startsWith('/api/')) return json(request, {error: 'Not found'}, 404);
    return env.WORLD.get(env.WORLD.idFromName('main')).fetch(request);
  }
};
