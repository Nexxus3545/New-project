const v = require('../utils/workflowValidation');
const { query, getClient } = require('../config/database');
const { APPOINTMENT_TYPES, MATERNAL_APPOINTMENTS } = require('../utils/patientCare');
const { queueAppointmentNotification, deliverNotification } = require('../utils/notificationEvents');
const { appointmentDateValue, appointmentStartAt, lockScheduling, assertSchedulingAvailable, sendSchedulingConflict, recordAppointmentTransition } = require('../utils/teleconsultScheduling');
const { listVisitAvailability, assertVisitAvailable } = require('../utils/visitAvailability');

const getVisitEstimates = async (_req, res, next) => {
  try {
    const { rows } = await query('SELECT appointment_type, amount FROM clinic_visit_estimates ORDER BY appointment_type');
    res.json({ success: true, data: [...rows, { appointment_type: 'delivery', amount: '0.00' }] });
  } catch (error) { next(error); }
};

const setVisitEstimate = async (req, res, next) => {
  try {
    const type = v.choice(req.params.type, 'check-up type', APPOINTMENT_TYPES.filter(type => type !== 'delivery'));
    const amount = v.money(req.body.amount, 'Estimated fee') / 100;
    const { rows } = await query(
      `INSERT INTO clinic_visit_estimates (appointment_type, amount, updated_by) VALUES ($1,$2,$3)
       ON CONFLICT (appointment_type) DO UPDATE SET amount=EXCLUDED.amount, updated_by=EXCLUDED.updated_by, updated_at=NOW()
       RETURNING appointment_type, amount`, [type, amount, req.user.id]);
    res.json({ success: true, data: rows[0] });
  } catch (error) { next(error); }
};

const getAll = async (req, res, next) => {
  try {
    const { status, date, patientId, from, to } = req.query;
    const page = v.number(req.query.page ?? 1, 'Page', 1, 100000, true, true);
    const limit = v.number(req.query.limit ?? 20, 'Page size', 1, 200, true, true);
    const offset = (page - 1) * limit;
    const conditions = [];
    const params = [];
    let idx = 1;

    if (status) { conditions.push(`a.status = $${idx++}`); params.push(status); }
    if (date) { conditions.push(`a.scheduled_date = $${idx++}`); params.push(date); }
    if (from) { v.date(from, 'Start date'); conditions.push(`a.scheduled_date >= $${idx++}`); params.push(from); }
    if (to) { v.date(to, 'End date'); conditions.push(`a.scheduled_date <= $${idx++}`); params.push(to); }
    if (from && to && from > to) v.fail('End date must be on or after start date.');
    if (patientId) { conditions.push(`a.patient_id = $${idx++}`); params.push(patientId); }

    // Patients only see their own
    if (req.user.role === 'patient') {
      const pResult = await query('SELECT id FROM patients WHERE user_id = $1', [req.user.id]);
      if (pResult.rows.length > 0) {
        conditions.push(`a.patient_id = $${idx++}`);
        params.push(pResult.rows[0].id);
      } else {
        return res.json({ success: true, data: [], pagination: { page: Number(page), limit: Number(limit), total: 0, pages: 0 } });
      }
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const countResult = await query(`SELECT COUNT(*) FROM appointments a ${where}`, params);
    const total = parseInt(countResult.rows[0].count);

    params.push(limit, offset);
    const result = await query(
      `SELECT a.*,
        p.first_name || ' ' || p.last_name as patient_name,
        p.phone as patient_phone,
        u.first_name || ' ' || u.last_name as assigned_to_name
       FROM appointments a
       LEFT JOIN patients p ON p.id = a.patient_id
       LEFT JOIN users u ON u.id = a.assigned_to
       ${where}
       ORDER BY a.scheduled_date ASC, a.scheduled_time ASC
       LIMIT $${idx} OFFSET $${idx + 1}`,
      params
    );

    res.json({
      success: true,
      data: result.rows,
      pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / limit) },
    });
  } catch (err) {
    next(err);
  }
};

const getToday = async (req, res, next) => {
  try {
    const result = await query(
      `SELECT a.*,
        p.first_name || ' ' || p.last_name as patient_name,
        p.phone as patient_phone,
        p.risk_level,
        u.first_name || ' ' || u.last_name as assigned_to_name
       FROM appointments a
       LEFT JOIN patients p ON p.id = a.patient_id
       LEFT JOIN users u ON u.id = a.assigned_to
       WHERE a.scheduled_date = CURRENT_DATE
       ORDER BY a.scheduled_time ASC`
    );
    res.json({ success: true, data: result.rows });
  } catch (err) {
    next(err);
  }
};

const getProviderAvailability = async (req, res, next) => {
  try {
    const date = v.date(req.query.date, 'Appointment date');
    let patientId = req.query.patientId ? v.uuid(req.query.patientId, 'Patient') : null;
    if (req.user.role === 'patient') {
      const own = (await query('SELECT id FROM patients WHERE user_id = $1', [req.user.id])).rows[0];
      if (!own) return res.json({ success: true, data: [] });
      if (patientId && patientId !== own.id) v.fail('Select your own patient record.', 403);
      patientId = own.id;
    }
    const excludeAppointmentId = req.query.excludeAppointmentId ? v.uuid(req.query.excludeAppointmentId, 'Appointment') : null;
    if (excludeAppointmentId) {
      const existing = (await query('SELECT patient_id FROM appointments WHERE id=$1', [excludeAppointmentId])).rows[0];
      if (!existing || (patientId && patientId !== existing.patient_id)) v.fail('Appointment not found.', 404);
      patientId = existing.patient_id;
    }
    const data = await listVisitAvailability({ query }, { date, patientId, excludeAppointmentId });
    res.json({ success: true, data });
  } catch (error) { next(error); }
};

const create = async (req, res, next) => {
  let client;
  let committed = false;
  let appointment;
  let eventId;
  try {
    const { patientId, pregnancyId, assignedTo, appointmentType, scheduledDate, scheduledTime, notes } = req.body;

    if (!patientId || !scheduledDate || !scheduledTime) {
      return res.status(400).json({ success: false, message: 'Patient ID, date, and time are required' });
    }

    v.uuid(patientId,'Patient'); v.date(scheduledDate,'Appointment date');
    if (typeof scheduledTime !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(scheduledTime)) v.fail('Select a valid appointment time.');
    if (Date.parse(appointmentStartAt(scheduledDate, scheduledTime)) <= Date.now()) v.fail('Choose a future appointment date and time.');
    v.uuid(assignedTo, 'Healthcare provider');
    v.text(notes,'Notes',3000);
    const type = appointmentType || 'consultation';
    if (!APPOINTMENT_TYPES.includes(type)) {
      return res.status(400).json({ success: false, message: 'Select a supported appointment type' });
    }
    client = await getClient();
    await client.query('BEGIN');
    await lockScheduling(client);
    if (req.user.role === 'patient') {
      const ownPatient = await client.query('SELECT id FROM patients WHERE user_id = $1', [req.user.id]);
      if (ownPatient.rows[0]?.id !== patientId) {
        return res.status(403).json({ success: false, message: 'You can only book appointments for your own patient record' });
      }
    }
    if (pregnancyId) {
      if (!MATERNAL_APPOINTMENTS.includes(type)) {
        return res.status(400).json({ success: false, message: 'General checkups must not be linked to a pregnancy' });
      }
      const pregnancy = await client.query('SELECT id FROM pregnancies WHERE id = $1 AND patient_id = $2', [pregnancyId, patientId]);
      if (!pregnancy.rows.length) {
        return res.status(400).json({ success: false, message: 'The pregnancy record does not belong to this patient' });
      }
    }

    await assertVisitAvailable(client, { clinicianId: assignedTo, patientId, date: scheduledDate, time: scheduledTime });

    const estimate = type === 'delivery' ? '0.00' : (await client.query(
      'SELECT amount FROM clinic_visit_estimates WHERE appointment_type=$1', [type])).rows[0]?.amount ?? null;
    if (Object.hasOwn(req.body, 'expectedEstimate')) {
      const expected = req.body.expectedEstimate === null ? null : v.money(req.body.expectedEstimate, 'Displayed estimate');
      if (expected !== (estimate === null ? null : v.money(estimate))) {
        return res.status(409).json({ success: false, code: 'ESTIMATE_CHANGED', message: 'The clinic updated its estimate. Review the new amount and submit again.' });
      }
    }
    const result = await client.query(
      `INSERT INTO appointments (patient_id, pregnancy_id, assigned_to, appointment_type, scheduled_date, scheduled_time, notes, created_by, estimated_visit_fee)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [patientId, pregnancyId || null, assignedTo, type, scheduledDate, scheduledTime, notes || null, req.user.id, estimate]
    );

    appointment = result.rows[0];
    eventId = await queueAppointmentNotification(client, appointment, req.user.id);
    await client.query('COMMIT');
    committed = true;
  } catch (err) {
    if (err.code === 'SCHEDULE_CONFLICT') return sendSchedulingConflict(res, err);
    return next(err);
  } finally {
    if (client && !committed) await client.query('ROLLBACK').catch(() => {});
    client?.release();
  }
  const notification = await deliverNotification(eventId);
  return res.status(201).json({ success: true, message: 'Appointment scheduled', data: appointment, notification });
};

const update = async (req, res, next) => {
  let client;
  let committed = false;
  let appointment;
  let eventId;
  try {
    const { id } = req.params;
    const { status, notes, scheduledDate, scheduledTime, assignedTo } = req.body;

    v.uuid(id);
    if(scheduledDate)v.date(scheduledDate,'Appointment date');
    if(scheduledTime && !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(scheduledTime)) v.fail('Select a valid appointment time.');
    v.text(notes,'Notes',3000);
    if (status && !['scheduled', 'confirmed', 'completed', 'cancelled', 'no_show'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Select a valid appointment status' });
    }
    client = await getClient();
    await client.query('BEGIN');
    await lockScheduling(client);
    const existing = await client.query('SELECT * FROM appointments WHERE id = $1 FOR UPDATE', [id]);
    if (existing.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Appointment not found' });
    }

    if (req.user.role === 'patient') {
      const ownPatient = await client.query('SELECT id FROM patients WHERE user_id = $1', [req.user.id]);
      if (ownPatient.rows[0]?.id !== existing.rows[0].patient_id) {
        return res.status(403).json({ success: false, message: 'You can only update your own appointments' });
      }
      if (status && status !== 'cancelled') {
        return res.status(403).json({ success: false, message: 'Only clinic staff can confirm or complete an appointment' });
      }
    }

    const previousAppointment = existing.rows[0];
    const scheduleChange = scheduledDate || scheduledTime || assignedTo !== undefined;
    if (previousAppointment.availability_id) v.fail('Use the consultation approval and payment workflow to update this appointment.',409);
    if (['completed','cancelled','no_show'].includes(previousAppointment.status)) v.fail('This appointment is closed. Create a new request to book another visit.',409);
    if (req.user.role === 'patient' && previousAppointment.status === 'confirmed' && scheduleChange) v.fail('Contact the clinic to reschedule a confirmed visit.',409);
    const date = scheduledDate || previousAppointment.scheduled_date;
    const time = scheduledTime || previousAppointment.scheduled_time;
    const clinicianId = assignedTo === undefined ? previousAppointment.assigned_to : assignedTo;

    if (scheduleChange) {
      if (!['scheduled', 'confirmed'].includes(status || previousAppointment.status)) v.fail('Reschedule only an open appointment.', 409);
      await assertVisitAvailable(client, { clinicianId, patientId: previousAppointment.patient_id,
        date: appointmentDateValue(date), time, excludeAppointmentId: id });
    } else if (['scheduled', 'confirmed'].includes(status || previousAppointment.status)) {
      await assertSchedulingAvailable(client, { clinicianId, patientId: previousAppointment.patient_id,
        startAt: appointmentStartAt(date, time), durationMinutes: 30, excludeAppointmentId: id });
    }
    const result = await client.query(
      `UPDATE appointments SET
        status = COALESCE($1, status),
        notes = COALESCE($2, notes),
        scheduled_date = COALESCE($3, scheduled_date),
        scheduled_time = COALESCE($4, scheduled_time),
        assigned_to = COALESCE($6, assigned_to),
        updated_at = NOW()
       WHERE id = $5 RETURNING *`,
      [status || null, notes || null, scheduledDate || null, scheduledTime || null, id, assignedTo || null]
    );

    appointment = result.rows[0];
    const changed = await recordAppointmentTransition(client, req, previousAppointment, appointment);
    if (changed) eventId = await queueAppointmentNotification(client, appointment, req.user.id);
    await client.query('COMMIT');
    committed = true;
  } catch (err) {
    if (err.code === 'SCHEDULE_CONFLICT') return sendSchedulingConflict(res, err);
    return next(err);
  } finally {
    if (client && !committed) await client.query('ROLLBACK').catch(() => {});
    client?.release();
  }
  const notification = await deliverNotification(eventId);
  return res.json({ success: true, message: 'Appointment updated', data: appointment, notification });
};

module.exports = { getAll, getToday, create, update, getVisitEstimates, setVisitEstimate, getProviderAvailability };
