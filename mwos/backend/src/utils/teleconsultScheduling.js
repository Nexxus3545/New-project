const invalidInput = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const DURATIONS = new Set([15, 30, 45, 60]);

const parseDuration = (value = 30) => {
  if (!['number', 'string'].includes(typeof value) || !DURATIONS.has(Number(value))) throw invalidInput('Choose a consultation duration of 15, 30, 45, or 60 minutes.');
  return Number(value);
};

const parseSchedule = (value) => {
  if (typeof value !== 'string') throw invalidInput('A scheduled consultation requires a date and time with a timezone.');
  const parts = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!parts) throw invalidInput('Use a complete schedule date and time with a timezone.');
  const year = Number(parts[1]), month = Number(parts[2]), day = Number(parts[3]);
  if (month < 1 || month > 12 || day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate() || Number(parts[4]) > 23 || Number(parts[5]) > 59 || Number(parts[6] || 0) > 59 || !Number.isFinite(Date.parse(value))) throw invalidInput('The consultation schedule is invalid.');
  return new Date(value).toISOString();
};

const futureSchedule = (value, now = new Date()) => {
  const startAt = parseSchedule(value instanceof Date ? value.toISOString() : value);
  if (Date.parse(startAt) <= now.getTime()) throw invalidInput('Choose a future consultation date and time.');
  return startAt;
};

// node-postgres parses DATE at local midnight; preserve its calendar fields.
const appointmentDateValue = (date) => date instanceof Date
  ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  : String(date || '');

const appointmentStartAt = (date, time) => {
  const dateValue = appointmentDateValue(date);
  const timeValue = String(time || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateValue) || !/^\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?$/.test(timeValue)) throw invalidInput('Use a valid appointment date and time.');
  return parseSchedule(`${dateValue}T${timeValue.slice(0, 8)}+08:00`);
};

// Every booking write takes this transaction lock before row locks. A single
// clinic-wide lock is deliberately simple: appointments and teleconsults cannot
// both pass a conflict check against an uncommitted booking in the other table.
const lockScheduling = (client) => client.query('SELECT pg_advisory_xact_lock(1297567571, 1)');

const getSchedulingBookings = async (client, {
  clinicianId, patientId, startAt, endAt, excludeTeleconsultId = null, excludeAppointmentId = null,
}) => {
  const result = await client.query(
    `WITH scheduling_bookings AS (
       SELECT 'teleconsult'::text AS kind, start_at,
              start_at + make_interval(mins => COALESCE(duration_minutes, 30)) AS end_at
       FROM tele_consult_sessions
       WHERE status IN ('scheduled', 'active') AND start_at IS NOT NULL
         AND id IS DISTINCT FROM $5::uuid
         AND (clinician_id = $1::uuid OR patient_id = $2::uuid)
       UNION ALL
       SELECT 'appointment'::text AS kind,
              (scheduled_date + scheduled_time) AT TIME ZONE 'Asia/Manila' AS start_at,
              ((scheduled_date + scheduled_time) AT TIME ZONE 'Asia/Manila') + make_interval(mins => COALESCE((SELECT slot_minutes FROM provider_availability av WHERE av.id=appointments.availability_id),30)) AS end_at
       FROM appointments
       WHERE status IN ('scheduled', 'confirmed','awaiting_payment','payment_review') AND id IS DISTINCT FROM $6::uuid
         AND (teleconsult_id IS NULL OR teleconsult_id IS DISTINCT FROM $5::uuid)
         AND (assigned_to = $1::uuid OR patient_id = $2::uuid)
     )
     SELECT kind, start_at AS "startAt", end_at AS "endAt" FROM scheduling_bookings
     WHERE start_at < $4::timestamptz
       AND end_at > $3::timestamptz
     ORDER BY start_at ASC LIMIT 100`,
    [clinicianId || null, patientId || null, startAt, endAt, excludeTeleconsultId, excludeAppointmentId]
  );
  return result.rows.map((row) => ({ kind: row.kind, startAt: new Date(row.startAt).toISOString(), endAt: new Date(row.endAt).toISOString() }));
};

const findSchedulingConflicts = (client, { startAt, durationMinutes = 30, ...booking }) => {
  const start = parseSchedule(startAt instanceof Date ? startAt.toISOString() : startAt);
  const end = new Date(Date.parse(start) + parseDuration(durationMinutes) * 60_000).toISOString();
  return getSchedulingBookings(client, { ...booking, startAt: start, endAt: end });
};

const assertSchedulingAvailable = async (client, slot) => {
  const conflicts = await findSchedulingConflicts(client, slot);
  if (conflicts.length) throw Object.assign(invalidInput('This time overlaps another booking for the patient or clinician. Choose another time.', 409), { code: 'SCHEDULE_CONFLICT', conflicts });
};

const sendSchedulingConflict = (res, error) => res.status(409).json({ success: false, code: 'SCHEDULE_CONFLICT', message: error.message, conflicts: error.conflicts });

async function recordAppointmentTransition(client, { user, requestId }, previous, appointment) {
  const state = (row) => ({
    status: row.status,
    scheduledDate: appointmentDateValue(row.scheduled_date),
    scheduledTime: row.scheduled_time,
    assignedTo: row.assigned_to || null,
  });
  const before = state(previous);
  const after = state(appointment);
  if (before.status === after.status && before.scheduledDate === after.scheduledDate && before.scheduledTime === after.scheduledTime && before.assignedTo === after.assignedTo) return false;

  await client.query(
    `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, old_values, new_values, request_id)
     VALUES ($1, 'APPOINTMENT_TRANSITION', 'appointments', $2, $3, $4, $5)`,
    [user.id, appointment.id, before, after, requestId || null]
  );
  return true;
}

module.exports = { parseSchedule, parseDuration, futureSchedule, appointmentDateValue, appointmentStartAt, lockScheduling, getSchedulingBookings, findSchedulingConflicts, assertSchedulingAvailable, sendSchedulingConflict, recordAppointmentTransition };
