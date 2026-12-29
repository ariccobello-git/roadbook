/* 9076 RoadBook · Intercom: fa da tramite tra l'app e Cloudflare Realtime (SFU), così la chiave resta sul server.
   Solo per l'Organizzazione: entra chi ha un codice valido e non è semplice socio; in un Run solo chi partecipa. La voce non passa da qui e non viene registrata.
   Ogni voce ha quattro tracce, una per destinatario: chi non è tra i destinatari non può ottenerla. */
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'apikey, authorization, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } });
const APP = '4cd9851022791c07312d1f2b31208865';
const SFU = 'https://rtc.live.cloudflare.com/v1/apps/' + APP + '/sessions/';
const HOURS = 12;
/* destinatario → carica che lo sente (come L.IC_TO in logic.js) */
const TO: Record<string, string | null> = { all: null, pres: 'presidente', safety: 'safety', hrc: 'head_road_captain' };
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i, SID = /^[0-9a-z]{8,128}$/i;

let secret = '';
async function key() {
  if (secret) return secret;
  secret = Deno.env.get('IC_APP_SECRET') || '';
  if (!secret) {
    const { default: postgres } = await import('npm:postgres@3.4.5');
    const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 1 });
    try { const r = await sql`select decrypted_secret s from vault.decrypted_secrets where name = 'rc_ic_secret'`; secret = r[0]?.s || ''; } finally { await sql.end(); }
  }
  if (!secret) throw new Error('chiave mancante');
  return secret;
}
const enc = new TextEncoder();
async function mac(txt: string) {
  const k = await crypto.subtle.importKey('raw', enc.encode(await key()), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(txt)))].map((x) => x.toString(16).padStart(2, '0')).join('');
}
type Pass = { s: string; t: string; r: string; e: number };
async function seal(p: Pass) { const b = btoa(JSON.stringify(p)); return b + '.' + await mac('pass:' + b); }
async function unseal(x: unknown): Promise<Pass | null> {
  const [b, m] = String(x || '').split('.');
  if (!b || !m || await mac('pass:' + b) !== m) return null;
  const p = JSON.parse(atob(b)) as Pass;
  return p.e > Date.now() ? p : null;
}
async function rpc(fn: string, args: unknown) {
  const k = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const r = await fetch(Deno.env.get('SUPABASE_URL') + '/rest/v1/rpc/' + fn, { method: 'POST', headers: { apikey: k, Authorization: 'Bearer ' + k, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
  return r.ok ? await r.json() : null;
}
async function sfu(path: string, method: string, body?: unknown) {
  const r = await fetch(SFU + path, { method, headers: { Authorization: 'Bearer ' + await key(), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(10000) });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j || j.errorCode) { console.error('sfu', path.replace(/^[^/]+/, '*'), r.status, j && j.errorCode, j && j.errorDescription); return null; }
  return j;
}
/* partecipa al Run: iscritto «Ci sono», incaricato della partenza o in formazione */
// deno-lint-ignore no-explicit-any
function rides(d: any, id: string, run: string) {
  // deno-lint-ignore no-explicit-any
  const r = (d.runs || []).find((x: any) => x.id === run);
  if (!r || r.status !== 'programmato') return false;
  // deno-lint-ignore no-explicit-any
  return r.starter_id === id || (d.signups || []).some((s: any) => s.run_id === run && s.member_id === id && s.status === 'si') || (Array.isArray(r.formation) ? r.formation : []).some((f: any) => f && f.member_id === id);
}
const sdpOk = (s: unknown) => typeof s === 'string' && s.startsWith('v=0') && s.length < 200000;

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ ok: false, error: 'method' }, 405);
  // deno-lint-ignore no-explicit-any
  let b: any;
  try { b = await req.json(); } catch { b = null; }
  if (!b || typeof b !== 'object') return json({ ok: false, error: 'dati_non_validi' }, 400);
  try {
    if (b.a === 'join' || b.a === 'watch') {
      const code = String(b.code || '').slice(0, 40), run = b.run ? String(b.run) : '';
      if (run && !UUID.test(run)) return json({ ok: false, error: 'dati_non_validi' }, 400);
      const l = await rpc('rc_login', { p_code: code });
      if (!l) return json({ ok: false, error: 'server' }, 502);
      if (!l.ok) return json({ ok: false, error: 'auth' }, 403);
      if (!l.me || !l.me.title || l.me.title === 'socio') return json({ ok: false, error: 'forbidden' }, 403);
      if (run) { const d = await rpc('rc_sync', { p_code: code }); if (!d || !d.ok || !rides(d, l.me.id, run)) return json({ ok: false, error: 'forbidden' }, 403); }
      const room = (await mac('room:' + (run || 'chapter'))).slice(0, 32);
      /* in attesa di chiamate: basta la stanza, senza collegarsi a Cloudflare */
      if (b.a === 'watch') return json({ ok: true, room });
      const s = await sfu('new', 'POST');
      if (!s || !s.sessionId) return json({ ok: false, error: 'server' }, 502);
      return json({ ok: true, room, sid: s.sessionId, pass: await seal({ s: s.sessionId, t: l.me.title, r: room, e: Date.now() + HOURS * 3600000 }) });
    }
    const p = await unseal(b.pass);
    if (!p) return json({ ok: false, error: 'pass' }, 403);
    if (b.a === 'pub') {
      const tr = Array.isArray(b.tracks) ? b.tracks : [];
      // deno-lint-ignore no-explicit-any
      if (!sdpOk(b.sdp) || !tr.length || tr.length > 4 || tr.some((x: any) => !x || !Object.hasOwn(TO, String(x.to)) || !/^[\w-]{1,16}$/.test(String(x.mid)))) return json({ ok: false, error: 'dati_non_validi' }, 400);
      // deno-lint-ignore no-explicit-any
      const r = await sfu(p.s + '/tracks/new', 'POST', { sessionDescription: { type: 'offer', sdp: b.sdp }, tracks: tr.map((x: any) => ({ location: 'local', mid: String(x.mid), trackName: p.r + '.' + x.to })) });
      // deno-lint-ignore no-explicit-any
      if (!r || !r.sessionDescription || (r.tracks || []).some((x: any) => x.errorCode)) return json({ ok: false, error: 'server' }, 502);
      return json({ ok: true, sdp: r.sessionDescription.sdp });
    }
    if (b.a === 'pull') {
      const tr = Array.isArray(b.tracks) ? b.tracks : [];
      // deno-lint-ignore no-explicit-any
      if (!tr.length || tr.length > 60 || tr.some((x: any) => !x || !Object.hasOwn(TO, String(x.to)) || !SID.test(String(x.sid)))) return json({ ok: false, error: 'dati_non_validi' }, 400);
      // deno-lint-ignore no-explicit-any
      if (tr.some((x: any) => TO[x.to] !== null && TO[x.to] !== p.t)) return json({ ok: false, error: 'forbidden' }, 403);
      // deno-lint-ignore no-explicit-any
      const r = await sfu(p.s + '/tracks/new', 'POST', { tracks: tr.map((x: any) => ({ location: 'remote', sessionId: String(x.sid), trackName: p.r + '.' + x.to })) });
      if (!r) return json({ ok: false, error: 'server' }, 502);
      // deno-lint-ignore no-explicit-any
      return json({ ok: true, sdp: r.requiresImmediateRenegotiation && r.sessionDescription ? r.sessionDescription.sdp : null, tracks: (r.tracks || []).map((x: any) => ({ sid: x.sessionId, to: String(x.trackName || '').split('.')[1], mid: x.mid, ko: !!x.errorCode })) });
    }
    if (b.a === 'answer') {
      if (!sdpOk(b.sdp)) return json({ ok: false, error: 'dati_non_validi' }, 400);
      return await sfu(p.s + '/renegotiate', 'PUT', { sessionDescription: { type: 'answer', sdp: b.sdp } }) ? json({ ok: true }) : json({ ok: false, error: 'server' }, 502);
    }
    return json({ ok: false, error: 'dati_non_validi' }, 400);
  } catch (e) { console.error('intercom', e instanceof Error ? e.message : 'errore'); return json({ ok: false, error: 'server' }, 502); }
});
