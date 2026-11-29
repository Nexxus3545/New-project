const test = require('node:test');
const assert = require('node:assert/strict');
const { clinicPaymentInstructions } = require('../src/utils/clinicPaymentQr');

const open = { payment_status: 'partial', balance: '125.25', paid_amount: '75.00' };

test('demo bills withhold the transfer destination even when the clinic configured one', () => {
  for (const [bill, env] of [[open, { MWOS_LOCAL_DEMO: '1' }], [{ ...open, demo_record: true }, {}]]) {
    const result = clinicPaymentInstructions(bill, env);
    assert.equal(result.status, 'demo');
    assert.ok(!result.image && !result.recipient);
  }
});

test('only outstanding and payable balances can display transfer instructions', () => {
  const consultation = { consultation_id: 'appointment', consultation_status: 'awaiting_payment', future_slot: true, paid_amount: '0' };
  for (const difference of [
    { payment_status: 'paid' }, { payment_status: 'waived' }, { balance: 0 }, { needs_reconciliation: true },
    { ...consultation, consultation_status: 'payment_review' }, { ...consultation, consultation_status: 'cancelled' },
    { ...consultation, future_slot: false }, { ...consultation, paid_amount: '1' },
  ]) {
    const result = clinicPaymentInstructions({ ...open, ...difference }, {});
    assert.equal(result.status, 'closed');
    assert.ok(!result.image);
  }
});

test('missing artwork and unrecognized artwork leave clinic contact instructions available', () => {
  for (const env of [{}, { MWOS_INSTAPAY_QR_PNG_BASE64: 'YW55IG90aGVyIGltYWdl' }]) {
    assert.equal(clinicPaymentInstructions(open, env).status, 'unavailable');
  }
});

test('authorized artwork includes the ledger balance and verified destination', { skip: !process.env.MWOS_INSTAPAY_QR_PNG_BASE64 }, () => {
  const env = { MWOS_INSTAPAY_QR_PNG_BASE64: process.env.MWOS_INSTAPAY_QR_PNG_BASE64 };
  const result = clinicPaymentInstructions(open, env);
  assert.equal(result.status, 'available');
  assert.equal(result.amount, '125.25');
  assert.equal(result.currency, 'PHP');
  assert.equal(result.accountSuffix, '1291');
  assert.ok(result.image.startsWith('data:image/png;base64,'));
});
