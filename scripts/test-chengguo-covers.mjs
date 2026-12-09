// Offline: node scripts/test-chengguo-covers.mjs [plugin.js]
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createDecipheriv, createHash } from 'node:crypto';

const bytes = await readFile(process.argv[2] || new URL('../plugins/chengguo.source.js', import.meta.url));
const mod = await import('data:text/javascript;base64,' + bytes.toString('base64'));
const site = 'https://chengguodj.com';
const url = 'https://rotating.example.invalid/art/card.jpeg?size=m%2Fn&v=1';
const legacy = 'https://pic.mmgbaa.cn/art/card.jpeg';
const clear = 'https://clear.example.invalid/art/card.webp?note=pic.mmgbaa.cn';
const mk = (slug, cover, other = {}) => ({ slug, title: slug, cover, ...other });
const rows = [
  mk('tagged', { url, encrypted: true }), mk('clear', { url: legacy, encrypted: false }),
  mk('flat', url, { cover_encrypted: true }), mk('legacy', legacy), mk('plain', clear),
  mk('fallback', { url: '', encrypted: true, fallback_url: '/images/fallback.png' }),
  mk('flatfallback', '', { cover_fallback_url: 'images/flat.png' }),
  mk('predecoded', { url: '/_img/card.jpg', encrypted: true }),
  mk('invalid', { url: 'javascript:void(0)' }), mk('missing', null),
];
const ctx = { signal: new AbortController().signal };
// The mock replaces API-envelope crypto only; the image descriptor is tested with real AES below.
const hg = {
  codec: { utf8Encode: s => Buffer.from(s), utf8Decode: v => Buffer.from(v).toString(),
    base64Encode: v => Buffer.from(v).toString('base64'), base64Decode: s => Buffer.from(s, 'base64') },
  crypto: { digest: (a, v) => createHash(a).update(v).digest(), aesEncrypt: (_, v) => v, aesDecrypt: (_, v) => v },
  http: { async fetch(r) {
    assert.equal(r.signal, ctx.signal);
    const route = new URL(r.url).pathname;
    let data;
    if (route === '/api/v1/home') data = { hot: { items: rows } };
    else if (['/api/v1/dramas', '/api/v1/search'].includes(route)) data = { items: rows };
    else if (route === '/api/v1/dramas/tagged') data = { ...rows[0], episodes: [{ number: 1 }] };
    else assert.fail('Unexpected route: ' + route);
    return { ok: true, status: 200, data: JSON.stringify({ data: Buffer.from(JSON.stringify({ success: true, data })).toString('base64') }) };
  } },
};
const p = mod.default(hg);
const home = (await p.home.getSections({}, ctx)).items[0].items;
const covers = Object.fromEntries(home.map(item => [item.id, item.cover]));
assert.equal(covers.tagged?.transform?.type, 'aes-cbc', 'a marked cover on a new CDN needs a native image transform');
assert.equal(covers.tagged.url, url);
const t = covers.tagged.transform;
assert.equal(t.padding, 'pkcs7');
const key = Buffer.from(t.key, 'base64'), iv = Buffer.from(t.iv, 'base64');
const dec = createDecipheriv('aes-128-cbc', key, iv);
// Synthetic one-pixel PNG, encoded with the public web image renderer's parameters, not an actual site image.
const fixture = Buffer.from('3eKMR0wnLS34vbK+a7RYO2RykyJGhjsB30sRojia8zCoyOjbDVu6TA8KA0U/JSs0upQ9+XAmlAyBCw+3ulkam/UmyveJuzhrMcz+yY49qJ4=', 'base64');
const plain = Buffer.concat([dec.update(fixture), dec.final()]);
assert.equal(createHash('sha256').update(plain).digest('hex'), 'e7d8b935eb114708479f47dd34ee433eaaa82aa66a6333216e417aca078ad241');
assert.deepEqual(covers.flat, covers.tagged);
assert.deepEqual(covers.legacy, { url: legacy, transform: t });
assert.equal(covers.clear, legacy);
assert.equal(covers.plain, clear);
assert.equal(covers.fallback, site + '/images/fallback.png');
assert.equal(covers.flatfallback, site + '/images/flat.png');
assert.equal(covers.predecoded, site + '/_img/card.jpg');
assert.equal(covers.invalid, undefined);
assert.equal(covers.missing, undefined);
for (const result of [await p.catalog.list({ categoryId: 'all' }, ctx), await p.search.search({ query: 'tagged' }, ctx)]) {
  assert.deepEqual(result.items.map(x => x.cover), home.map(x => x.cover));
}
assert.deepEqual((await p.media.getDetail({ id: 'tagged' }, ctx)).cover, covers.tagged);
console.log('chengguo cover contract: OK (10 cases; home, catalog, search, detail)');
