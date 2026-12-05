const { query, getClient } = require('../config/database');
const { fail, uuid } = require('../utils/workflowValidation');

const inWindow = "eta_at >= NOW() - INTERVAL '2 hours'";
const routeFields = 'id, status, eta_at, started_at, updated_at';
const wrap = handler => async (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  try { await handler(req, res); } catch (error) { next(error); }
};

const mine = wrap(async (req, res) => {
  const result = await query(
    `SELECT r.id, CASE WHEN r.status='en_route' AND NOT (${inWindow}) THEN 'expired' ELSE r.status END AS status,
       r.eta_at, r.started_at, r.updated_at
     FROM patient_routes r JOIN patients p ON p.id=r.patient_id
     WHERE p.user_id=$1 AND p.is_active ORDER BY r.started_at DESC LIMIT 1`,
    [req.user.id]
  );
  res.json({ success: true, data: result.rows[0] || null });
});

const start = wrap(async (req, res) => {
  const minutes = Number(req.body?.etaMinutes);
  if (!Number.isInteger(minutes) || minutes < 5 || minutes > 180) fail('Enter an estimated travel time from 5 to 180 minutes.');
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const patient = (await client.query('SELECT id FROM patients WHERE user_id=$1 AND is_active FOR UPDATE', [req.user.id])).rows[0];
    if (!patient) fail('An active clinic record is required.', 404);
    await client.query(
      `UPDATE patient_routes SET status='expired', updated_at=NOW()
       WHERE patient_id=$1 AND status='en_route' AND NOT (${inWindow})`, [patient.id]
    );
    const fresh = (await client.query(
      `INSERT INTO patient_routes (patient_id,eta_at,updated_by)
       VALUES($1,NOW()+$2::int * INTERVAL '1 minute',$3)
       ON CONFLICT (patient_id) WHERE status='en_route' DO NOTHING RETURNING ${routeFields}`,
      [patient.id, minutes, req.user.id]
    )).rows[0];
    const route = fresh || (await client.query(`SELECT ${routeFields} FROM patient_routes WHERE patient_id=$1 AND status='en_route'`, [patient.id])).rows[0];
    if (fresh) await client.query(
      `INSERT INTO notifications(user_id,title,body,metadata,created_by)
       SELECT id,'Patient en route','Open Patient Routing for the arrival estimate.',$1,$2
       FROM users WHERE is_active AND role IN ('admin','doctor','nurse','midwife')`,
      [{ route: '/patient-routing', routeId: route.id }, req.user.id]
    );
    await client.query('COMMIT');
    res.status(fresh ? 201 : 200).json({ success: true, data: route });
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
});

const queue = wrap(async (req, res) => {
  const result = await query(
    `SELECT r.id,r.eta_at,r.started_at,p.patient_code,CONCAT_WS(' ',p.first_name,p.last_name) AS patient_name
     FROM patient_routes r JOIN patients p ON p.id=r.patient_id
     WHERE r.status='en_route' AND p.is_active AND ${inWindow} ORDER BY r.eta_at,r.started_at,r.id`
  );
  res.json({ success: true, data: result.rows });
});

const finish = (status, ownerOnly) => wrap(async (req, res) => {
  const result = await query(
    `UPDATE patient_routes r SET status=$1,updated_at=NOW(),updated_by=$2 FROM patients p
     WHERE r.id=$3 AND r.patient_id=p.id AND r.status='en_route' AND ${inWindow}
       AND p.is_active AND (NOT $4::boolean OR p.user_id=$2)
     RETURNING r.id,r.status,r.eta_at,r.started_at,r.updated_at`,
    [status, req.user.id, uuid(req.params.id), ownerOnly]
  );
  if (!result.rows[0]) fail('Active trip not found.', 404);
  res.json({ success: true, data: result.rows[0] });
});

module.exports = { mine, start, queue, cancel: finish('cancelled', true), arrive: finish('arrived', false) };
