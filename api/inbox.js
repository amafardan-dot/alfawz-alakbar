// قراءة المقترحات: لصاحب الموقع وحده، بمفتاح سري في متغير INBOX_KEY يُرسل في ترويسة x-inbox-key.
import { createHash, timingSafeEqual } from 'node:crypto';
import { del, get, list, put } from '@vercel/blob';

const PREFIX = 'suggest/';
const ID = /^suggest\/\d{13}-[0-9a-f]{8}-[0-9a-f]{6}\.json$/;
const reply = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
const digest = s => createHash('sha256').update(String(s)).digest();

async function readOne(pathname) {
  const r = await get(pathname, { access: 'private', useCache: false });
  if (!r || r.statusCode !== 200) return null;
  try {
    const o = JSON.parse(await new Response(r.stream).text());
    return { id: pathname, t: String(o.t || ''), n: String(o.n || ''), ts: Number(o.ts) || 0, read: o.read === true };
  } catch { return null; }
}

export default {
  async fetch(request) {
    try {
      const key = process.env.INBOX_KEY;
      if (!key || key.length < 16) return reply({ error: 'unconfigured' }, 503);
      if (!timingSafeEqual(digest(request.headers.get('x-inbox-key') || ''), digest(key))) return reply({ error: 'denied' }, 401);

      if (request.method === 'GET') {
        const keys = [];
        let cursor;
        do {
          const r = await list({ prefix: PREFIX, limit: 1000, cursor });
          keys.push(...r.blobs.map(b => b.pathname));
          cursor = r.hasMore ? r.cursor : undefined;
        } while (cursor && keys.length < 5000);
        keys.sort().reverse();
        const items = [];
        for (let i = 0; i < keys.length; i += 20) {
          items.push(...await Promise.all(keys.slice(i, i + 20).map(readOne)));
        }
        return reply({ items: items.filter(Boolean) });
      }

      if (request.method !== 'POST') return reply({ error: 'method' }, 405);
      const text = await request.text();
      if (text.length > 400) return reply({ error: 'size' }, 413);
      let body;
      try { body = JSON.parse(text); } catch { return reply({ error: 'json' }, 400); }
      if (typeof body?.id !== 'string' || !ID.test(body.id)) return reply({ error: 'input' }, 400);
      if (body.action === 'del') { await del(body.id); return reply({ ok: true }); }
      if (body.action === 'read' || body.action === 'unread') {
        const cur = await readOne(body.id);
        if (!cur) return reply({ error: 'missing' }, 404);
        await put(body.id, JSON.stringify({ t: cur.t, n: cur.n, ts: cur.ts, read: body.action === 'read' }), {
          access: 'private', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: true
        });
        return reply({ ok: true });
      }
      return reply({ error: 'input' }, 400);
    } catch (err) {
      console.error(err);
      return reply({ error: 'storage' }, 503);
    }
  }
};
