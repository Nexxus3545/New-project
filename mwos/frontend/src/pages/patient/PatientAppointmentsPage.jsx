import FacilityPhoto from '../../components/common/FacilityPhoto'
import { clinicFacilities } from '../../utils/clinicFacilities'
import React, { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import api from '../../utils/api'
import { Link, useSearchParams } from 'react-router-dom'
import AppIcon from '../../components/common/AppIcon'
import { appointmentLabel, generalAppointments, maternalAppointments, isMaternalAppointment } from '../../utils/patientCare'
import { formatCareDate, formatCareTime } from '../../utils/recordedCare'
import { WorkflowError } from '../../components/common/WorkflowForm'
import { EstimatedAmount, rateFor, useVisitEstimates, VisitEstimate } from '../../components/billing/VisitEstimate'
import ProviderAvailabilityPicker, { clinicDateKey, providerAvailabilityKey } from '../../components/common/ProviderAvailabilityPicker'

export default function PatientAppointmentsPage() {
  const estimates = useVisitEstimates()
  const queryClient = useQueryClient()
  const [searchParams] = useSearchParams()
  const [care, setCare] = useState('general')
  const [form, setForm] = useState({ appointmentType: 'consultation', scheduledDate: clinicDateKey(), scheduledTime: '', assignedTo: searchParams.get('provider') || '', notes: '' })
  const [receipt, setReceipt] = useState(null)
  const [action, setAction] = useState(null)
  const [notice, setNotice] = useState('')
  const [page, setPage] = useState(1)
  const patient = useQuery({ queryKey: ['patient-me-appointments'], queryFn: () => api.get('/patients/me').then((response) => response.data.data) })
  const appointments = useQuery({ queryKey: ['patient-appointments', page], queryFn: () => api.get('/appointments', { params: { limit: 20, page } }).then((response) => response.data) })
  const changeAppointment = useMutation({
    mutationFn: ({ id, ...payload }) => api.patch(`/appointments/${id}`, payload),
    onError: error => {
      if (error.response?.status !== 409) return
      queryClient.invalidateQueries({ queryKey: providerAvailabilityKey })
      setAction(current => current && ({ ...current, scheduledTime: '' }))
    },
    onSuccess: (response) => {
      const saved = response.data.data
      setNotice(saved.status === 'cancelled' ? 'Appointment cancelled. Your updated status is saved in MWOS.' : 'Preferred schedule updated. Please wait for the clinic to confirm your visit.')
      setAction(null)
      if (receipt?.id === saved.id) setReceipt(null)
      queryClient.invalidateQueries({ queryKey: ['patient-appointments'] })
      queryClient.invalidateQueries({ queryKey: ['patient-dashboard'] })
      queryClient.invalidateQueries({ queryKey: providerAvailabilityKey })
    },
  })
  const beginAction = (item, type) => {
    changeAppointment.reset()
    setNotice('')
    const scheduledDate = clinicDateKey(item.scheduled_date)
    setAction({ id: item.id, type, assignedTo: item.assigned_to || '', scheduledDate: scheduledDate >= clinicDateKey() ? scheduledDate : clinicDateKey(), scheduledTime: '' })
  }
  const booking = useMutation({
    onError: error => {
      if (error.response?.status !== 409) return
      estimates.refetch()
      queryClient.invalidateQueries({ queryKey: providerAvailabilityKey })
      if (error.response.data?.code !== 'ESTIMATE_CHANGED') setForm(current => ({ ...current, scheduledTime: '' }))
    },
    mutationFn: (payload) => api.post('/appointments', payload, { timeout: 30000 }).then((response) => ({ ...response.data.data, notification: response.data.notification })),
    onSuccess: (saved) => {
      setReceipt(saved)
      queryClient.invalidateQueries({ queryKey: ['patient-appointments'] })
      queryClient.invalidateQueries({ queryKey: ['patient-dashboard'] })
      queryClient.invalidateQueries({ queryKey: providerAvailabilityKey })
    },
  })
  const update = (key, value) => { setForm((current) => ({ ...current, [key]: value })); booking.reset() }
  const submit = (event) => {
    event.preventDefault()
    if (booking.isPending || receipt || !patient.data?.id || !form.assignedTo || !form.scheduledTime) return
    const pregnancy = (patient.data.pregnancies || []).find((item) => item?.status === 'active')
    booking.mutate({ ...form, expectedEstimate: rateFor(estimates.data, form.appointmentType), patientId: patient.data.id, pregnancyId: isMaternalAppointment(form.appointmentType) ? pregnancy?.id || null : null })
  }
  const options = care === 'maternal' ? maternalAppointments : generalAppointments

  return <div className="space-y-6">
    <Link className="btn-primary" to="/my/scheduling">View doctor schedules & book a consultation</Link>
    <div className="page-header"><div><h1 className="page-title">My appointments</h1><p className="page-sub">Choose a general checkup or pregnancy-related visit, then select your healthcare provider and visit time.</p></div></div>
      <FacilityPhoto facility={clinicFacilities.reception} />
    <section className="card" aria-label="Request a clinic appointment">
      <h2 className="section-title flex items-center gap-2"><AppIcon name="calendar" />Request a clinic appointment</h2>
      {patient.isLoading ? <p role="status">Loading your patient record...</p> : patient.isError ? <div role="alert" className="alert-critical">Your patient record could not be loaded. Please refresh before booking.</div> : receipt ? (
        <div role="status" className="rounded-2xl border border-teal-200 bg-teal-50 p-5 text-teal-950 dark:border-teal-800 dark:bg-teal-950 dark:text-teal-100">
          <h3 className="font-semibold">Your appointment request was saved</h3>
          <p className="mt-2">Booking estimate · <EstimatedAmount amount={receipt.estimated_visit_fee} /></p>
          <p className="mt-2">{appointmentLabel(receipt.appointment_type)} | {formatCareDate(receipt.scheduled_date)} | {formatCareTime(receipt.scheduled_time)}</p>
          <p className="mt-2 text-sm">Reference: {receipt.id}. Status: {receipt.status || 'scheduled'}. Wait for the clinic to confirm your visit; you do not need to send this request again.</p>
          {receipt.notification ? <p className="mt-2 text-sm">{receipt.notification.email === 'accepted' ? 'The email server accepted your appointment update. Check your inbox or spam folder; delivery is not guaranteed.' : receipt.notification.email === 'unconfigured' ? 'Your request is saved in MWOS. Email updates are not active because the clinic email sender is not connected yet.' : 'Your request is saved in MWOS, but email delivery could not be confirmed. Check Notifications for the latest update.'}</p> : null}
          <button type="button" className="btn-secondary mt-4" onClick={() => { setReceipt(null); setForm((current) => ({ ...current, scheduledTime: '', notes: '' })); booking.reset() }}>Request another visit</button>
        </div>
      ) : <form onSubmit={submit} className="mt-4 space-y-4">
        <div className="grid gap-4 md:grid-cols-2">
          <div><label htmlFor="appointment-care" className="label">Visit category</label><select id="appointment-care" className="input" value={care} onChange={(event) => { setCare(event.target.value); update('appointmentType', event.target.value === 'maternal' ? 'prenatal' : 'consultation') }}><option value="general">General clinic care</option><option value="maternal">Pregnancy / postnatal care</option></select></div>
          <div><label htmlFor="appointment-type" className="label">Appointment type</label><select id="appointment-type" className="input" value={form.appointmentType} onChange={(event) => update('appointmentType', event.target.value)}>{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></div>
          <div className="md:col-span-2">
            <ProviderAvailabilityPicker date={form.scheduledDate} providerId={form.assignedTo} time={form.scheduledTime} patientId={patient.data?.id}
              disabled={booking.isPending} onChange={fields => { setForm(current => ({ ...current, ...fields })); booking.reset() }} />
          </div>
          <div className="md:col-span-2"><label htmlFor="appointment-notes" className="label">Reason for visit (optional)</label><textarea id="appointment-notes" className="input" maxLength={2000} value={form.notes} onChange={(event) => update('notes', event.target.value)} /></div>
        </div>
        <p className="text-sm text-slate-500">{care === 'general' ? 'No pregnancy details are required for a general checkup.' : 'You can request your first prenatal visit even without an existing pregnancy record. Clinic staff will review your details.'}</p>
        {booking.isError ? <div role="alert" className="alert-critical">{booking.error.response?.data?.message || 'We could not confirm whether your request was saved. Check the list below or contact the clinic before trying again.'}</div> : null}
        <VisitEstimate query={estimates} type={form.appointmentType} />
        <button className="btn-primary" type="submit" disabled={booking.isPending || !patient.data?.id || !estimates.data || !form.assignedTo || !form.scheduledTime}>{booking.isPending ? 'Saving request...' : 'Send appointment request'}</button>
      </form>}
    </section>
    <section className="card" aria-label="Appointment history"><h2 className="section-title">Your appointment history</h2>
      <p className="mt-2 text-sm text-slate-500">You can change an unconfirmed schedule or cancel an open appointment. Contact the clinic to reschedule a confirmed visit. All times are Philippine time.</p>
      {notice && <p role="status" className="mt-4 rounded-xl bg-teal-50 p-4 text-teal-950">{notice}</p>}
      {action && <form aria-label={action.type === 'cancel' ? 'Cancel appointment' : 'Change preferred schedule'} className="my-4 space-y-4 rounded-xl border border-slate-200 p-4" onSubmit={(event) => {
        event.preventDefault()
        if (!changeAppointment.isPending) {
          if (action.type === 'cancel') changeAppointment.mutate({ id: action.id, status: 'cancelled' })
          else if (action.assignedTo && action.scheduledTime) changeAppointment.mutate({ id: action.id, assignedTo: action.assignedTo, scheduledDate: action.scheduledDate, scheduledTime: action.scheduledTime })
        }
      }}>
        <h3 className="font-semibold">{action.type === 'cancel' ? 'Cancel this appointment?' : 'Change preferred schedule'}</h3>
        {action.type === 'cancel' ? <p className="text-sm">This releases your booked time. To book again, submit a new appointment request.</p> :
          <ProviderAvailabilityPicker date={action.scheduledDate} providerId={action.assignedTo} time={action.scheduledTime}
            patientId={patient.data?.id} excludeAppointmentId={action.id} disabled={changeAppointment.isPending}
            onChange={fields => { setAction(current => ({ ...current, ...fields })); changeAppointment.reset() }} />}
        <WorkflowError error={changeAppointment.error} />
        <div className="flex flex-wrap gap-3"><button className="btn-primary" type="submit" disabled={changeAppointment.isPending || (action.type !== 'cancel' && (!action.assignedTo || !action.scheduledTime))}>{changeAppointment.isPending ? 'Saving...' : action.type === 'cancel' ? 'Confirm cancellation' : 'Save preferred schedule'}</button><button type="button" className="btn-secondary" disabled={changeAppointment.isPending} onClick={() => { setAction(null); changeAppointment.reset() }}>Keep appointment</button></div>
      </form>}
      {appointments.isLoading ? <p role="status">Loading appointments...</p> : appointments.isError ? <div role="alert">Appointments could not be loaded. <button className="btn-secondary" onClick={() => appointments.refetch()}>Try again</button></div> : !appointments.data?.data?.length ? <p className="text-sm text-slate-500">No appointments recorded yet.</p> : <ul className="divide-y divide-slate-200 dark:divide-slate-700">{appointments.data.data.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-4"><div><p className="font-semibold">{appointmentLabel(item.appointment_type)}</p>{item.estimated_visit_fee != null && <p className="mt-1 text-sm">Booking estimate · <EstimatedAmount amount={item.estimated_visit_fee} /></p>}<p className="mt-1 text-sm text-slate-500">{formatCareDate(item.scheduled_date)} | {formatCareTime(item.scheduled_time)}{item.assigned_to_name ? ` | ${item.assigned_to_name}` : ''}</p></div><span className="badge badge-gray">{item.status.replaceAll('_', ' ')}</span>{item.availability_id ? <Link className="btn-secondary" to="/my/scheduling">Review consultation</Link> : ['scheduled', 'confirmed'].includes(item.status) && <div className="flex flex-wrap gap-2">{item.status === 'scheduled' && <button type="button" className="btn-secondary" disabled={changeAppointment.isPending} onClick={() => beginAction(item, 'reschedule')}>Change schedule</button>}<button type="button" className="btn-secondary" disabled={changeAppointment.isPending} onClick={() => beginAction(item, 'cancel')}>Cancel appointment</button></div>}</li>)}</ul>}
      {(appointments.data?.pagination?.pages || 1) > 1 && <div className="mt-4 flex items-center gap-3"><button className="btn-secondary" disabled={page === 1 || appointments.isFetching} onClick={() => { setPage(page - 1); setAction(null) }}>Previous</button><span>Page {page} of {appointments.data.pagination.pages}</span><button className="btn-secondary" disabled={page >= appointments.data.pagination.pages || appointments.isFetching} onClick={() => { setPage(page + 1); setAction(null) }}>Next</button></div>}
    </section>
  </div>
}
