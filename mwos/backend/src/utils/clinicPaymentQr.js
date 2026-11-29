const { createHash } = require('node:crypto');

// The clinic supplied this artwork. Verify its identity before displaying bank details.
const approvedImageDigest = '7e194af3f4b1934703a653faeaf9d6d54df9bc71741dd49f39a26ffc15741f17';

function clinicPaymentInstructions(bill, env = process.env) {
  const consultationId = bill.consultation_id || null;
  if (bill.needs_reconciliation || !['pending', 'partial'].includes(bill.payment_status)
      || !(Number(bill.balance) > 0)
      || (consultationId && (bill.consultation_status !== 'awaiting_payment'
          || !bill.future_slot || Number(bill.paid_amount) !== 0))) {
    return { status: 'closed', message: 'This bill is not accepting another payment. Contact the clinic if you have already sent a transfer.' };
  }
  if (env.MWOS_LOCAL_DEMO === '1' || bill.demo_record) {
    return { status: 'demo', message: 'Demonstration bill. Use a fictional reference to practice. No money should be transferred.' };
  }
  const image = env.MWOS_INSTAPAY_QR_PNG_BASE64;
  if (!image || createHash('sha256').update(Buffer.from(image, 'base64')).digest('hex') !== approvedImageDigest) {
    return { status: 'unavailable', message: 'Contact the clinic for payment instructions.' };
  }
  return {
    status: 'available', amount: bill.balance, currency: 'PHP', consultationId,
    onlineConsultation: bill.consultation_mode === 'online',
    recipient: 'SHANEIL OLELE', accountSuffix: '1291',
    image: 'data:image/png;base64,' + image.trim(),
  };
}

module.exports = { clinicPaymentInstructions };
