import React, { useId } from 'react'
import { useQuery } from '@tanstack/react-query'
import api from '../../utils/api'
import AppIcon from './AppIcon'

export const providerAvailabilityKey = ['visit-provider-availability']
export const clinicDateKey = (value = new Date()) => new Date(value).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
const providerRoles = { doctor: 'Doctor', midwife: 'Midwife', nurse: 'Nurse' }

export default function ProviderAvailabilityPicker({
  date, providerId, time, patientId, excludeAppointmentId, disabled, onChange,
}) {
  const id = useId()
  const availability = useQuery({
    queryKey: [...providerAvailabilityKey, date, patientId || null, excludeAppointmentId || null],
    queryFn: () => api.get('/appointments/provider-availability', { params: { date, patientId, excludeAppointmentId } }).then(response => response.data.data),
    enabled: /^\d{4}-\d{2}-\d{2}$/.test(date || '') && date >= clinicDateKey(),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: true,
  })
  const providers = availability.data || []
  const provider = providers.find(item => item.id === providerId)
  const hasSlots = providers.some(item => item.slots.length)

  return (
    <fieldset disabled={disabled} className="space-y-4 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
      <legend className="px-2 text-sm font-semibold">Healthcare provider availability</legend>
      <div className="flex flex-wrap items-start gap-4">
        <div className="w-full sm:max-w-56">
          <label htmlFor={`${id}-date`} className="label">Visit date</label>
          <input id={`${id}-date`} className="input" type="date" required min={clinicDateKey()} value={date}
            onChange={event => onChange({ scheduledDate: event.target.value, scheduledTime: '' })} />
        </div>
        <p className="text-sm text-slate-700 dark:text-slate-300">Select a provider and a posted in-person time. All times are Philippine time.</p>
      </div>
      {date && date >= clinicDateKey() && availability.isPending && <p role="status" className="text-sm">Checking provider availability…</p>}
      {availability.isError && <div role="alert" className="space-y-2 text-sm">
        <p>Could not load provider schedules.</p>
        <button type="button" className="btn-secondary" onClick={() => availability.refetch()}>Retry schedules</button>
      </div>}
      {availability.isSuccess && !hasSlots && <p role="status" className="text-sm">No providers have open appointments on this date. Choose a different date.</p>}
      {availability.isSuccess && providers.length > 0 && <div className="grid gap-3 sm:grid-cols-2">
        {providers.map(item => {
          const role = providerRoles[item.role] || 'Healthcare provider'
          const canSelect = item.slots.length > 0
          return (
            <label key={item.id} className={`flex min-w-0 items-start gap-3 rounded-xl border p-3 ${canSelect ? 'cursor-pointer' : ''} ${canSelect && providerId === item.id ? 'border-rose-600 bg-rose-50 dark:bg-rose-950/50' : 'border-slate-200 dark:border-slate-700'}`}>
              <input className="mt-2.5 shrink-0 accent-rose-700" type="radio" name={`${id}-provider`} value={item.id} required
                checked={canSelect && providerId === item.id} disabled={!canSelect}
                onChange={() => onChange({ assignedTo: item.id, scheduledTime: '' })} />
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200">
                <AppIcon name={item.role === 'midwife' ? 'prenatal' : item.role === 'nurse' ? 'postnatal' : 'health'} />
              </span>
              <span className="min-w-0 text-sm">
                <span className="block break-words font-semibold">{item.name}</span>
                <span className="block break-words">{role}{item.specialization ? ` · ${item.specialization}` : ''}</span>
                <span className="mt-1 block text-slate-700 dark:text-slate-300">{canSelect ? `${item.slots.length} available ${item.slots.length === 1 ? 'time' : 'times'}` : 'No open schedule'}</span>
              </span>
            </label>
          )
        })}
      </div>}
      {hasSlots && <div>
        <label htmlFor={`${id}-time`} className="label">Available time</label>
        <select id={`${id}-time`} className="input" required disabled={!provider?.slots.length}
          value={provider?.slots.some(slot => slot.time === time) ? time : ''}
          onChange={event => onChange({ scheduledTime: event.target.value })}>
          <option value="">{provider?.slots.length ? 'Choose an available time' : 'Select a provider first'}</option>
          {(provider?.slots || []).map(slot => <option key={slot.time} value={slot.time}>{slot.time} PHT</option>)}
        </select>
      </div>}
    </fieldset>
  )
}
