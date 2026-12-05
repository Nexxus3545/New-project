const v = require('./workflowValidation');
const { isCurrentProfessionalCredential, PROFESSIONAL_CREDENTIAL_COLUMNS } = require('../middleware/professionalCredential');
const { appointmentStartAt, assertSchedulingAvailable, getSchedulingBookings } = require('./teleconsultScheduling');

const VISIT_DURATION = 30;
const minutes = time => Number(String(time).slice(0, 2)) * 60 + Number(String(time).slice(3, 5));
const timeLabel = minute => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;

async function reviewedProviders(db, providerId = null) {
  const { rows } = await db.query(
    `SELECT u.id, u.first_name || ' ' || u.last_name AS name, u.role, sr.specialization,
       sr.license_status, sr.license_number, sr.credential_expires_at, ${PROFESSIONAL_CREDENTIAL_COLUMNS}
     FROM users u LEFT JOIN staff_registry sr ON sr.user_id=u.id
     LEFT JOIN account_credentials ac ON ac.user_id=u.id
     WHERE u.is_active AND u.role IN ('doctor', 'nurse', 'midwife')
       AND ($1::uuid IS NULL OR u.id=$1) ORDER BY u.last_name, u.first_name`,
    [providerId]
  );
  return rows.filter(provider => isCurrentProfessionalCredential(provider))
    .map(({ id, name, role, specialization }) => ({ id, name, role, specialization }));
}

// Regular visits and consultation requests reserve the same posted windows.
// Existing visits are linked by provider, date and time, so older records count too.
const windowReservations = (excludingCurrent = false) => `(
  SELECT count(*)::int FROM appointments booking
  WHERE booking.assigned_to=a.provider_id AND booking.scheduled_date=a.service_date
    AND booking.scheduled_time >= a.starts_at AND booking.scheduled_time < a.ends_at
    ${excludingCurrent ? 'AND booking.id IS DISTINCT FROM $3::uuid' : ''}
    AND booking.status IN ('scheduled', 'awaiting_payment', 'payment_review', 'confirmed')
)`;

async function visitWindows(db, date, providers, excludeAppointmentId) {
  const { rows } = await db.query(
    `SELECT a.*, ${windowReservations(true)} AS reserved FROM provider_availability a
     WHERE a.service_date=$1 AND a.provider_id=ANY($2::uuid[])
       AND a.consultation_mode='in_person' AND a.status='available' ORDER BY a.starts_at`,
    [date, providers, excludeAppointmentId || null]
  );
  return rows.filter(row => row.reserved < row.max_appointments);
}

function offeredTimes(window, date) {
  const times = [];
  const now = Date.now();
  for (let minute = minutes(window.starts_at); minute + VISIT_DURATION <= minutes(window.ends_at); minute += window.slot_minutes) {
    const time = timeLabel(minute);
    if (Date.parse(appointmentStartAt(date, time)) > now) times.push(time);
  }
  return times;
}

async function listVisitAvailability(db, { date, patientId, excludeAppointmentId }) {
  const providers = await reviewedProviders(db);
  if (!providers.length) return [];
  const windows = await visitWindows(db, date, providers.map(provider => provider.id), excludeAppointmentId);
  return Promise.all(providers.map(async provider => {
    const offered = [...new Set(windows.filter(window => window.provider_id === provider.id).flatMap(window => offeredTimes(window, date)))];
    if (!offered.length) return { ...provider, slots: [] };
    const startAt = appointmentStartAt(date, offered[0]);
    const endAt = new Date(Date.parse(appointmentStartAt(date, offered.at(-1))) + VISIT_DURATION * 60_000).toISOString();
    const bookings = await getSchedulingBookings(db, { clinicianId: provider.id, patientId, startAt, endAt, excludeAppointmentId });
    const slots = offered.filter(time => {
      const start = Date.parse(appointmentStartAt(date, time));
      return !bookings.some(booking => Date.parse(booking.startAt) < start + VISIT_DURATION * 60_000 && Date.parse(booking.endAt) > start);
    }).map(time => ({ time }));
    return { ...provider, slots };
  }));
}

async function assertVisitAvailable(db, { clinicianId, patientId, date, time, excludeAppointmentId }) {
  v.uuid(clinicianId, 'Healthcare provider');
  const providers = await reviewedProviders(db, clinicianId);
  if (!providers.length) v.fail('Choose an active healthcare provider with a current reviewed credential.');
  const windows = await visitWindows(db, date, [clinicianId], excludeAppointmentId);
  const hhmm = String(time).replace(/^([0-9]{2}:[0-9]{2}):00$/, '$1');
  if (!windows.some(window => offeredTimes(window, date).includes(hhmm))) {
    v.fail('This provider has no open appointment at that time. Choose another available time.', 409);
  }
  await assertSchedulingAvailable(db, {
    clinicianId, patientId, startAt: appointmentStartAt(date, time),
    durationMinutes: VISIT_DURATION, excludeAppointmentId,
  });
}

module.exports = { reviewedProviders, windowReservations, listVisitAvailability, assertVisitAvailable };
