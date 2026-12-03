import { test } from 'node:test';
import assert from 'node:assert/strict';
import { previewImage, describeHome, renderPage } from '../api/home-preview.js';
import handler from '../api/home-preview.js';

const home = { id: 'f60c5f64-ed71-4612-aa18-26596dc0096f', title: 'Garden View', address: 'Plot 8, Mockwood, Lusaka', school_name: 'UNZA', is_verified: true,
  rooms: [{ price_per_month: '1500' }, { price_per_month: '1200' }],
  photos: [{ url: 'https://res.cloudinary.com/demo/image/upload/v1/student_nest/a.png', is_cover: false }, { url: 'https://res.cloudinary.com/demo/image/upload/v1/student_nest/cover.png', is_cover: true }] };
function response() { return { headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, send(b) { this.body = b; return this; } }; }

test('previews describe the home: lowest price, campus, verified, cover photo cropped to 1200x630', () => {
  const meta = describeHome(home);
  assert.equal(meta.title, 'Garden View | Student Nest');
  assert.equal(meta.description, 'From K1,200 / month · near UNZA · Verified by Student Nest. Plot 8, Mockwood, Lusaka');
  assert.equal(meta.image, 'https://res.cloudinary.com/demo/image/upload/f_jpg,q_auto,c_fill,g_auto,w_1200,h_630/v1/student_nest/cover.png');
  assert.equal(previewImage('javascript:alert(1)'), 'https://student-home-iota.vercel.app/logo.png');
});

test('preview HTML escapes listing text', () => {
  const html = renderPage({ title: 'A "great" <b>home</b>', description: 'x & y', image: 'https://e.test/i.jpg' }, 'https://s.test/homes/1');
  assert.match(html, /<meta property="og:title" content="A &quot;great&quot; &lt;b&gt;home&lt;\/b&gt;">/);
  assert.match(html, /content="x &amp; y"/);
  assert.doesNotMatch(html, /<b>home<\/b>/);
});

test('handler serves the home preview, and a generic one if the API is slow or the id is bad', async () => {
  let res = response();
  await handler({ query: { id: home.id } }, res, { fetchImpl: async () => ({ ok: true, json: async () => ({ property: home }) }) });
  assert.equal(res.code, 200);
  assert.match(res.body, /og:title" content="Garden View \| Student Nest"/);
  assert.match(res.headers['Cache-Control'], /s-maxage=3600/);

  res = response();
  await handler({ query: { id: home.id } }, res, { fetchImpl: async () => { throw new Error('timeout'); } });
  assert.match(res.body, /og:title" content="Student Nest: student homes near campus"/);
  assert.match(res.headers['Cache-Control'], /s-maxage=60/);

  res = response(); let called = false;
  await handler({ query: { id: '../../etc' } }, res, { fetchImpl: async () => { called = true; } });
  assert.equal(called, false, 'invalid ids never reach the API');
  assert.equal(res.code, 200);
});
