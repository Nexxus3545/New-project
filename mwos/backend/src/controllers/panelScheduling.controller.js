const {query,getClient}=require('../config/database');
const v=require('../utils/workflowValidation');
const {lockScheduling,appointmentStartAt,assertSchedulingAvailable,findSchedulingConflicts,recordAppointmentTransition}=require('../utils/teleconsultScheduling');
const { reviewedProviders, windowReservations } = require('../utils/visitAvailability');
async function confirmCall(c,a,actor) {
  if(a.consultation_mode!=='online'||a.teleconsult_id)return;
  const start=appointmentStartAt(a.scheduled_date,a.scheduled_time);
  const window=(await c.query('SELECT slot_minutes FROM provider_availability WHERE id=$1',[a.availability_id])).rows[0];
  const t=(await c.query("INSERT INTO conversation_threads(thread_type,title,patient_id,created_by) VALUES('tele_consult','Scheduled MWOS consultation',$1,$2) RETURNING id",[a.patient_id,actor])).rows[0];
  for(const user of new Set([a.patient_user_id,a.assigned_to,actor].filter(Boolean)))await c.query('INSERT INTO conversation_participants(thread_id,user_id)VALUES($1,$2)',[t.id,user]);
  const s=(await c.query("INSERT INTO tele_consult_sessions(thread_id,patient_id,requested_by,clinician_id,trigger_source,reason,meeting_provider,meeting_url,status,start_at,duration_minutes)VALUES($1,$2,$3,$4,'appointment',$5,'external','','scheduled',$6,$7)RETURNING id",[t.id,a.patient_id,a.patient_user_id,a.assigned_to,a.notes||'Scheduled consultation',start,window.slot_minutes])).rows[0];
  await c.query('UPDATE appointments SET teleconsult_id=$1 WHERE id=$2',[s.id,a.id]);
}
const providers = async (req, res, next) => {
  try {
    const reviewed = await reviewedProviders({ query });
    const data = req.user.role === 'patient' ? reviewed.filter(provider => provider.role === 'doctor') : reviewed;
    res.json({ success: true, data });
  } catch (error) { next(error); }
};
const complete=async(req,res,next)=>{try{await tx(async c=>{if(!privileged(req.user))v.fail('Clinic review required.',403);const a=await managed(req,c);if(a.status!=='confirmed')v.fail('Only confirmed consultations can be completed.',409);if(Date.parse(appointmentStartAt(a.scheduled_date,a.scheduled_time))>Date.now())v.fail('A future consultation cannot be marked completed.',409);if(a.teleconsult_id){const s=(await c.query('SELECT status FROM tele_consult_sessions WHERE id=$1',[a.teleconsult_id])).rows[0];if(s.status!=='completed')v.fail('Complete the video consultation from Telehealth first.',409)}await c.query("UPDATE appointments SET status='completed',updated_at=NOW()WHERE id=$1",[a.id]);await notice(c,a.patient_user_id,'Consultation completed','Your consultation status has been updated.',a.id,req.user.id)});res.json({success:true})}catch(e){next(e)}};
const ONLINE_DEFAULT_FEE = 500;
const consultationFee = (mode, fee) => mode === 'online' && (!fee || Number(fee) === 0)
  ? ONLINE_DEFAULT_FEE : v.money(fee, 'Consultation fee', false) / 100;
const privileged=u=>u.role==='admin'||u.role==='doctor';
const day=x=>x instanceof Date?`${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`:String(x);
const minutes=t=>Number(String(t).slice(0,2))*60+Number(String(t).slice(3,5));
const wrap=fn=>async(req,res,next)=>{try{await fn(req,res)}catch(e){next(e)}};
async function tx(fn){const c=await getClient();try{await c.query('BEGIN');await lockScheduling(c);const r=await fn(c);await c.query('COMMIT');return r}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}}
async function notice(c,userId,title,body,appointmentId,actor){if(!userId)return;await c.query("INSERT INTO notifications(user_id,title,body,metadata,created_by)VALUES($1,$2,$3,$4,$5)",[userId,title,body,{route:(await c.query('SELECT role FROM users WHERE id=$1',[userId])).rows[0]?.role==='patient'?'/my/scheduling':'/scheduling',appointmentId},actor])}
async function managed(req,c){const a=(await c.query('SELECT a.*,p.user_id AS patient_user_id FROM appointments a JOIN patients p ON p.id=a.patient_id WHERE a.id=$1 FOR UPDATE OF a',[v.uuid(req.params.id)])).rows[0];if(!a||!a.availability_id)v.fail('Consultation request not found.',404);if(req.user.role==='patient'?a.patient_user_id!==req.user.id:!privileged(req.user)||(req.user.role==='doctor'&&a.assigned_to!==req.user.id))v.fail('This appointment is outside your access.',403);return a}
async function eligible(client, providerId, doctorsOnly = true) {
  const [provider] = await reviewedProviders(client, providerId);
  if (!provider || (doctorsOnly && provider.role !== 'doctor')) {
    v.fail(doctorsOnly ? 'Choose an active doctor with a current reviewed credential.' :
      'Choose an active healthcare provider with a current reviewed credential.');
  }
}
const availability = wrap(async (req, res) => {
  const from = v.date(req.query.from || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' }), 'Start date');
  const to = v.date(req.query.to || '2099-12-31', 'End date');
  const [{ rows }, reviewed] = await Promise.all([
    query(`SELECT a.*, u.first_name || ' ' || u.last_name AS provider_name,
          u.role AS provider_role, sr.specialization, ${windowReservations()} AS reserved
      FROM provider_availability a JOIN users u ON u.id=a.provider_id
      LEFT JOIN staff_registry sr ON sr.user_id=u.id
      WHERE a.service_date BETWEEN $1 AND $2 ORDER BY a.service_date, a.starts_at`, [from, to]),
    reviewedProviders({ query }),
  ]);
  const active = new Set(reviewed.map(provider => provider.id));
  const visible = req.user.role === 'patient'
    ? rows.filter(row => row.provider_role === 'doctor' && active.has(row.provider_id)) : rows;
  const data = visible.map(row => ({
    ...row, provider_available: active.has(row.provider_id),
    fee: consultationFee(row.consultation_mode, row.fee),
  }));
  res.json({ success: true, data });
});
const slots = wrap(async (req, res) => {
  const { rows } = await query(
    `SELECT a.*, ${windowReservations()} AS reserved FROM provider_availability a WHERE a.id=$1`, [v.uuid(req.params.id)]
  );
  const schedule = rows[0];
  if (!schedule) v.fail('Schedule not found.', 404);
  const [provider] = await reviewedProviders({ query }, schedule.provider_id);
  if (req.user.role === 'patient' && provider?.role !== 'doctor') v.fail('Consultation schedule not found.', 404);
  const patient = req.user.role === 'patient' ? (await query('SELECT id FROM patients WHERE user_id=$1', [req.user.id])).rows[0] : null;
  const canBook = provider && schedule.status === 'available' && schedule.reserved < schedule.max_appointments;
  const result = [];
  for (let minute = minutes(schedule.starts_at); minute + schedule.slot_minutes <= minutes(schedule.ends_at); minute += schedule.slot_minutes) {
    const time = `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
    const startAt = appointmentStartAt(schedule.service_date, time);
    const available = Boolean(canBook && Date.parse(startAt) > Date.now() && !(await findSchedulingConflicts({ query }, {
      clinicianId: schedule.provider_id, patientId: patient?.id, startAt, durationMinutes: schedule.slot_minutes,
    })).length);
    result.push({ time, available });
  }
  res.json({ success: true, data: result });
});
const saveAvailability=wrap(async(req,res)=>{if(!privileged(req.user))v.fail('Only a doctor or clinic administrator may manage schedules.',403);const b=req.body,provider=req.user.role==='doctor'?req.user.id:v.uuid(b.providerId);const result=await tx(async c=>{const mode=v.choice(b.mode,'Consultation type',['online','in_person']);await eligible(c,provider,mode==='online');v.date(b.date,'Date');if(!/^\d{2}:\d{2}$/.test(b.startTime)||!/^\d{2}:\d{2}$/.test(b.endTime)||minutes(b.endTime)<=minutes(b.startTime)||minutes(b.endTime)>1440||Number(b.startTime.slice(3))>59||Number(b.endTime.slice(3))>59)v.fail('Enter a valid start and end time.');const duration=v.choice(Number(b.slotMinutes),'Duration',[15,30,45,60],30),max=v.number(b.maxAppointments,'Daily capacity',1,100,true,true),fee=consultationFee(mode,b.fee);if(Date.parse(appointmentStartAt(b.date,b.endTime))<=Date.now())v.fail('Choose a future schedule.');const overlaps=await c.query("SELECT id FROM provider_availability WHERE provider_id=$1 AND service_date=$2 AND status='available' AND starts_at<$4::time AND ends_at>$3::time",[provider,b.date,b.startTime,b.endTime]);if(overlaps.rows.length)v.fail('This schedule overlaps an existing availability window.',409);return(await c.query('INSERT INTO provider_availability(provider_id,service_date,starts_at,ends_at,slot_minutes,max_appointments,consultation_mode,fee)VALUES($1,$2,$3,$4,$5,$6,$7,$8)RETURNING *',[provider,b.date,b.startTime,b.endTime,duration,max,mode,fee])).rows[0]});res.status(201).json({success:true,data:result})});
const blockAvailability=wrap(async(req,res)=>{if(!privileged(req.user))v.fail('Schedule management is restricted.',403);await tx(async c=>{const a=(await c.query(`SELECT a.*, ${windowReservations()} AS reserved FROM provider_availability a WHERE a.id=$1 FOR UPDATE OF a`,[v.uuid(req.params.id)])).rows[0];if(!a)v.fail('Schedule not found.',404);if(req.user.role!=='admin'&&a.provider_id!==req.user.id)v.fail('Manage your own schedule.',403);const status=v.choice(req.body.status,'Status',['available','blocked','cancelled']);if(a.reserved>0)v.fail('Review and cancel or reschedule linked appointments before changing this availability.',409);if(status==='available'){await eligible(c,a.provider_id,a.consultation_mode==='online');if(Date.parse(appointmentStartAt(a.service_date,a.ends_at))<=Date.now())v.fail('A past schedule cannot be reopened.',409);if((await c.query("SELECT id FROM provider_availability WHERE id<>$1 AND provider_id=$2 AND service_date=$3 AND status='available' AND starts_at<$5::time AND ends_at>$4::time",[a.id,a.provider_id,a.service_date,a.starts_at,a.ends_at])).rows.length)v.fail('Reopening this schedule would overlap another availability window.',409)}await c.query('UPDATE provider_availability SET status=$1,updated_at=NOW()WHERE id=$2',[status,a.id])});res.json({success:true})});
const requests=wrap(async(req,res)=>{const params=[],where=[];if(req.user.role==='patient'){params.push(req.user.id);where.push('p.user_id=$1')}else if(req.user.role==='doctor'){params.push(req.user.id);where.push('a.assigned_to=$1')}else if(req.user.role!=='admin')v.fail('Consultation requests are restricted.',403);res.json({success:true,data:(await query(`SELECT a.*,p.first_name||' '||p.last_name AS patient_name,u.first_name||' '||u.last_name AS provider_name,(SELECT json_agg(r ORDER BY r.created_at DESC)FROM consultation_payment_reviews r WHERE r.appointment_id=a.id) AS payments FROM appointments a JOIN patients p ON p.id=a.patient_id LEFT JOIN users u ON u.id=a.assigned_to WHERE a.availability_id IS NOT NULL ${where.length?'AND '+where.join(' AND '):''} ORDER BY a.scheduled_date,a.scheduled_time`,params)).rows})});
const book=wrap(async(req,res)=>{if(req.user.role!=='patient')v.fail('Use the patient account to submit a consultation request.',403);const result=await tx(async c=>{const p=(await c.query('SELECT id FROM patients WHERE user_id=$1',[req.user.id])).rows[0];if(!p)v.fail('Complete your patient profile first.',400);const a=(await c.query(`SELECT a.*, ${windowReservations()} AS reserved FROM provider_availability a WHERE a.id=$1 FOR UPDATE OF a`,[v.uuid(req.body.availabilityId)])).rows[0];if(!a||a.status!=='available')v.fail('This schedule is unavailable.',409);await eligible(c,a.provider_id);const time=String(req.body.time||'');if(!/^\d{2}:\d{2}$/.test(time)||Number(time.slice(3))>59)v.fail('Choose a listed time slot.');const m=minutes(time);if(m<minutes(a.starts_at)||m+a.slot_minutes>minutes(a.ends_at)||(m-minutes(a.starts_at))%a.slot_minutes)v.fail('Choose a listed time slot.');const start=appointmentStartAt(a.service_date,time);if(Date.parse(start)<=Date.now())v.fail('Choose a future consultation.');if(a.reserved>=a.max_appointments)v.fail('This schedule is fully booked.',409);await assertSchedulingAvailable(c,{clinicianId:a.provider_id,patientId:p.id,startAt:start,durationMinutes:a.slot_minutes});const r=(await c.query("INSERT INTO appointments(patient_id,assigned_to,appointment_type,scheduled_date,scheduled_time,status,notes,created_by,availability_id,consultation_mode,consultation_fee)VALUES($1,$2,'consultation',$3,$4,'scheduled',$5,$6,$7,$8,$9)RETURNING *",[p.id,a.provider_id,a.service_date,time,v.text(req.body.reason,'Reason',3000,true),req.user.id,a.id,a.consultation_mode,consultationFee(a.consultation_mode,a.fee)])).rows[0];await notice(c,a.provider_id,'Consultation request','Review the requested appointment in Scheduling.',r.id,req.user.id);return r});res.status(201).json({success:true,data:result})});
const review = wrap(async (req, res) => {
  if (!privileged(req.user)) v.fail('Only the assigned doctor or administrator may review requests.', 403);
  const result = await tx(async (client) => {
    const appointment = await managed(req, client);
    if (appointment.status !== 'scheduled') v.fail('This request has already been reviewed.', 409);
    if (req.body.action === 'approve') {
      await eligible(client, appointment.assigned_to);
      if (Date.parse(appointmentStartAt(appointment.scheduled_date, appointment.scheduled_time)) <= Date.now()) {
        v.fail('This requested time has passed. Propose a new schedule.', 409);
      }
    }
    const action = v.choice(req.body.action, 'Decision', ['approve', 'decline', 'reschedule']);
    const fee = consultationFee(appointment.consultation_mode, appointment.consultation_fee);
    const status = action === 'decline' ? 'declined' : action === 'reschedule' ? 'rescheduled' : fee > 0 ? 'awaiting_payment' : 'confirmed';
    const note = v.text(req.body.note, 'Review or alternative schedule', 3000, action !== 'approve');
    let bill = null;
    if (status === 'awaiting_payment') {
      const { rows } = await client.query(
        "INSERT INTO billing(patient_id,service_type,amount,total_amount,notes,created_by) VALUES($1,$2,$3,$3,$4,$5) RETURNING id",
        [appointment.patient_id, 'Consultation (' + appointment.consultation_mode + ')', fee, 'Appointment ' + appointment.id, req.user.id]
      );
      bill = rows[0].id;
    }
    await client.query(
      'UPDATE appointments SET status=$1,review_note=$2,billing_id=$3,consultation_fee=$5,updated_at=NOW() WHERE id=$4',
      [status, note, bill, appointment.id, fee]
    );
    await recordAppointmentTransition(client, req, appointment, { ...appointment, status });
    if (status === 'confirmed') {
      await confirmCall(client, appointment, req.user.id);
      await notice(client, appointment.assigned_to, 'Consultation confirmed', 'Review your confirmed consultation in Scheduling.', appointment.id, req.user.id);
    }
    await notice(client, appointment.patient_user_id, 'Consultation ' + status.replaceAll('_', ' '),
      note || 'Review your appointment and any payment requirements in Scheduling.', appointment.id, req.user.id);
    return { status };
  });
  res.json({ success: true, data: result });
});
const submitPayment=wrap(async(req,res)=>{if(req.user.role!=='patient')v.fail('Submit using your patient account.',403);const result=await tx(async c=>{const a=await managed(req,c);if(a.status!=='awaiting_payment')v.fail('This appointment is not awaiting a payment reference.',409);if(Date.parse(appointmentStartAt(a.scheduled_date,a.scheduled_time))<=Date.now())v.fail('This appointment time has passed. Contact the clinic before sending a payment.',409);const b=req.body,reference=v.text(b.reference,'Transaction reference',150,true),method=v.choice(b.method,'Payment method',['cash','bank_transfer','gcash','card','other']);const bill=(await c.query('SELECT * FROM billing WHERE id=$1 FOR UPDATE',[a.billing_id])).rows[0];if(!bill)v.fail('Billing record not found.',409);if((await c.query('SELECT id FROM consultation_payment_reviews WHERE appointment_id=$1 AND reference=$2',[a.id,reference])).rows.length)v.fail('This reference was already submitted. Use the corrected reference or contact the clinic.',409);const r=(await c.query('INSERT INTO consultation_payment_reviews(appointment_id,bill_id,submitted_by,amount,payment_method,reference)VALUES($1,$2,$3,$4,$5,$6)RETURNING *',[a.id,bill.id,req.user.id,bill.total_amount,method,reference])).rows[0];await c.query("UPDATE appointments SET status='payment_review',updated_at=NOW()WHERE id=$1",[a.id]);await notice(c,a.assigned_to,'Payment needs verification','Verify the transaction against actual payment records. A reference or screenshot alone is not proof.',a.id,req.user.id);return r});res.status(201).json({success:true,data:result})});
const verifyPayment=wrap(async(req,res)=>{if(!privileged(req.user))v.fail('Payment verification is restricted.',403);await tx(async c=>{const a=await managed(req,c);if(a.status!=='payment_review')v.fail('No pending payment review.',409);const b=req.body,action=v.choice(b.action,'Decision',['verify','reject']),note=v.text(b.note,'Verification evidence',3000,true);if(action==='verify'&&b.confirmedAgainstRecords!==true)v.fail('Confirm that you checked the actual payment records.');const r=(await c.query("SELECT * FROM consultation_payment_reviews WHERE appointment_id=$1 AND status='pending' FOR UPDATE",[a.id])).rows[0];if(!r)v.fail('No pending payment.',409);const bill=(await c.query('SELECT * FROM billing WHERE id=$1 FOR UPDATE',[r.bill_id])).rows[0];const paid=Number(bill.opening_paid_amount)+Number((await c.query('SELECT COALESCE(SUM(amount),0)AS amount FROM billing_payments WHERE bill_id=$1',[bill.id])).rows[0].amount);if(action==='verify'){await eligible(c,a.assigned_to);if(Date.parse(appointmentStartAt(a.scheduled_date,a.scheduled_time))<=Date.now())v.fail('This consultation time has passed. Contact the clinic to reconcile payment and arrange a new schedule.',409);if(paid!==0||Number(r.amount)!==Number(bill.total_amount))v.fail('Billing changed; reconcile the invoice before verification.',409);await c.query('INSERT INTO billing_payments(bill_id,amount,payment_method,reference,notes,request_id,recorded_by)VALUES($1,$2,$3,$4,$5,$6,$7)',[bill.id,r.amount,r.payment_method,r.reference,note,r.id,req.user.id]);await c.query("UPDATE billing SET payment_status='paid',payment_method=$1,updated_at=NOW()WHERE id=$2",[r.payment_method,bill.id])}await c.query('UPDATE consultation_payment_reviews SET status=$1,review_note=$2,reviewed_by=$3,reviewed_at=NOW()WHERE id=$4',[action==='verify'?'verified':'rejected',note,req.user.id,r.id]);await c.query('UPDATE appointments SET status=$1,updated_at=NOW()WHERE id=$2',[action==='verify'?'confirmed':'awaiting_payment',a.id]);if(action==='verify')await confirmCall(c,a,req.user.id);for(const u of[a.patient_user_id,a.assigned_to])await notice(c,u,action==='verify'?'Consultation confirmed':'Payment reference needs correction',note,a.id,req.user.id)});res.json({success:true})});
const cancel = wrap(async (req, res) => {
  await tx(async (client) => {
    const appointment = await managed(req, client);
    if (!['scheduled', 'awaiting_payment', 'payment_review', 'confirmed'].includes(appointment.status)) v.fail('This appointment is closed.', 409);
    if (appointment.teleconsult_id) v.fail('Contact the clinic to cancel the linked video consultation and reconcile the appointment.', 409);
    if (appointment.billing_id) {
      const { rows } = await client.query('SELECT payment_status FROM billing WHERE id=$1', [appointment.billing_id]);
      if (rows[0]?.payment_status === 'paid') v.fail('Contact the clinic to arrange cancellation and payment reconciliation.', 409);
    }
    await client.query(
      "UPDATE consultation_payment_reviews SET status='rejected',review_note='Appointment cancelled',reviewed_by=$1,reviewed_at=NOW() WHERE appointment_id=$2 AND status='pending'",
      [req.user.id, appointment.id]
    );
    await client.query("UPDATE appointments SET status='cancelled',updated_at=NOW() WHERE id=$1", [appointment.id]);
    await recordAppointmentTransition(client, req, appointment, { ...appointment, status: 'cancelled' });
    const recipient = req.user.role === 'patient' ? appointment.assigned_to : appointment.patient_user_id;
    await notice(client, recipient, 'Consultation cancelled', 'The appointment was cancelled and its slot released.', appointment.id, req.user.id);
  });
  res.json({ success: true });
});
module.exports={providers,complete,availability,slots,saveAvailability,blockAvailability,requests,book,review,submitPayment,verifyPayment,cancel};
