// الختمة المشتركة: ملف واحد في تخزين Vercel Blob (خاص) يراه كل من يفتح الموقع.
// يعمل بعد ربط مخزن Blob بالمشروع. دون ذلك يعيد 503 فيحفظ الموقع التقدم على الجهاز.
import { get, put } from '@vercel/blob';

const PATH = 'khatma.json';
const reply = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const isJuz = n => Number.isInteger(n) && n >= 1 && n <= 30;
const clean = s => ({
  done: Number.isInteger(s?.done) && s.done >= 0 ? s.done : 0,
  juz: Array.isArray(s?.juz) ? [...new Set(s.juz.filter(isJuz))].sort((a, b) => a - b) : []
});

async function load() {
  const r = await get(PATH, { access: 'private', useCache: false });
  if (!r || r.statusCode !== 200) return { state: clean(), etag: null };
  return { state: clean(await new Response(r.stream).json()), etag: r.blob.etag };
}

// كتابة مشروطة: إن سبقنا شخص آخر نعيد القراءة ثم المحاولة، فلا يضيع تعليم أحد
async function change(apply) {
  let last;
  for (let i = 0; i < 8; i++) {
    const { state, etag } = await load();
    const next = apply(state);
    if (!next) return state;
    try {
      await put(PATH, JSON.stringify(next), {
        access: 'private', contentType: 'application/json',
        ...(etag ? { allowOverwrite: true, ifMatch: etag } : {})
      });
      return next;
    } catch (err) {
      last = err;
      await new Promise(ok => setTimeout(ok, 40 + Math.random() * 120 * (i + 1)));
    }
  }
  throw last;
}

export default {
  async fetch(request) {
    try {
      if (request.method === 'GET') return reply((await load()).state);
      if (request.method !== 'POST') return reply({ error: 'method' }, 405);
      const text = await request.text();
      if (text.length > 200) return reply({ error: 'size' }, 413);
      let body;
      try { body = JSON.parse(text); } catch { return reply({ error: 'json' }, 400); }
      if (body?.reset === true) {
        // ختمة جديدة فقط بعد اكتمال الثلاثين، ورقم الختمة يمنع العدّ مرتين
        return reply(await change(s => s.juz.length === 30 && s.done === body.done ? { done: s.done + 1, juz: [] } : null));
      }
      if (!isJuz(body?.juz) || typeof body.on !== 'boolean') return reply({ error: 'input' }, 400);
      return reply(await change(s => {
        if (s.juz.includes(body.juz) === body.on) return null;
        return clean({ done: s.done, juz: body.on ? [...s.juz, body.juz] : s.juz.filter(n => n !== body.juz) });
      }));
    } catch (err) {
      console.error(err);
      return reply({ error: 'storage' }, 503);
    }
  }
};
