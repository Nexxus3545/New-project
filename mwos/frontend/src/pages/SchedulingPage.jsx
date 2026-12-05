import React,{useState} from 'react'
import {Link,useSearchParams} from 'react-router-dom'
import {useQuery,useMutation,useQueryClient} from '@tanstack/react-query'
import {useAuthStore} from '../store/authStore'
import api from '../utils/api'
import {WorkflowForm,WorkflowError,QueryState,required} from '../components/common/WorkflowForm'
import {awaitingConsultationPayment,consultationHasFutureSlot,getConsultationBillId,isOnlineConsultationBill} from '../utils/consultationBilling'
import ClinicPaymentInstructions from '../components/billing/ClinicPaymentInstructions'
import AppIcon from '../components/common/AppIcon'
import { providerAvailabilityKey } from '../components/common/ProviderAvailabilityPicker'

const dateKey=d=>new Date(d).toLocaleDateString('en-CA',{timeZone:'Asia/Manila'})
const labels={scheduled:'Pending approval',awaiting_payment:'Approved · awaiting payment',payment_review:'Payment under verification',confirmed:'Confirmed',completed:'Completed',cancelled:'Cancelled',declined:'Declined',rescheduled:'Alternative schedule proposed'}
const money=n=>new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP'}).format(Number(n)||0)
const providerRoles = { doctor: 'Doctor', midwife: 'Midwife', nurse: 'Nurse' }
const canSchedule = schedule => schedule.provider_available !== false && schedule.status === 'available' &&
  schedule.reserved < schedule.max_appointments &&
  Date.parse(`${dateKey(schedule.service_date)}T${String(schedule.ends_at).slice(0, 5)}:00+08:00`) > Date.now()

function ConsultationRequest({ request, patient, manager, begin, perform, pending }) {
 const a = request
 const expiredPaymentSlot = awaitingConsultationPayment(a) && !consultationHasFutureSlot(a)
 const telehealthPath = patient ? '/my/telehealth' : '/telehealth'
 return <article className="space-y-2 rounded-2xl border p-4">
  <div className="flex flex-wrap justify-between gap-3">
   <div>
    <h3 className="font-semibold">{patient ? a.provider_name : a.patient_name}</h3>
    <p className="text-sm">{dateKey(a.scheduled_date)} · {String(a.scheduled_time).slice(0,5)} PHT · {a.consultation_mode === 'online' ? 'Online' : 'In person'} · {money(a.consultation_fee)}</p>
   </div>
   <strong className="text-sm text-rose-800 dark:text-rose-200">{labels[a.status] || a.status}</strong>
  </div>
  {expiredPaymentSlot && <p className="text-sm">The scheduled consultation time has passed. Contact the clinic to reconcile the bill or arrange a new schedule.</p>}
  <p className="whitespace-pre-wrap text-sm">{a.notes}</p>
  {a.review_note && <p className="rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800">Clinic note: {a.review_note}</p>}
  {a.payments?.map(payment => <p key={payment.id} className="text-xs text-slate-600 dark:text-slate-300">Payment {payment.status} · {payment.payment_method} · {payment.reference} · {money(payment.amount)}{payment.review_note ? ' · ' + payment.review_note : ''}</p>)}
  {a.billing_id && a.status === 'awaiting_payment' && consultationHasFutureSlot(a) && <ClinicPaymentInstructions billId={a.billing_id} patient={patient} />}
  <div className="flex flex-wrap gap-2">
   {manager && a.status === 'scheduled' && <button type="button" className="btn-primary" onClick={() => begin('review',a)}>Review request</button>}
   {patient && a.status === 'awaiting_payment' && !expiredPaymentSlot && <button type="button" className="btn-primary" onClick={() => begin('payment',a)}>Submit payment reference</button>}
   {manager && a.status === 'payment_review' && <button type="button" className="btn-primary" onClick={() => begin('verify',a)}>Verify payment</button>}
   {manager && a.status === 'confirmed' && <button type="button" disabled={pending} className="btn-secondary" onClick={() => perform(`/scheduling/requests/${a.id}/complete`,{})}>Mark completed</button>}
   {['scheduled','awaiting_payment','payment_review','confirmed'].includes(a.status) && !a.teleconsult_id && <button type="button" disabled={pending} className="btn-secondary" onClick={() => perform(`/scheduling/requests/${a.id}/cancel`,{})}>Cancel request</button>}
   {a.teleconsult_id && <Link className="btn-primary" to={telehealthPath}>Open consultation in MWOS</Link>}
  </div>
 </article>
}

export default function SchedulingPage(){
 const user=useAuthStore(s=>s.user),patient=user.role==='patient',manager=['admin','doctor'].includes(user.role),qc=useQueryClient()
 const [search] = useSearchParams()
 const billId = getConsultationBillId(search)
 const [providerFilter, setProviderFilter] = useState(search.get('provider') || '')
 const [scheduleMode, setScheduleMode] = useState('online')
 const [day,setDay]=useState(dateKey(new Date())),[view,setView]=useState('month'),[window,setWindow]=useState(null),[form,setForm]=useState(null),[notice,setNotice]=useState('')
 const base=new Date(day+'T12:00:00+08:00'),first=new Date(base),last=new Date(base)
 if(view==='month'){first.setDate(1);last.setMonth(last.getMonth()+1,0)}else if(view==='week'){first.setDate(first.getDate()-first.getDay());last.setDate(first.getDate()+6)}
 const from=dateKey(first),to=dateKey(last),days=[];for(let d=new Date(first);d<=last;d.setDate(d.getDate()+1))days.push(dateKey(d))
 const availability=useQuery({queryKey:['schedule-windows',from,to],queryFn:()=>api.get('/scheduling/availability',{params:{from,to}}).then(r=>r.data.data),enabled:!billId})
 const providers=useQuery({queryKey:['schedule-providers'],queryFn:()=>api.get('/scheduling/providers').then(r=>r.data.data),enabled:!billId})
 const requests=useQuery({queryKey:['schedule-requests'],queryFn:()=>api.get('/scheduling/requests').then(r=>r.data.data),enabled:patient||manager})
 const slots=useQuery({queryKey:['schedule-slots',window?.id],queryFn:()=>api.get(`/scheduling/availability/${window.id}/slots`).then(r=>r.data.data),enabled:!!window})
 const refreshAvailability = () => {
  qc.invalidateQueries({queryKey:['schedule-windows']})
  qc.invalidateQueries({queryKey:['schedule-slots']})
  qc.invalidateQueries({queryKey:providerAvailabilityKey})
 }
 const save=useMutation({
  mutationFn:({path,body,method='post'})=>api[method](path,body),
  onError:error=>{ if (error.response?.status === 409) refreshAvailability() },
  onSuccess:()=>{refreshAvailability();qc.invalidateQueries({queryKey:['schedule-requests']});qc.invalidateQueries({queryKey:['appointments']});setForm(null);setNotice('Saved. Availability and consultation status are up to date.')},
 })
 const begin=(kind,row)=>{save.reset();setNotice('');setForm({kind,row})}
 const perform=(path,body,method)=>save.mutate({path,body,method})
 const visibleSchedules = (availability.data || []).filter(schedule => !providerFilter || schedule.provider_id === providerFilter)
 let fields=[],initial={},title='',path=''
 if(form?.kind==='availability'){
  title='Add provider availability';path='/scheduling/availability';initial={date:day,startTime:'09:00',endTime:'12:00',slotMinutes:30,maxAppointments:6,mode:scheduleMode,fee:scheduleMode==='online'?500:0}
  const eligible = (providers.data || []).filter(provider => scheduleMode !== 'online' || provider.role === 'doctor')
  fields=[...(user.role==='admin'?[required(['providerId','Healthcare provider','select',eligible.map(p=>[p.id,`${p.name} · ${providerRoles[p.role]}`])])]:[]),required(['date','Consultation date','date']),required(['startTime','Starts at (Philippine time)','time']),required(['endTime','Ends at (Philippine time)','time']),required(['slotMinutes','Minutes per consultation','select',[15,30,45,60]]),required(['maxAppointments','Maximum bookings','number']),required(['fee','Consultation fee (PHP)','number'])]
 }else if(form?.kind==='book'){
  title='Request this consultation';path='/scheduling/requests';initial={availabilityId:form.row.schedule.id,time:form.row.time};fields=[required(['reason','Reason / information for your clinician','textarea'])]
 }else if(form?.kind==='review'){
  title='Review consultation request';path=`/scheduling/requests/${form.row.id}/review`;fields=[required(['action','Decision','select',[['approve','Approve'],['decline','Decline'],['reschedule','Propose another schedule']]]),['note','Reason or proposed alternative date and time','textarea']]
 }else if(form?.kind==='payment'){
  title='Submit a payment reference';path=`/scheduling/requests/${form.row.id}/payment`;fields=[required(['method','Payment method','select',[['bank_transfer','Bank transfer / InstaPay QR'],'cash','gcash','card','other']]),required(['reference','Receipt / transaction reference'])]
 }else if(form?.kind==='verify'){
  title='Verify payment against clinic records';path=`/scheduling/requests/${form.row.id}/verify-payment`;fields=[required(['action','Decision','select',[['verify','Verified against actual records'],['reject','Reject / needs correction']]]),['confirmedAgainstRecords','I checked the actual receipt or payment provider record','checkbox'],required(['note','Verification evidence / reason','textarea'])]
 }
 const feedback = <>
  {notice && <p role="status" className="card text-emerald-700">{notice}</p>}
  {form?.kind==='book' && <p className="card text-sm">{form.row.schedule.provider_name} · {dateKey(form.row.schedule.service_date)} at {form.row.time} PHT<br/><strong>Consultation fee · {money(form.row.schedule.fee)}</strong><br/>Payment instructions appear after the clinic approves your request.</p>}
  {form ? <WorkflowForm key={form.kind + (form.kind === 'availability' ? scheduleMode : '') + (form.row?.schedule?.id||'')+(form.row?.id||form.row?.time||'')} title={title} fields={fields} initial={initial} onSave={body=>perform(path,body)} pending={save.isPending} error={save.error} onCancel={()=>setForm(null)} submitLabel="Submit">
    {form.kind === 'availability' && <div className="flex flex-wrap gap-2">
      {Object.entries({ online: 'Online consultation', in_person: 'In-person visit' }).map(([mode, label]) => (
        <button key={mode} type="button" className={scheduleMode === mode ? 'btn-primary' : 'btn-secondary'} aria-pressed={scheduleMode === mode}
          disabled={save.isPending} onClick={() => { setScheduleMode(mode); save.reset() }}>{label}</button>
      ))}
    </div>}
  </WorkflowForm> : <WorkflowError error={save.error}/>}
 </>

 if (billId) {
  const bill = (requests.data ?? []).find(request => request.id === billId && isOnlineConsultationBill(request))
  const telehealthPath = patient ? '/my/telehealth' : '/telehealth'
  return <div className="mx-auto max-w-3xl space-y-4">
   <header className="page-header">
    <div><h1 className="page-title">Consultation bill</h1><p className="page-sub">Check the consultation fee and the clinic’s payment review.</p></div>
    <Link to={telehealthPath} className="btn-secondary">Back to Telehealth</Link>
   </header>
   {patient || manager ? <QueryState query={requests}>
    {bill ? <>
     {(!form?.row || form.row.id === bill.id) && feedback}
     <section className="card space-y-3" aria-label="Online consultation billing details">
      <p className="text-sm">Bill reference <span className="break-all font-mono">{bill.billing_id}</span></p>
      <p className="text-sm text-slate-600 dark:text-slate-300">The clinic verifies submitted references against its payment records.</p>
      <ConsultationRequest request={bill} patient={patient} manager={manager} begin={begin} perform={perform} pending={save.isPending} />
     </section>
    </> : <p className="card" role="status">This consultation bill is unavailable for your account.</p>}
   </QueryState> : <p className="card" role="status">This consultation bill is unavailable for your account.</p>}
  </div>
 }

 return <div className="space-y-5"><header className="page-header"><div><h1 className="page-title">Consultation schedules</h1><p className="page-sub">Choose a reviewed doctor, request a time, and follow approval and payment progress.</p></div>{manager&&<button className="btn-primary" onClick={()=>begin('availability')}>Add availability</button>}</header>
  <nav className="flex flex-wrap gap-3"><Link className="btn-secondary" to={patient?'/my/appointments':'/appointments'}>Visit records</Link><Link className="btn-secondary" to={patient?'/my/telehealth':'/telehealth'}>Open Telehealth</Link></nav>
  <p className="text-sm text-slate-500">All schedules use Philippine time. Open an approved request to see payment instructions. The clinic verifies submitted references. For emergencies, seek immediate medical assistance.</p>
  {feedback}
  <section className="card space-y-4">
   <div className="flex flex-wrap items-end gap-3">
    <label className="text-sm">Date<input className="input mt-1" type="date" value={day}
      onChange={event => { if (event.target.value) { setDay(event.target.value); setWindow(null) } }} /></label>
    <label className="text-sm">Healthcare provider<select className="input mt-1" value={providerFilter}
      onChange={event => { setProviderFilter(event.target.value); setWindow(null) }}>
      <option value="">All providers</option>
      {providerFilter && !(providers.data || []).some(provider => provider.id === providerFilter) &&
        <option value={providerFilter}>Selected provider</option>}
      {(providers.data || []).map(provider => <option key={provider.id} value={provider.id}>{provider.name}</option>)}
    </select></label>
    <div className="flex flex-wrap gap-2">{['month','week','day'].map(mode => <button key={mode}
      className={view===mode?'btn-primary':'btn-secondary'} aria-pressed={view===mode} onClick={() => setView(mode)}>
      {mode[0].toUpperCase()+mode.slice(1)}
    </button>)}</div>
   </div>
   <p className="text-sm">{from} — {to} · Select a date to see its available times.</p>
   <QueryState query={availability}>
    <div className={view==='day'?'grid gap-2':'grid grid-cols-2 gap-2 sm:grid-cols-7'}>
     {days.map(date => {
      const windows = visibleSchedules.filter(schedule => dateKey(schedule.service_date) === date)
      const bookings = (requests.data || []).filter(appointment => dateKey(appointment.scheduled_date) === date)
      const open = windows.filter(canSchedule).length
      return <button key={date} aria-pressed={day===date}
       className={`min-h-24 rounded-xl border p-2 text-left text-sm ${day===date?'border-rose-500 bg-rose-50 dark:bg-rose-950/50':'border-slate-200 dark:border-slate-700'}`}
       onClick={() => { setDay(date); setWindow(null) }}>
       <strong>{new Date(date+'T12:00:00').toLocaleDateString('en-PH',{weekday:'short',day:'numeric'})}</strong>
       <span className="block text-sm text-slate-700 dark:text-slate-300">{open ? `${open} open ${open === 1 ? 'window' : 'windows'}` : 'No open schedule'}</span>
       {bookings.length > 0 && <span className="mt-1 block text-sm text-rose-800 dark:text-rose-200">{bookings.length} consultation(s)</span>}
      </button>
     })}
    </div>
   </QueryState>
  </section>
  <section className="grid gap-4 lg:grid-cols-2">
   <div className="card space-y-3">
    <h2 className="section-title">Provider availability · {day}</h2>
    {visibleSchedules.filter(schedule => dateKey(schedule.service_date) === day).map(schedule => (
     <article key={schedule.id} className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
      <div className="flex items-start gap-3">
       <span className="rounded-lg bg-rose-100 p-2 text-rose-800 dark:bg-rose-950 dark:text-rose-200"><AppIcon name="health" /></span>
       <div className="min-w-0">
        <h3 className="break-words font-semibold">{schedule.provider_name}</h3>
        <p className="text-sm">{providerRoles[schedule.provider_role] || 'Healthcare provider'}{schedule.specialization ? ` · ${schedule.specialization}` : ''}</p>
       </div>
      </div>
      <p className="mt-2 text-sm">{String(schedule.starts_at).slice(0,5)}–{String(schedule.ends_at).slice(0,5)} PHT · {schedule.slot_minutes} min · {schedule.consultation_mode==='online'?'Online':'In person'} · {money(schedule.fee)}</p>
      <p className="my-2 text-sm">{canSchedule(schedule) ? 'Open schedule' : 'Unavailable'} · {schedule.reserved}/{schedule.max_appointments} reserved</p>
      <div className="flex flex-wrap gap-2">
       <button className="btn-secondary" type="button" onClick={() => setWindow(schedule)}>View time slots</button>
       {manager && (user.role==='admin'||schedule.provider_id===user.id) && (
        <button disabled={save.isPending || Number(schedule.reserved) > 0} className="btn-secondary" type="button"
         onClick={() => perform(`/scheduling/availability/${schedule.id}`,{status:schedule.status==='available'?'blocked':'available'},'patch')}>
         {schedule.status==='available'?'Block schedule':'Reopen schedule'}
        </button>
       )}
      </div>
     </article>
    ))}
    {availability.isSuccess && !visibleSchedules.some(schedule => dateKey(schedule.service_date)===day) &&
      <p className="text-sm text-slate-700 dark:text-slate-300" role="status">No provider schedule is posted for this date. Choose another date or provider.</p>}
   </div>
   <div className="card space-y-3">
    <h2 className="section-title">{window ? window.provider_name + ' · time slots' : 'Select a provider schedule'}</h2>
    {window && <QueryState query={slots}>
     <div className="flex flex-wrap gap-2">{(slots.data || []).map(slot => (
      <button key={slot.time} type="button" className="btn-secondary" disabled={!slot.available || !patient || save.isPending}
        onClick={() => begin('book', { ...slot, schedule: window })}>{slot.time}{slot.available ? '' : ' · unavailable'}</button>
     ))}</div>
     {!(slots.data || []).some(slot => slot.available) && <p role="status" className="text-sm">No open times in this schedule.</p>}
     {!patient && <p className="text-sm text-slate-700 dark:text-slate-300">Patients submit requests from their own account.</p>}
    </QueryState>}
   </div>
  </section>
  {(patient||manager)&&<section className="card space-y-4"><h2 className="section-title">Consultation requests</h2><QueryState query={requests}>{!(requests.data||[]).length&&<p>No consultation requests yet.</p>}{(requests.data||[]).map(request=><ConsultationRequest key={request.id} request={request} patient={patient} manager={manager} begin={begin} perform={perform} pending={save.isPending} />)}</QueryState></section>}
 </div>
}
