const assert = require('node:assert/strict');
const { test, after, beforeEach } = require('node:test');
const { normalizePatientCare } = require('../src/utils/patientCare');
const { migratePatientCare } = require('../src/utils/migratePatientCare');
const { providerId, visitFixtureQuery } = require('./fixtures/visitAvailability');

test('care selection is independent from gender and legacy records are not guessed', () => {
  assert.deepEqual(normalizePatientCare({}), {});
  assert.deepEqual(normalizePatientCare({}, { newPatient: true }), { gender: null, careType: 'general' });
  for (const gender of ['male', 'female', 'other', 'prefer_not_to_say']) {
    assert.deepEqual(normalizePatientCare({ gender, careType: 'general' }), { gender, careType: 'general' });
  }
  assert.equal(normalizePatientCare({ gender: 'male', careType: 'maternal' }).careType, 'maternal');
  for (const payload of [{ gender: 'invalid' }, { careType: 'pregnant' }, { gender: {} }]) {
    assert.throws(() => normalizePatientCare(payload), { statusCode: 400 });
  }
});

test('migration is transactional, bounded, and rolls back on error', async () => {
  const statements = [];
  await assert.rejects(migratePatientCare({ query: async (sql) => {
    statements.push(sql);
    if (sql.includes('ALTER TABLE')) throw new Error('locked');
  } }), /locked/);
  assert.equal(statements[0], 'BEGIN');
  assert.ok(statements.includes("SET LOCAL lock_timeout = '5s'"));
  assert.equal(statements.at(-1), 'ROLLBACK');
  assert.ok(!statements.includes('COMMIT'));
});

const database = require('../src/config/database');
const originalQuery = database.query;
const originalGetClient = database.getClient;
let statements;
let ownsPatient;
let pregnancyMatches;
let hasProfile;
let fullSchedule;
database.query = async (sql, params = []) => {
  statements.push({ sql, params });
  if (sql.startsWith('SELECT pg_advisory_xact_lock') || sql.startsWith('WITH scheduling_bookings')) return { rows: [] };
  if (sql.startsWith('SELECT id FROM patients')) return { rows: hasProfile ? [{ id: ownsPatient ? '11111111-1111-4111-8111-111111111111' : '33333333-3333-4333-8333-333333333333' }] : [] };
  if (sql.startsWith('SELECT id FROM pregnancies')) return { rows: pregnancyMatches ? [{ id: 'pregnancy-1' }] : [] };
  if (sql.startsWith('SELECT id FROM appointments')) return { rows: [] };
  if (sql.startsWith('SELECT amount FROM clinic_visit_estimates')) return { rows: params[0] === 'prenatal' ? [{ amount: '600.00' }] : [] };
  const availability = visitFixtureQuery(sql, { reserved: fullSchedule ? 6 : 0 });
  if (availability) return availability;
  if (sql.startsWith('INSERT INTO appointments')) return { rows: [{ id: '22222222-2222-4222-8222-222222222222', appointment_type: params[3], pregnancy_id: params[1] }] };
  if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(sql)) return { rows: [] };
  if (sql.includes('oi.provider_email AS email')) return { rows: [] };
  throw new Error(`Unexpected query: ${sql}`);
};
database.getClient = async () => ({ query: database.query, release() {} });
const controller = require('../src/controllers/appointment.controller');
beforeEach(() => { statements = []; ownsPatient = true; pregnancyMatches = true; hasProfile = true; fullSchedule = false; });
after(async () => { database.query = originalQuery; database.getClient = originalGetClient; await database.pool.end(); });

async function invoke(handler, body = {}) {
  const result = { status: 200 };
  const res = { status(code) { result.status = code; return this; }, json(payload) { result.payload = payload; } };
  await handler({ user: { id: 'user-1', role: 'patient' }, query: { date: '2099-11-01' }, body: { patientId: '11111111-1111-4111-8111-111111111111', assignedTo: providerId, scheduledDate: '2099-11-01', scheduledTime: '09:00', ...body } }, res, (error) => { throw error; });
  return result;
}

test('general checkup is the default and is never attached to a pregnancy', async () => {
  const result = await invoke(controller.create);
  assert.equal(result.status, 201);
  assert.equal(result.payload.data.appointment_type, 'consultation');
  assert.equal(result.payload.data.pregnancy_id, null);
  assert.equal((await invoke(controller.create, { pregnancyId: 'pregnancy-1' })).status, 400);
});

test('booking stores the server quote, protects against price changes and preserves absent prices', async () => {
  const quote = async body => {
    const result = await invoke(controller.create, body);
    assert.equal(result.status, 201);
    return statements.filter(s => s.sql.startsWith('INSERT INTO appointments')).at(-1).params[8];
  };
  assert.equal(await quote({ appointmentType: 'prenatal', expectedEstimate: 600 }), '600.00');
  assert.equal(await quote({ appointmentType: 'delivery', expectedEstimate: 0 }), '0.00');
  assert.equal(await quote({ appointmentType: 'consultation', expectedEstimate: null }), null);
  const stale = await invoke(controller.create, { appointmentType: 'prenatal', expectedEstimate: 450 });
  assert.equal(stale.status, 409);
  assert.equal(stale.payload.code, 'ESTIMATE_CHANGED');
  assert.equal(statements.filter(s => s.sql.startsWith('INSERT INTO appointments')).length, 3);
});

test('maternal appointments require an owned pregnancy when supplied, not a gender guess', async () => {
  assert.equal((await invoke(controller.create, { appointmentType: 'prenatal' })).status, 201);
  pregnancyMatches = false;
  assert.equal((await invoke(controller.create, { appointmentType: 'prenatal', pregnancyId: 'pregnancy-1' })).status, 400);
});

test('patient appointments cannot access or book someone else\'s record', async () => {
  ownsPatient = false;
  assert.equal((await invoke(controller.create)).status, 403);
  assert.ok(!statements.some(({ sql }) => sql.startsWith('INSERT')));
  hasProfile = false;
  const empty = await invoke(controller.getAll);
  assert.deepEqual(empty.payload.data, []);
});

test('visit booking requires a provider and one of their currently open slots', async () => {
  await assert.rejects(invoke(controller.create, { assignedTo: '' }), { statusCode: 400, message: 'Healthcare provider must be selected.' });
  await assert.rejects(invoke(controller.create, { scheduledTime: '09:15' }), { statusCode: 409 });
  const visible = await invoke(controller.getProviderAvailability);
  assert.deepEqual(visible.payload.data[0], {
    id: providerId, name: 'Fixture Provider', role: 'doctor', specialization: 'General practice',
    slots: ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30'].map(time => ({ time })),
  });
  fullSchedule = true;
  const full = await invoke(controller.getProviderAvailability);
  assert.deepEqual(full.payload.data[0].slots, []);
  await assert.rejects(invoke(controller.create), { statusCode: 409 });
  assert.ok(!statements.some(({ sql }) => sql.startsWith('INSERT INTO appointments')));
});
