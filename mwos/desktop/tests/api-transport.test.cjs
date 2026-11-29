const assert = require('node:assert/strict');
const { test } = require('node:test');
const { requestApi } = require('../apiTransport.cjs');

test('desktop talks to the clinic by default and supports an explicit local demo', async (context) => {
  const transport = context.mock.method(globalThis, 'fetch', async () => new Response('{"success":true}'));
  const login = { route: '/auth/login', method: 'POST', authorization: 'Bearer old-session', data: '{}' };
  const search = { route: '/ai/search', method: 'GET', authorization: 'Bearer active-session', query: 'two words' };

  assert.deepEqual(await requestApi(login, false), { status: 200, data: { success: true } });
  await requestApi(search, true);

  const [clinic, demo] = transport.mock.calls.map((call) => call.arguments);
  assert.equal(clinic[0].href, 'https://tmc-copino-mwos-api.vercel.app/api/auth/login');
  assert.equal(clinic[1].body, '{}');
  assert.equal(clinic[1].headers.Authorization, undefined);
  assert.equal(clinic[1].redirect, 'error');
  assert.equal(demo[0].href, 'http://127.0.0.1:5000/api/ai/search?q=two+words');
  assert.equal(demo[1].headers.Authorization, 'Bearer active-session');
});

test('desktop forwards only requests for supported workspace operations', async (context) => {
  const transport = context.mock.method(globalThis, 'fetch', async () => new Response('{}'));
  await assert.rejects(requestApi({ method: 'POST', route: '/reports/dashboard' }), /unavailable/);
  await assert.rejects(requestApi({ method: 'GET', route: '/patients/me' }), /unavailable/);
  assert.equal(transport.mock.callCount(), 0);
});
