import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import ClinicRouteMap from '../components/common/ClinicRouteMap'
import { QueryState, WorkflowError } from '../components/common/WorkflowForm'
import EmergencyHotlines from '../components/common/EmergencyHotlines'
import { useAuthStore } from '../store/authStore'
import api from '../utils/api'

const clinicTime = new Intl.DateTimeFormat('en-PH', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' })
const labels = { arrived: 'The clinic marked you as arrived.', cancelled: 'Your travel notice was cancelled.', expired: 'Your previous arrival estimate has expired.' }

export default function PatientRoutingPage() {
  const { id, role } = useAuthStore(state => state.user)
  const patient = role === 'patient'
  const basePath = patient ? '/patient-routing/mine' : '/patient-routing'
  const queryKey = ['patient-routing', id]
  const client = useQueryClient()
  const [eta, setEta] = useState('30')
  const status = useQuery({
    queryKey,
    queryFn: ({ signal }) => api.get(basePath, { signal }).then(response => response.data.data),
    refetchInterval: 15000,
  })
  const route = status.data
  const update = useMutation({
    mutationFn: async (trip) => trip
      ? api.patch(`${basePath}/${trip}/${patient ? 'cancel' : 'arrive'}`)
      : api.post(basePath, { etaMinutes: Number(eta) }),
    onSuccess: () => client.invalidateQueries({ queryKey }),
  })

  return <div className="space-y-5">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="page-title">Patient Routing</h1>
        <p className="page-sub">{patient ? 'Let the clinic know when you expect to arrive.' : 'See who is on the way, sorted by estimated arrival.'}</p>
      </div>
      <Link className="btn-secondary min-h-11" to={patient ? '/my/emergency' : '/emergency-map'}>
        {patient ? 'Emergency transport and location sharing' : 'Emergency live map'}
      </Link>
    </header>
    <div className="grid items-start gap-5 xl:grid-cols-[1fr_1.2fr]">
      <div className="min-w-0 space-y-3">
        <WorkflowError error={update.error} />
        <QueryState query={status}>
          {patient ? <section className="card space-y-3">
            {route?.status === 'en_route' ? <>
              <h2 className="section-title">Clinic notified</h2>
              <p>Estimated arrival {clinicTime.format(new Date(route.eta_at))} PHT.</p>
              <button type="button" className="btn-secondary" disabled={update.isPending} onClick={() => update.mutate(route.id)}>Cancel trip</button>
            </> : <>
              {labels[route?.status] && <p role="status">{labels[route.status]}</p>}
              <form className="space-y-3" onSubmit={event => { event.preventDefault(); update.mutate(null) }}>
                <label className="block text-sm font-medium">Estimated travel time in minutes
                  <input className="input mt-2 max-w-xs" type="number" min="5" max="180" required value={eta} onChange={event => setEta(event.target.value)} />
                </label>
                <button className="btn-primary" disabled={update.isPending} type="submit">I’m on my way</button>
              </form>
            </>}
          </section> : <section className="card space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="section-title">Patients on the way</h2>
              <span className="badge badge-gray">{route?.length || 0}</span>
            </div>
            {!route?.length && <p className="text-sm">No active arrival notices.</p>}
            {route?.map(trip => <article className="flex flex-wrap items-center justify-between gap-3 border-t py-3" key={trip.id}>
              <div>
                <h3 className="font-semibold">{trip.patient_name}</h3>
                <p className="text-sm">{trip.patient_code} · ETA {clinicTime.format(new Date(trip.eta_at))} PHT</p>
              </div>
              <button type="button" className="btn-secondary" disabled={update.isPending} onClick={() => update.mutate(trip.id)}>Mark arrived</button>
            </article>)}
          </section>}
        </QueryState>
      </div>
      <ClinicRouteMap />
    </div>
    <EmergencyHotlines id="emergency-hotlines" />
  </div>
}
