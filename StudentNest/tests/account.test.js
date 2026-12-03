const { test } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');

// Database double: records SQL, returns queued results. Never touches real data.
const dbPath = require.resolve('../src/config/db');
const queries = [];
let results = [];
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: {
  query: async (sql, params) => { queries.push({ sql, params }); return results.shift() || { rows: [] }; },
} };
const { changePassword } = require('../src/controllers/account');

function reset() { queries.length = 0; results = []; }
function response() { return { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(value) { this.body = value; return this; } }; }
const request = (body) => ({ user: { id: 'landlord-1' }, body });
const currentHash = bcrypt.hashSync('Temp1234ab', 4);

test('the new password must be 8-128 characters, different, with the current one given', async () => {
  for (const body of [{ new_password: 'long-enough-1' }, { current_password: 'Temp1234ab', new_password: 'short' }, { current_password: 'Temp1234ab', new_password: 'x'.repeat(129) }, { current_password: 'Temp1234ab', new_password: 'Temp1234ab' }]) {
    reset(); const res = response();
    await changePassword(request(body), res);
    assert.equal(res.statusCode, 400, JSON.stringify(body));
    assert.equal(queries.length, 0);
  }
});

test('a wrong current password changes nothing', async () => {
  reset(); results = [{ rows: [{ password_hash: currentHash }] }]; const res = response();
  await changePassword(request({ current_password: 'not-it', new_password: 'my-own-password' }), res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /current password is incorrect/);
  assert.ok(!queries.some(({ sql }) => sql.startsWith('UPDATE')));
});

test('the right current password stores a hash of the new one for this user only', async () => {
  reset(); results = [{ rows: [{ password_hash: currentHash }] }, { rows: [] }]; const res = response();
  await changePassword(request({ current_password: 'Temp1234ab', new_password: 'my-own-password' }), res);
  assert.equal(res.statusCode, 200);
  const update = queries.find(({ sql }) => sql.startsWith('UPDATE users SET password_hash'));
  assert.equal(update.params[1], 'landlord-1');
  assert.ok(update.params[0] !== 'my-own-password' && bcrypt.compareSync('my-own-password', update.params[0]), 'only the hash is stored');
});
