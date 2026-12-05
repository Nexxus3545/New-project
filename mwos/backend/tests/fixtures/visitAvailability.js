const providerId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const provider = {
  id: providerId, name: 'Fixture Provider', role: 'doctor', specialization: 'General practice',
  license_status: 'verified', license_number: 'TEST-LICENSE', credential_expires_at: '2099-12-31',
  account_credential_kind: 'professional_license', account_credential_status: 'verified',
  account_credential_license_number: 'TEST-LICENSE', account_credential_expires_at: '2099-12-31',
  account_credential_has_document: true,
};

const visitFixtureQuery = (sql, { reserved = 0, maxAppointments = 6 } = {}) => {
  if (sql.includes('FROM users u LEFT JOIN staff_registry')) return { rows: [provider] };
  if (sql.includes('FROM provider_availability a') && sql.includes("a.consultation_mode='in_person'")) {
    return { rows: [{ provider_id: providerId, starts_at: '09:00:00', ends_at: '12:00:00', slot_minutes: 30, reserved, max_appointments: maxAppointments }] };
  }
  return null;
};

module.exports = { providerId, visitFixtureQuery };
