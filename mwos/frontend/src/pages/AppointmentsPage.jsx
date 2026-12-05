import { WorkflowError } from '../components/common/WorkflowForm'
import React, { useMemo, useRef, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import api from '../utils/api'
import {Link} from 'react-router-dom'
import CoverCard from '../components/common/CoverCard'
import PatientSearchSelect from '../components/common/PatientSearchSelect'
import { EditVisitEstimates, EstimatedAmount, rateFor, useVisitEstimates, VisitEstimate } from '../components/billing/VisitEstimate'
import { useAuthStore } from '../store/authStore'
import { clinicFacilities } from '../utils/clinicFacilities'
import ProviderAvailabilityPicker, { clinicDateKey, providerAvailabilityKey } from '../components/common/ProviderAvailabilityPicker'

const APPOINTMENT_TYPES = {
  prenatal: 'Prenatal',
  postnatal: 'Postnatal',
  consultation: 'General checkup',
  follow_up: 'General follow-up',
  lab_review: 'Laboratory result review',
  postpartum: 'Postpartum',
  delivery: 'Delivery',
}

const STATUS_TONE = {
  scheduled: 'badge-info',
  confirmed: 'badge-success',
  completed: 'badge-gray',
  cancelled: 'badge-danger',
  no_show: 'badge-warning',
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const TODAY_KEY = clinicDateKey()

const DEFAULT_FORM = {
  patientId: '',
  assignedTo: '',
  appointmentType: 'consultation',
  scheduledDate: TODAY_KEY,
  scheduledTime: '',
  notes: '',
}

const toDateKey = (value) => {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''

  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

const formatDateLabel = (value) => {
  if (!value) return ''
  return new Date(value).toLocaleDateString('en-PH', {
    month: 'short',
    day: 'numeric',
  })
}

const formatTimeLabel = (value) => (value ? value.slice(0, 5) : '--')

export default function AppointmentsPage() {
  const isAdmin = useAuthStore(state => state.user?.role === 'admin')
  const estimates = useVisitEstimates()
  const qc = useQueryClient()
  const [reschedule, setReschedule] = useState(null)
  const [notice, setNotice] = useState('')
  const remind = useMutation({mutationFn:id=>api.post(`/appointments/${id}/remind`),onSuccess:r=>setNotice(r.data.message)})
  const bookingFormRef = useRef(null)
  const [calendarMonth, setCalendarMonth] = useState(() => new Date())
  const [selectedDateKey, setSelectedDateKey] = useState(TODAY_KEY)
  const [form, setForm] = useState(DEFAULT_FORM)
  const [bookingPatient, setBookingPatient] = useState(null)
  const [error, setError] = useState('')
  const selectBookingPatient = (patientId, patient) => {
    setBookingPatient(patient ?? null)
    setForm(current => ({ ...current, patientId, scheduledTime: '' }))
  }

  const calendarRange = useMemo(() => {
    const start = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1)
    start.setDate(start.getDate() - start.getDay())
    const end = new Date(start)
    end.setDate(end.getDate() + 41)
    return { from: toDateKey(start), to: toDateKey(end) }
  }, [calendarMonth])
  const { data, isLoading, error: listError, refetch } = useQuery({
    queryKey: ['appointments', calendarRange],
    queryFn: async () => {
      const rows = []
      let page = 1
      let pages = 1
      do {
        const response = await api.get('/appointments', { params: { ...calendarRange, limit: 200, page } })
        rows.push(...response.data.data)
        pages = response.data.pagination?.pages || 1
        page += 1
      } while (page <= pages)
      return rows
    },
  })

  const createMut = useMutation({
    mutationFn: (body) => api.post('/appointments', body),
    onSuccess: () => {
      qc.invalidateQueries({queryKey:['appointments']})
      qc.invalidateQueries({ queryKey: providerAvailabilityKey })
      setNotice('Appointment saved.')
      setForm(DEFAULT_FORM)
      setBookingPatient(null)
      setError('')
    },
    onError: (err) => {
      if (err.response?.status === 409) {
        estimates.refetch()
        qc.invalidateQueries({ queryKey: providerAvailabilityKey })
        if (err.response.data?.code !== 'ESTIMATE_CHANGED') setForm(current => ({ ...current, scheduledTime: '' }))
      }
      setError(err.response?.data?.message || 'Failed to schedule appointment')
    },
  })

  const updateMut = useMutation({
    mutationFn: ({ id, ...body }) => api.patch(`/appointments/${id}`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['appointments'] })
      qc.invalidateQueries({ queryKey: providerAvailabilityKey })
      setReschedule(null)
      setNotice('Appointment updated.')
    },
    onError: err => {
      if (err.response?.status !== 409) return
      qc.invalidateQueries({ queryKey: providerAvailabilityKey })
      setReschedule(current => current && ({ ...current, scheduledTime: '' }))
    },
  })

  const appointments = data || []

  const appointmentByDate = useMemo(() => {
    return appointments.reduce((acc, appointment) => {
      const key = toDateKey(appointment.scheduled_date)
      if (!acc[key]) acc[key] = []
      acc[key].push(appointment)
      return acc
    }, {})
  }, [appointments])

  const metrics = useMemo(() => {
    const scheduled = appointments.filter((item) => item.status === 'scheduled').length
    const confirmed = appointments.filter((item) => item.status === 'confirmed').length
    const completed = appointments.filter((item) => item.status === 'completed').length
    const todayCount = appointments.filter((item) => toDateKey(item.scheduled_date) === TODAY_KEY).length

    return [
      { label: 'Today', value: todayCount, helper: 'Appointments booked for today' },
      { label: 'Scheduled', value: scheduled, helper: 'Waiting for clinic action' },
      { label: 'Confirmed', value: confirmed, helper: 'Ready for visit' },
      { label: 'Completed', value: completed, helper: 'Closed records' },
    ]
  }, [appointments])

  const calendarCells = useMemo(() => {
    const firstOfMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1)
    const start = new Date(firstOfMonth)
    start.setDate(firstOfMonth.getDate() - firstOfMonth.getDay())

    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(start)
      date.setDate(start.getDate() + index)
      const key = toDateKey(date)

      return {
        key,
        date,
        day: date.getDate(),
        inMonth: date.getMonth() === calendarMonth.getMonth(),
        appointments: appointmentByDate[key] || [],
      }
    })
  }, [appointmentByDate, calendarMonth])

  const selectedAppointments = appointmentByDate[selectedDateKey] || []

  const monthLabel = calendarMonth.toLocaleDateString('en-PH', {
    month: 'long',
    year: 'numeric',
  })

  const openForm = (dateKey = selectedDateKey) => {
    setError('')
    setForm((current) => ({
      ...current,
      scheduledDate: dateKey >= TODAY_KEY ? dateKey : TODAY_KEY,
      scheduledTime: '',
    }))
    bookingFormRef.current?.scrollIntoView({ block: 'start' })
    bookingFormRef.current?.querySelector('input')?.focus({ preventScroll: true })
  }

  const closeForm = () => {
    setError('')
    setBookingPatient(null)
    setForm(DEFAULT_FORM)
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    if (form.patientId && form.assignedTo && form.scheduledTime && !createMut.isPending) {
      createMut.mutate({ ...form, expectedEstimate: rateFor(estimates.data, form.appointmentType) })
    }
  }

  const handleCellClick = (cellKey) => {
    setSelectedDateKey(cellKey)
    if (cellKey >= TODAY_KEY) setForm(current => ({ ...current, scheduledDate: cellKey, scheduledTime: '' }))
  }

  const startReschedule = appointment => {
    updateMut.reset()
    setReschedule({
      id: appointment.id, patientId: appointment.patient_id, assignedTo: appointment.assigned_to || '',
      scheduledDate: toDateKey(appointment.scheduled_date) >= TODAY_KEY ? toDateKey(appointment.scheduled_date) : TODAY_KEY,
      scheduledTime: '', notes: appointment.notes || '',
    })
  }

  const moveMonth = (direction) => {
    setCalendarMonth((current) => {
      const next = new Date(current)
      next.setMonth(current.getMonth() + direction)
      return next
    })
  }

  const sortedAppointments = useMemo(() => {
    return [...appointments].sort((left, right) => {
      const leftKey = `${left.scheduled_date || ''} ${left.scheduled_time || ''}`
      const rightKey = `${right.scheduled_date || ''} ${right.scheduled_time || ''}`
      return leftKey.localeCompare(rightKey)
    })
  }, [appointments])

  return (
    <div className="space-y-6">
      <Link className="btn-primary" to="/scheduling">Doctor availability & consultation approvals</Link>
      {isAdmin && <EditVisitEstimates labels={APPOINTMENT_TYPES} query={estimates} />}
      {listError && <div className="card" role="alert"><WorkflowError error={listError}/><button type="button" className="btn-secondary" onClick={()=>refetch()}>Reload appointments</button></div>}
      <WorkflowError error={updateMut.error || remind.error} />
      {notice && <p className="card" role="status">{notice}</p>}
      {reschedule && <form className="card space-y-4" aria-label="Review appointment schedule" onSubmit={event => {
        event.preventDefault()
        const { patientId, ...changes } = reschedule
        if (changes.assignedTo && changes.scheduledTime && !updateMut.isPending) updateMut.mutate(changes)
      }}>
        <h2 className="section-title">Review appointment schedule</h2>
        <ProviderAvailabilityPicker date={reschedule.scheduledDate} providerId={reschedule.assignedTo} time={reschedule.scheduledTime}
          patientId={reschedule.patientId} excludeAppointmentId={reschedule.id} disabled={updateMut.isPending}
          onChange={fields => setReschedule(current => ({ ...current, ...fields }))} />
        <label className="block"><span className="label">Clinic note</span><textarea className="input" value={reschedule.notes}
          onChange={event => setReschedule(current => ({ ...current, notes: event.target.value }))} maxLength={3000} /></label>
        <div className="flex flex-wrap gap-3">
          <button className="btn-primary" type="submit" disabled={updateMut.isPending || !reschedule.assignedTo || !reschedule.scheduledTime}>{updateMut.isPending ? 'Saving…' : 'Save schedule'}</button>
          <button className="btn-secondary" type="button" disabled={updateMut.isPending} onClick={() => setReschedule(null)}>Cancel</button>
        </div>
      </form>}

      <div className="grid gap-6 xl:grid-cols-[1.02fr_0.98fr]">
        <div className="rounded-[32px] border border-white/80 bg-gradient-to-br from-[#fff6fb] via-white to-[#f4efff] p-6 shadow-[0_24px_60px_rgba(214,92,138,0.10)] backdrop-blur dark:border-slate-800 dark:bg-slate-950/70">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
            <div className="max-w-3xl">
              <p className="text-xs font-semibold uppercase tracking-[0.28em] text-[#b44b79]/70 dark:text-[#e8b4d1]/80">Appointment control</p>
              <h1 className="mt-2 text-3xl font-semibold text-slate-900 dark:text-slate-50">Appointments</h1>
              <p className="mt-2 text-sm leading-7 text-slate-500 dark:text-slate-400">
                Manage prenatal, postnatal, consultation, and delivery bookings with a calendar-first scheduling board.
              </p>
            </div>
            <button onClick={() => openForm(selectedDateKey)} className="btn-primary self-start xl:self-auto">
              + Schedule Appointment
            </button>
          </div>

          <div className="mt-6 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {metrics.map((metric) => (
              <div key={metric.label} className="rounded-[24px] border border-white/80 bg-white/90 p-4 shadow-sm dark:border-slate-800 dark:bg-slate-950/80">
                <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-400">{metric.label}</p>
                <p className="mt-3 text-3xl font-semibold text-slate-900 dark:text-slate-50">{metric.value}</p>
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{metric.helper}</p>
              </div>
            ))}
          </div>
        </div>

        <CoverCard
          image={clinicFacilities.reception.src}
          label="Reception & visit planning"
          title="A schedule that feels organized, readable, and calm."
          description="Coordinate visit requests and arrival details with the clinic reception and care team."
          chips={['Calendar', 'Bookings', 'Follow-up']}
          tone="lavender"
          className="h-full min-h-[22rem]"
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.35fr_0.85fr]">
        <div className="space-y-6">
          <div className="rounded-[30px] border border-white/80 bg-white/90 p-5 shadow-[0_24px_60px_rgba(15,118,110,0.08)] backdrop-blur dark:border-slate-800 dark:bg-slate-950/80">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.28em] text-slate-400">Calendar</p>
                <h2 className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-50">{monthLabel}</h2>
              </div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => moveMonth(-1)} className="btn-secondary rounded-full px-4 py-2">
                  Prev
                </button>
                <button type="button" onClick={() => moveMonth(1)} className="btn-secondary rounded-full px-4 py-2">
                  Next
                </button>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-7 gap-2 text-center text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">
              {WEEKDAYS.map((day) => (
                <div key={day} className="py-2">
                  {day}
                </div>
              ))}
            </div>

            <div className="mt-3 grid grid-cols-7 gap-2">
              {calendarCells.map((cell) => {
                const isSelected = cell.key === selectedDateKey
                const isToday = cell.key === TODAY_KEY
                return (
                  <button
                    key={cell.key}
                    type="button"
                    onClick={() => handleCellClick(cell.key)}
                    className={`min-h-[128px] rounded-[22px] border p-3 text-left transition ${
                      isSelected
                        ? 'border-[var(--accent)] bg-rose-50 shadow-sm dark:bg-rose-950/30'
                        : cell.inMonth
                          ? 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950/60 dark:hover:bg-slate-900'
                          : 'border-slate-100 bg-slate-50/70 text-slate-400 dark:border-slate-800 dark:bg-slate-950/30'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className={`text-sm font-semibold ${isToday ? 'text-[var(--accent)]' : 'text-slate-900 dark:text-slate-50'}`}>
                        {cell.day}
                      </span>
                      {cell.appointments.length ? (
                        <span className="rounded-full bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-white">
                          {cell.appointments.length}
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-3 space-y-2">
                      {cell.appointments.slice(0, 3).map((appointment) => (
                        <div
                          key={appointment.id}
                          className={`rounded-xl border px-3 py-2 text-xs shadow-sm ${
                            STATUS_TONE[appointment.status] === 'badge-danger'
                              ? 'border-rose-200 bg-rose-50 text-rose-800'
                              : STATUS_TONE[appointment.status] === 'badge-success'
                                ? 'border-violet-200 bg-violet-50 text-violet-800'
                                : 'border-amber-200 bg-amber-50 text-amber-800'
                          }`}
                        >
                          <p className="font-semibold">{appointment.patient_name}</p>
                          <p className="mt-1 text-[11px] opacity-80">
                            {formatTimeLabel(appointment.scheduled_time)} - {APPOINTMENT_TYPES[appointment.appointment_type] || appointment.appointment_type}
                          </p>
                        </div>
                      ))}
                      {cell.appointments.length > 3 ? (
                        <p className="text-xs text-slate-400">+{cell.appointments.length - 3} more</p>
                      ) : null}
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="rounded-[30px] border border-white/80 bg-white/90 p-5 shadow-[0_24px_60px_rgba(15,118,110,0.08)] backdrop-blur dark:border-slate-800 dark:bg-slate-950/80">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.28em] text-slate-400">Appointments feed</p>
                <h2 className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-50">Upcoming appointments</h2>
              </div>
              <span className="badge badge-gray">{appointments.length}</span>
            </div>

            {isLoading ? (
              <div className="flex justify-center py-12">
                <div className="loading-spinner h-8 w-8" />
              </div>
            ) : sortedAppointments.length === 0 ? (
              <p className="mt-6 text-sm text-slate-500">No appointments have been scheduled yet.</p>
            ) : (
              <div className="mt-5 space-y-3">
                {sortedAppointments.map((appointment) => (
                  <div key={appointment.id} className="rounded-[22px] border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900/70">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-50">{appointment.patient_name}</p>
                        <p className="mt-1 text-xs text-slate-500">
                          {APPOINTMENT_TYPES[appointment.appointment_type] || appointment.appointment_type} - {formatDateLabel(appointment.scheduled_date)} {formatTimeLabel(appointment.scheduled_time)}
                        </p>
                        {appointment.estimated_visit_fee != null && <p className="mt-1 text-sm">Booking estimate · <EstimatedAmount amount={appointment.estimated_visit_fee} /></p>}
                        <p className="mt-2 text-xs text-slate-500">{appointment.notes || 'No notes recorded.'}</p>
                      </div>
                      <span className={`badge ${STATUS_TONE[appointment.status] || 'badge-gray'}`}>{appointment.status}</span>
                    </div>

                    {appointment.availability_id ? (
                      <Link to="/scheduling" className="btn-secondary btn-sm mt-4">Open consultation workflow</Link>
                    ) : ['scheduled','confirmed'].includes(appointment.status) ? (
                      <div className="mt-4 flex flex-wrap gap-2">
                        {appointment.status === 'scheduled' && <button type="button" className="btn-primary btn-sm" disabled={updateMut.isPending} onClick={()=>updateMut.mutate({id:appointment.id,status:'confirmed'})}>Accept appointment</button>}
                        <button type="button" className="btn-secondary btn-sm" onClick={() => startReschedule(appointment)}>Reschedule</button>
                        {appointment.status === 'confirmed' && <button type="button" className="btn-secondary btn-sm" disabled={remind.isPending} onClick={()=>remind.mutate(appointment.id)}>Add portal reminder</button>}
                        <button type="button" className="btn-secondary btn-sm" disabled={updateMut.isPending} onClick={()=>updateMut.mutate({id:appointment.id,status:'no_show'})}>Mark no-show</button>
                        <button
                          type="button"
                          onClick={() => updateMut.mutate({ id: appointment.id, status: 'completed' })}
                          className="btn-secondary btn-sm"
                        >
                          Mark done
                        </button>
                        <button
                          type="button"
                          onClick={() => updateMut.mutate({ id: appointment.id, status: 'cancelled' })}
                          className="btn-danger btn-sm"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="space-y-6">
          <div className="rounded-[30px] border border-white/80 bg-white/90 p-5 shadow-[0_24px_60px_rgba(15,118,110,0.08)] backdrop-blur dark:border-slate-800 dark:bg-slate-950/80">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.28em] text-slate-400">Booking form</p>
                <h2 className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-50">Book Appointment</h2>
              </div>
              <span className="badge badge-info">{formatDateLabel(selectedDateKey)}</span>
            </div>

            {error ? <div className="alert-critical mt-4 text-sm">{error}</div> : null}

            <form ref={bookingFormRef} onSubmit={handleSubmit} className="mt-5 scroll-mt-24 space-y-4">
              <PatientSearchSelect id="appointment-patient" label="Patient" value={form.patientId} selectedPatient={bookingPatient} onChange={selectBookingPatient} status="active" required />

              <label className="block">
                <span className="label">Visit type</span>
                <select value={form.appointmentType} className="input"
                  onChange={event => setForm(current => ({ ...current, appointmentType: event.target.value }))}>
                  {Object.entries(APPOINTMENT_TYPES).map(([type, label]) => <option key={type} value={type}>{label}</option>)}
                </select>
              </label>
              <ProviderAvailabilityPicker date={form.scheduledDate} providerId={form.assignedTo} time={form.scheduledTime}
                patientId={form.patientId || undefined} disabled={createMut.isPending}
                onChange={fields => {
                  setError('')
                  if (fields.scheduledDate) setSelectedDateKey(fields.scheduledDate)
                  setForm(current => ({ ...current, ...fields }))
                }} />

              <div>
                <label className="label">Notes</label>
                <textarea
                  value={form.notes}
                  onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))}
                  className="input"
                  rows={4}
                />
              </div>

              <VisitEstimate query={estimates} type={form.appointmentType} />
              <div className="flex gap-3 pt-2">
                <button type="submit" disabled={createMut.isPending || !estimates.data || !form.patientId || !form.assignedTo || !form.scheduledTime} className="btn-primary flex-1 justify-center">
                  {createMut.isPending ? 'Scheduling...' : 'Schedule'}
                </button>
                <button type="button" onClick={closeForm} className="btn-secondary">
                  Cancel
                </button>
              </div>
            </form>
          </div>

          <div className="rounded-[30px] border border-white/80 bg-white/90 p-5 shadow-[0_24px_60px_rgba(15,118,110,0.08)] backdrop-blur dark:border-slate-800 dark:bg-slate-950/80">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.28em] text-slate-400">Selected day</p>
                <h2 className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-50">{formatDateLabel(selectedDateKey)}</h2>
              </div>
              <button type="button" onClick={() => openForm(selectedDateKey)} className="btn-secondary btn-sm">
                Book this day
              </button>
            </div>

            <div className="mt-4 space-y-3">
              {selectedAppointments.length === 0 ? (
                <p className="text-sm text-slate-500">No appointments are scheduled for this day.</p>
              ) : (
                selectedAppointments.map((appointment) => (
                  <div key={appointment.id} className="rounded-[22px] border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900/70">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-50">{appointment.patient_name}</p>
                        <p className="mt-1 text-xs text-slate-500">
                          {formatTimeLabel(appointment.scheduled_time)} - {APPOINTMENT_TYPES[appointment.appointment_type] || appointment.appointment_type}
                        </p>
                      </div>
                      <span className={`badge ${STATUS_TONE[appointment.status] || 'badge-gray'}`}>{appointment.status}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

    </div>
  )
}
