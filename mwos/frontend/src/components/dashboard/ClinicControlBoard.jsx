import React, { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import api from '../../utils/api'
import PatientSearchSelect from '../common/PatientSearchSelect'
import ProviderAvailabilityPicker, { clinicDateKey, providerAvailabilityKey } from '../common/ProviderAvailabilityPicker'

const APPOINTMENT_TYPES = {
  prenatal: 'Prenatal',
  postnatal: 'Postnatal',
  consultation: 'Consultation',
  delivery: 'Delivery',
}

const TODAY_KEY = clinicDateKey()
const QUICK_BOOKING_DEFAULT = {
  patientId: '',
  assignedTo: '',
  appointmentType: 'prenatal',
  scheduledDate: TODAY_KEY,
  scheduledTime: '',
  notes: '',
}

export default function ClinicControlBoard() {
  const qc = useQueryClient()
  const [bookingForm, setBookingForm] = useState(QUICK_BOOKING_DEFAULT)
  const [bookingError, setBookingError] = useState('')
  const [notice, setNotice] = useState('')

  const { data: directory } = useQuery({
    queryKey: ['dashboard-directory'],
    queryFn: () => api.get('/interactions/directory').then((response) => response.data.data),
  })

  const bookingMutation = useMutation({
    mutationFn: (body) => api.post('/appointments', body),
    onMutate: () => { setBookingError(''); setNotice('') },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['dashboard'] })
      qc.invalidateQueries({ queryKey: ['dashboard-upcoming-appointments'] })
      qc.invalidateQueries({ queryKey: ['dashboard-calendar'] })
      qc.invalidateQueries({ queryKey: ['appointments'] })
      qc.invalidateQueries({ queryKey: providerAvailabilityKey })
      setBookingForm(QUICK_BOOKING_DEFAULT)
      setBookingError('')
      setNotice('Appointment saved.')
    },
    onError: (error) => {
      if (error.response?.status === 409) {
        qc.invalidateQueries({ queryKey: providerAvailabilityKey })
        setBookingForm(current => ({ ...current, scheduledTime: '' }))
      }
      setBookingError(error.response?.data?.message || 'Unable to book the appointment')
    },
  })

  const careTeam = useMemo(() => {
    const source = Array.isArray(directory?.staff) ? directory.staff : []
    return source.filter((member) => ['doctor', 'midwife', 'nurse'].includes(member.role)).slice(0, 4)
  }, [directory])

  const handleBookingSubmit = (event) => {
    event.preventDefault()
    if (!bookingForm.patientId || !bookingForm.assignedTo || !bookingForm.scheduledDate || !bookingForm.scheduledTime) {
      setBookingError('Select a patient, provider, and an available time before booking.')
      return
    }

    bookingMutation.mutate({
      patientId: bookingForm.patientId,
      assignedTo: bookingForm.assignedTo,
      appointmentType: bookingForm.appointmentType,
      scheduledDate: bookingForm.scheduledDate,
      scheduledTime: bookingForm.scheduledTime,
      notes: bookingForm.notes,
    })
  }

  return (
    <div className="space-y-6">
      <div className="rounded-[30px] border border-white/80 bg-white/92 p-5 shadow-[0_24px_60px_rgba(214,92,138,0.10)] backdrop-blur dark:border-slate-800 dark:bg-slate-950/80">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.28em] text-slate-400">Care team</p>
            <h3 className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-50">Doctors and midwives</h3>
          </div>
          <span className="badge badge-gray">{careTeam.length}</span>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {careTeam.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">No team members available.</p>
          ) : (
            careTeam.map((member) => (
              <div key={member.id} className="flex items-center gap-3 rounded-[22px] border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900/70">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-100 to-violet-100 text-sm font-semibold text-[#8b2154] dark:from-rose-400/20 dark:to-violet-400/20 dark:text-rose-100">
                  {(member.first_name?.[0] || '') + (member.last_name?.[0] || '')}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-slate-900 dark:text-slate-50">{member.first_name} {member.last_name}</p>
                  <p className="text-xs capitalize text-slate-500">{member.role}</p>
                </div>
                <span className="badge badge-gray capitalize">{member.activity_status || 'online'}</span>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="rounded-[30px] border border-white/80 bg-white/92 p-5 shadow-[0_24px_60px_rgba(214,92,138,0.10)] backdrop-blur dark:border-slate-800 dark:bg-slate-950/80">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.28em] text-slate-400">Quick booking</p>
            <h3 className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-50">Book appointment</h3>
          </div>
          <span className="badge badge-info">Live</span>
        </div>

        <form className="mt-4 space-y-3" onSubmit={handleBookingSubmit}>
          <PatientSearchSelect id="dashboard-booking-patient" label="Patient" status="active" value={bookingForm.patientId}
            onChange={patientId => setBookingForm(current => ({ ...current, patientId, scheduledTime: '' }))} required />

          <label className="block" htmlFor="dashboard-booking-type">
            <span className="label">Visit type</span>
            <select id="dashboard-booking-type" className="input" value={bookingForm.appointmentType}
              onChange={event => setBookingForm(current => ({ ...current, appointmentType: event.target.value }))}>
              {Object.entries(APPOINTMENT_TYPES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <ProviderAvailabilityPicker date={bookingForm.scheduledDate} providerId={bookingForm.assignedTo} time={bookingForm.scheduledTime}
            patientId={bookingForm.patientId || undefined} disabled={bookingMutation.isPending}
            onChange={fields => { setBookingError(''); setBookingForm(current => ({ ...current, ...fields })) }} />

          <div>
            <label className="label" htmlFor="dashboard-booking-notes">Notes</label>
            <textarea
              id="dashboard-booking-notes"
              className="input min-h-[96px]"
              value={bookingForm.notes}
              onChange={(event) => setBookingForm((current) => ({ ...current, notes: event.target.value }))}
              placeholder="Reason for visit, reminders, or triage notes."
            />
          </div>

          {bookingError && <div role="alert" className="alert-critical text-sm">{bookingError}</div>}
          {notice && <p role="status" className="text-sm">{notice}</p>}

          <button type="submit" className="btn-primary w-full justify-center sm:w-auto" disabled={bookingMutation.isPending || !bookingForm.patientId || !bookingForm.assignedTo || !bookingForm.scheduledTime}>
            {bookingMutation.isPending ? 'Booking...' : 'Book appointment'}
          </button>
        </form>
      </div>
    </div>
  )
}
