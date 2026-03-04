const test = require('node:test');
const assert = require('node:assert/strict');
const { server } = require('../server');

let instance;
let base;

test.before(async () => {
  await new Promise((resolve) => {
    instance = server.listen(0, resolve);
  });
  const { port } = instance.address();
  base = `http://127.0.0.1:${port}`;
});

test.after(async () => {
  await new Promise((resolve, reject) => instance.close((err) => (err ? reject(err) : resolve())));
});

test('dashboard loads and exposes user stats', async () => {
  const res = await fetch(`${base}/api/dashboard`);
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.user.id, 'demo');
  assert.ok(Array.isArray(json.adProviders));
});

test('watch ad increases hash power', async () => {
  const before = await fetch(`${base}/api/dashboard`).then((r) => r.json());
  const providerId = before.adProviders[0].id;

  const action = await fetch(`${base}/api/watch-ad`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ providerId })
  });

  assert.equal(action.status, 200);
  const after = await action.json();
  assert.ok(after.user.hashPower > before.user.hashPower);
});
