// SantalSabad: har shabd ka SEO page, /w/<slug>.html
// Data wd/<shard>.json se aata hai (tools/build_seo.py banata hai).
const SITE = 'https://santalsabad.pages.dev';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const shardOf = slug => { const s = slug.replace(/[^a-z0-9]/g, ''); return s ? (s + '__').slice(0, 2) : '__'; };
const cap = s => s.replace(/^([^\p{L}]*)(\p{L})/u, (m, a, b) => a + b.toLocaleUpperCase());

function page(slug, e) {
  const w = cap(e.w);
  const pr = e.pr ? ` [${e.pr}]` : '';
  const hi = [...new Set(e.s.map(s => s.hi).filter(Boolean))].join('; ');
  const en = [...new Set(e.s.map(s => s.en).filter(Boolean))].join('; ');
  const title = hi ? `${w} का हिन्दी अर्थ – Santali to Hindi, English | SantalSabad` : `${w} meaning in English – Santali Dictionary | SantalSabad`;
  const desc = `संताली शब्द ${e.w}${pr}${e.oc ? ' (' + e.oc + ')' : ''} का अर्थ: ${hi || en}.${hi && en ? ' English: ' + en + '.' : ''} Santali Hindi English Dictionary by BOSC.`.slice(0, 300);
  const url = `${SITE}/w/${slug}.html`;
  const app = `/#/word/${encodeURIComponent(e.k)}`;

  const groups = {};
  for (const s of e.s) (groups[s.p || ''] ||= []).push(s);
  const senses = Object.entries(groups).map(([p, list]) => `
    <section class="pos">${p ? `<h2>${esc(p)}</h2>` : ''}<ol>${list.map(s => `
      <li>${s.hi ? `<p><b>हिन्दी:</b> ${esc(s.hi)}</p>` : ''}${s.en ? `<p><b>English:</b> ${esc(s.en)}</p>` : ''}${s.ex ? `<blockquote><p lang="sat">${esc(s.ex)}</p>${s.tr ? `<p>${esc(s.tr)}</p>` : ''}</blockquote>` : ''}${s.rel ? `<p class="rel"><b>संबंधित शब्द:</b> ${esc(s.rel)}</p>` : ''}</li>`).join('')}</ol></section>`).join('');

  const ld = {
    '@context': 'https://schema.org', '@type': 'DefinedTerm', name: e.w, url,
    description: [hi, en].filter(Boolean).join(' | '), inLanguage: 'sat',
    inDefinedTermSet: { '@type': 'DefinedTermSet', name: 'SantalSabad Dictionary', url: SITE + '/' }
  };

  return `<!doctype html><html lang="hi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${url}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${url}"><meta property="og:type" content="article"><meta property="og:site_name" content="SantalSabad">
<meta name="theme-color" content="#1f5fae"><link rel="icon" href="/icon.svg"><link rel="manifest" href="/manifest.json">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
<style>
body{font-family:system-ui,-apple-system,"Noto Sans Devanagari","Noto Sans Ol Chiki",sans-serif;margin:0;background:#f5f8fd;color:#1b2430;line-height:1.6}
header{background:#1f5fae;color:#fff;padding:12px 16px}header a{color:#fff;text-decoration:none;font-weight:700}
main{max-width:680px;margin:0 auto;padding:20px 16px 40px}
.card{background:#fff;border-radius:14px;padding:20px;box-shadow:0 1px 4px rgba(0,0,0,.08)}
h1{margin:0 0 4px;font-size:2rem}.meta{color:#5a6573;margin:0 0 12px}.oc{font-size:1.4rem}
h2{font-size:1rem;color:#1f5fae;margin:18px 0 4px}ol{padding-left:22px}li p{margin:2px 0}
blockquote{margin:6px 0;padding:6px 12px;border-left:3px solid #1f5fae;background:#f0f5fc;border-radius:6px}
.rel{color:#5a6573}.btn{display:inline-block;background:#1f5fae;color:#fff;padding:10px 18px;border-radius:10px;text-decoration:none;margin-top:16px}
form{display:flex;gap:8px;margin-top:20px}input{flex:1;padding:10px;border:1px solid #c9d3e0;border-radius:10px;font-size:1rem}button{padding:10px 14px;border:0;border-radius:10px;background:#1b2430;color:#fff}
footer{text-align:center;color:#5a6573;font-size:.85rem;padding:20px}
</style></head><body>
<header><a href="/">SantalSabad</a></header>
<main><article class="card">
<h1>${esc(w)}</h1>
<p class="meta">${e.pr ? `उच्चारण: ${esc(e.pr)} · ` : ''}${e.oc ? `<span class="oc" lang="sat-Olck">${esc(e.oc)}</span> · ` : ''}${e.dv ? `${esc(e.dv)} · ` : ''}${e.or ? `मूल: ${esc(e.or)}` : ''}</p>
${senses}
<a class="btn" href="${app}">SantalSabad ऐप में पूरा देखें</a>
</article>
<form onsubmit="event.preventDefault();var q=this.q.value.trim();if(q)location.href='/#/search/'+encodeURIComponent(q)">
<input name="q" placeholder="कोई और शब्द खोजिए…" aria-label="शब्द खोजिए"><button>खोजें</button></form>
</main>
<footer>SantalSabad · BOSC (Baski Online Service Center)</footer>
</body></html>`;
}

export async function onRequestGet({ params, request, env }) {
  const slug = String(params.slug || '').toLowerCase().replace(/\.html$/, '');
  const notFound = () => new Response('<!doctype html><meta charset="utf-8"><title>शब्द नहीं मिला – SantalSabad</title><p style="font-family:sans-serif;text-align:center;margin-top:60px">ये शब्द नहीं मिला। <a href="/">SantalSabad पर खोजिए</a></p>', { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  if (!/^[a-z0-9-]+$/.test(slug)) return notFound();
  const r = await env.ASSETS.fetch(new URL(`/wd/${shardOf(slug)}.json`, request.url));
  if (!r.ok) return notFound();
  const e = (await r.json())[slug];
  if (!e) return notFound();
  return new Response(page(slug, e), {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=3600, s-maxage=86400' }
  });
}
