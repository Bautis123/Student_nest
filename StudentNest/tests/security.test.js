const { test } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

process.env.JWT_SECRET = 'test-secret';

// Database double: records SQL, returns queued results. Never touches real data.
const dbPath = require.resolve('../src/config/db');
const queries = [];
let results = [];
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: {
  query: async (sql, params) => { queries.push({ sql, params }); return results.shift() || { rows: [] }; },
} };
const { verifyToken } = require('../src/middleware/auth');
const { createRateLimiter, createLoginGuard, loginGuard, clientAddress } = require('../src/middleware/rateLimit');
const { register, login } = require('../src/controllers/auth');

function reset() { queries.length = 0; results = []; }
function response() {
  return { statusCode: 200, headers: {}, status(code) { this.statusCode = code; return this; }, json(value) { this.body = value; return this; }, set(k, v) { this.headers[k] = v; return this; } };
}
const bearer = (claims) => ({ headers: { authorization: `Bearer ${jwt.sign(claims, 'test-secret')}` } });
async function runMiddleware(req) {
  const res = response(); let nextCalled = false;
  await verifyToken(req, res, () => { nextCalled = true; });
  return { res, nextCalled };
}

test('a valid token for a deleted account is refused', async () => {
  reset(); results = [{ rows: [] }];
  const { res, nextCalled } = await runMiddleware(bearer({ id: 'gone', role: 'admin', access_level: 'owner' }));
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 401);
});

test('a suspended landlord is refused even with an unexpired token', async () => {
  reset(); results = [{ rows: [{ id: 'l1', role: 'landlord', access_level: null, is_approved: false }] }];
  const { res, nextCalled } = await runMiddleware(bearer({ id: 'l1', role: 'landlord' }));
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 401);
});

test('role and access level come from the database, not the token', async () => {
  // Token still says "owner", but the account has since been made a manager.
  reset(); results = [{ rows: [{ id: 'a1', role: 'admin', access_level: 'manager', is_approved: true }] }];
  const req = bearer({ id: 'a1', role: 'admin', access_level: 'owner' });
  const { nextCalled } = await runMiddleware(req);
  assert.equal(nextCalled, true);
  assert.deepEqual(req.user, { id: 'a1', role: 'admin', access_level: 'manager' });
  assert.deepEqual(queries[0].params, ['a1']);
});

test('bad, missing and forged tokens never reach the database', async () => {
  reset();
  assert.equal((await runMiddleware({ headers: {} })).res.statusCode, 401);
  assert.equal((await runMiddleware({ headers: { authorization: 'Bearer nonsense' } })).res.statusCode, 401);
  const forged = jwt.sign({ id: 'a1', role: 'admin' }, 'someone-elses-secret');
  assert.equal((await runMiddleware({ headers: { authorization: `Bearer ${forged}` } })).res.statusCode, 401);
  assert.equal(queries.length, 0);
});

test('rate limiter allows up to the limit per address, then answers 429 until the window ends', () => {
  let clock = 0;
  const limiter = createRateLimiter({ name: 't', windowMs: 1000, max: 2, now: () => clock });
  const call = (address) => { const res = response(); let passed = false; limiter({ ip: address, get: () => undefined }, res, () => { passed = true; }); return { res, passed }; };
  assert.equal(call('1.1.1.1').passed, true);
  assert.equal(call('1.1.1.1').passed, true);
  const third = call('1.1.1.1');
  assert.equal(third.passed, false);
  assert.equal(third.res.statusCode, 429);
  assert.equal(third.res.headers['Retry-After'], '1');
  assert.equal(call('2.2.2.2').passed, true, 'other addresses are unaffected');
  clock = 1000;
  assert.equal(call('1.1.1.1').passed, true, 'a new window starts fresh');
});

test('requests through Vercel are counted per visitor, not per Vercel address', () => {
  const viaVercel = (visitor) => ({ ip: '76.76.21.1', get: (h) => (h === 'x-vercel-forwarded-for' ? visitor : undefined) });
  assert.equal(clientAddress(viaVercel('41.60.1.2')), '41.60.1.2');
  assert.equal(clientAddress(viaVercel('41.60.1.2, 10.0.0.1')), '41.60.1.2');
  assert.equal(clientAddress({ ip: '41.60.9.9', get: () => undefined }), '41.60.9.9');
});

test('an account locks after 5 wrong passwords and unlocks after 15 minutes', () => {
  let clock = 0;
  const guard = createLoginGuard({ now: () => clock });
  for (let i = 0; i < 4; i++) guard.recordFailure('0971234567');
  assert.equal(guard.lockedMinutes('0971234567'), 0);
  guard.recordFailure('097 123 4567');
  assert.equal(guard.lockedMinutes('0971234567'), 15, 'spaces in the number do not dodge the lock');
  clock = 15 * 60 * 1000;
  assert.equal(guard.lockedMinutes('0971234567'), 0);
  guard.recordFailure('0961111111'); guard.recordSuccess('0961111111');
  for (let i = 0; i < 4; i++) guard.recordFailure('0961111111');
  assert.equal(guard.lockedMinutes('0961111111'), 0, 'a successful sign-in clears earlier failures');
});

test('login refuses a locked account without checking the password', async () => {
  reset(); loginGuard.reset();
  const hash = bcrypt.hashSync('correct-horse', 4);
  for (let i = 0; i < 5; i++) {
    results = [{ rows: [{ id: 'l1', phone: '0971234567', password_hash: hash, role: 'landlord', is_approved: true }] }];
    const res = response();
    await login({ body: { phone: '0971234567', password: 'wrong-guess' } }, res);
    assert.equal(res.statusCode, 400);
  }
  reset();
  const res = response();
  await login({ body: { phone: '0971234567', password: 'correct-horse' } }, res);
  assert.equal(res.statusCode, 429);
  assert.match(res.body.message, /Try again in 15 minutes/);
  assert.equal(queries.length, 0, 'locked accounts are not even looked up');
  loginGuard.reset();
});

test('sign-up rules are enforced by the server, not just the form', async () => {
  const valid = { full_name: 'Jane Banda', phone: '0971234567', password: 'long-enough', email: '' };
  for (const change of [{ password: 'short' }, { password: 'x'.repeat(129) }, { full_name: 'J' }, { phone: '123' }, { email: 'not-an-email' }]) {
    reset(); const res = response();
    await register({ body: { ...valid, ...change } }, res);
    assert.equal(res.statusCode, 400, JSON.stringify(change));
    assert.equal(queries.length, 0, 'nothing is written for invalid sign-ups');
  }
});
