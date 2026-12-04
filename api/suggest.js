// صندوق المقترحات: كل اقتراح ملف صغير في تخزين Vercel Blob (خاص). لا يقرؤه إلا صاحب الموقع عبر inbox.
// يعمل بعد ربط مخزن Blob بالمشروع. دون ذلك يعيد 503 فيعتذر الموقع للزائر.
import { createHash, randomBytes } from 'node:crypto';
import { list, put } from '@vercel/blob';

const PREFIX = 'suggest/';
const MAX_TEXT = 600, MAX_NAME = 40, MAX_BOX = 500, WAIT_MS = 60000;
const reply = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const clean = (s, max) => (typeof s === 'string' ? s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f‎‏‪-‮]/g, '').replace(/[ \t]+/g, ' ').trim().slice(0, max) : '');

// بصمة قصيرة للعنوان (لا يُحفظ العنوان نفسه) لمنع الإغراق من الجهاز نفسه
const who = req => {
  const ip = (req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || '').split(',')[0].trim();
  return createHash('sha256').update('alfawz|' + ip).digest('hex').slice(0, 8);
};

async function allKeys() {
  const out = [];
  let cursor;
  do {
    const r = await list({ prefix: PREFIX, limit: 1000, cursor });
    out.push(...r.blobs.map(b => b.pathname));
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor && out.length < 5000);
  return out;
}

export default {
  async fetch(request) {
    try {
      if (request.method !== 'POST') return reply({ error: 'method' }, 405);
      const text = await request.text();
      if (text.length > 2500) return reply({ error: 'size' }, 413);
      let body;
      try { body = JSON.parse(text); } catch { return reply({ error: 'json' }, 400); }
      if (body?.site) return reply({ ok: true });            /* حقل مخفي: الآلات تملؤه فنتجاهلها بصمت */
      const t = clean(body?.t, MAX_TEXT), n = clean(body?.n, MAX_NAME);
      if (t.length < 3) return reply({ error: 'short' }, 400);
      const ip = who(request), now = Date.now();
      const keys = await allKeys();
      if (keys.length >= MAX_BOX) return reply({ error: 'full' }, 429);
      const recent = keys.some(k => k.includes('-' + ip + '-') && now - Number(k.slice(PREFIX.length, PREFIX.length + 13)) < WAIT_MS);
      if (recent) return reply({ error: 'wait' }, 429);
      const id = `${PREFIX}${String(now).padStart(13, '0')}-${ip}-${randomBytes(3).toString('hex')}.json`;
      await put(id, JSON.stringify({ t, n, ts: now, read: false }), { access: 'private', contentType: 'application/json', addRandomSuffix: false });
      return reply({ ok: true });
    } catch (err) {
      console.error(err);
      return reply({ error: 'storage' }, 503);
    }
  }
};
