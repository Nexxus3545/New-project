import React, { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts'
import { useAuthStore } from '../../store/authStore'
import api from '../../utils/api'
import { QueryState, WorkflowError } from './WorkflowForm'
import PatientSearchSelect from './PatientSearchSelect'
import { csvText, downloadText } from '../../utils/exportRecords'

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
const labels = { patients: 'Registered patients · all time', pregnant: 'Active pregnancy profiles · current', prenatal_visits: 'Completed prenatal visits', completed_visits: 'Completed appointments', deliveries: 'Recorded deliveries', maternal_deaths: 'Documented maternal deaths', neonatal_deaths: 'Documented neonatal deaths', referrals: 'Recorded referrals' }
const emptyOutcome = () => ({ patientId: '', newbornId: '', type: 'maternal_death', date: today(), evidenceNote: '', confirmed: false })

export default function ClinicAnalytics() {
  const user = useAuthStore(state => state.user)
  const canReadOutcomes = ['admin', 'doctor'].includes(user?.role)
  const canRecord = user?.role === 'doctor'
  const qc = useQueryClient()
  const [range, setRange] = useState({ from: today().slice(0, 4) + '-01-01', to: today() })
  const [filters, setFilters] = useState(range)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState(emptyOutcome)
  const [notice, setNotice] = useState('')
  const report = useQuery({ queryKey: ['clinic-analytics', filters], queryFn: () => api.get('/reports/clinic-analytics', { params: filters }).then(response => response.data.data) })
  const outcomes = useQuery({ queryKey: ['clinical-outcomes'], queryFn: () => api.get('/clinical-outcomes').then(response => response.data.data), enabled: canReadOutcomes })
  const newborns = useQuery({ queryKey: ['outcome-newborns', form.patientId], queryFn: () => api.get(`/newborns/${form.patientId}`).then(response => response.data.data), enabled: showForm && form.type === 'neonatal_death' && Boolean(form.patientId) })
  const save = useMutation({ mutationFn: body => api.post('/clinical-outcomes', body), onSuccess: () => { qc.invalidateQueries({ queryKey: ['clinical-outcomes'] }); qc.invalidateQueries({ queryKey: ['clinic-analytics'] }); setShowForm(false); setForm(emptyOutcome()); setNotice('Reviewed outcome saved to the clinical record. Counts have been refreshed.') } })
  const exportCounts = () => downloadText('MWOS-clinic-analytics.csv', csvText(['Metric', 'Value', 'Date range'], Object.entries(report.data?.counts || {}).map(([key, value]) => [labels[key] || key, value, ['patients', 'pregnant'].includes(key) ? 'Current / all-time profile count' : `${filters.from} to ${filters.to}`])))
  const update = event => setForm(current => ({ ...current, [event.target.name]: event.target.type === 'checkbox' ? event.target.checked : event.target.value }))
  return <section className="space-y-4" aria-labelledby="clinic-analytics-title">
    <div className="card space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 id="clinic-analytics-title" className="section-title">Clinic activity & documented outcomes</h2><p className="text-sm text-slate-500">Counts come from saved clinic records. Patient totals are current; visits, deliveries, outcomes, and referrals use the selected period.</p></div><button className="btn-secondary" disabled={!report.data || report.isError} onClick={exportCounts}>Export counts</button></div>
      <form className="flex flex-wrap items-end gap-3" onSubmit={event => { event.preventDefault(); setFilters(range) }}><label className="text-sm">From<input className="input mt-1" required type="date" value={range.from} max={range.to} onChange={event => setRange({ ...range, from: event.target.value })} /></label><label className="text-sm">To<input className="input mt-1" required type="date" value={range.to} min={range.from} onChange={event => setRange({ ...range, to: event.target.value })} /></label><button className="btn-primary">Apply period</button></form>
      <QueryState query={report}><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{Object.entries(report.data?.counts || {}).map(([key, value]) => <div className="rounded-xl border p-4" key={key}><p className="text-sm text-slate-500">{labels[key] || key}</p><p className="mt-2 text-2xl font-semibold">{Number(value).toLocaleString()}</p></div>)}</div><p className="mt-4 text-sm text-slate-600">{report.data?.definition}</p>{report.data?.monthlyDeliveries?.length ? <div className="mt-4 h-64"><ResponsiveContainer width="100%" height="100%"><BarChart data={report.data.monthlyDeliveries}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="month" /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="count" name="Recorded deliveries" fill="#9d4164" /></BarChart></ResponsiveContainer></div> : <p className="mt-3 text-sm">No completed deliveries in this period.</p>}</QueryState>
    </div>
    {canReadOutcomes && <div className="card space-y-4"><div className="flex flex-wrap justify-between gap-3"><div><h3 className="section-title">Reviewed mortality records</h3><p className="text-sm text-slate-500">Only a doctor may record an outcome after reviewing the source clinical evidence. Counts are not mortality rates.</p></div>{canRecord && <button className="btn-secondary" onClick={() => { save.reset(); setShowForm(true); setNotice('') }}>Record reviewed outcome</button>}</div>
      {notice && <p role="status" className="text-sm text-emerald-700">{notice}</p>}
      {showForm && <form className="space-y-4 rounded-2xl border p-4" onSubmit={event => { event.preventDefault(); save.mutate({ ...form, newbornId: form.type === 'neonatal_death' ? form.newbornId : undefined }) }}>
        <WorkflowError error={save.error} />
        <PatientSearchSelect label="Patient" value={form.patientId} onChange={(patientId) => setForm(current => ({ ...current, patientId, newbornId: '' }))} disabled={save.isPending} required />
        <div className="grid gap-4 sm:grid-cols-2"><label className="text-sm">Documented outcome<select className="input mt-1" required name="type" value={form.type} onChange={event => setForm({ ...form, type: event.target.value, newbornId: '' })}><option value="maternal_death">Maternal death</option><option value="neonatal_death">Neonatal death</option></select></label><label className="text-sm">Date of occurrence<input className="input mt-1" required type="date" max={today()} name="date" value={form.date} onChange={update} /></label></div>
        {form.type === 'neonatal_death' && form.patientId && <QueryState query={newborns}><label className="block text-sm">Newborn<select className="input mt-1" name="newbornId" required value={form.newbornId} onChange={update}><option value="">Choose a linked newborn</option>{(newborns.data || []).map(newborn => <option key={newborn.id} value={newborn.id}>{newborn.baby_name} · {String(newborn.date_of_birth).slice(0, 10)}</option>)}</select></label>{!newborns.data?.length && <p className="text-sm text-amber-800">No newborn record is linked to this patient. Complete the birth record before recording a neonatal outcome.</p>}</QueryState>}
        <label className="block text-sm">Reviewed source evidence / case definition<textarea className="input mt-1" name="evidenceNote" required maxLength={3000} rows={3} value={form.evidenceNote} onChange={update} /></label><label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" name="confirmed" required checked={form.confirmed} onChange={update} />I reviewed the source clinical record and confirmed the outcome classification.</label><div className="flex gap-3"><button className="btn-primary" disabled={save.isPending || (form.type === 'neonatal_death' && !form.newbornId)}>{save.isPending ? 'Saving…' : 'Save reviewed outcome'}</button><button type="button" className="btn-secondary" disabled={save.isPending} onClick={() => setShowForm(false)}>Cancel</button></div>
      </form>}
      <QueryState query={outcomes}><div className="table-container"><table className="table"><thead><tr>{['Date', 'Patient', 'Outcome', 'Source evidence'].map(label => <th key={label}>{label}</th>)}</tr></thead><tbody>{(outcomes.data || []).map(row => <tr key={row.id}><td>{String(row.occurred_on).slice(0, 10)}</td><td>{row.patient_name}</td><td>{row.outcome_type === 'maternal_death' ? 'Maternal death' : 'Neonatal death'}</td><td className="whitespace-pre-wrap">{row.evidence_note}</td></tr>)}</tbody></table>{!outcomes.data?.length && <p className="p-4 text-sm">No reviewed mortality records have been entered.</p>}</div></QueryState>
    </div>}
  </section>
}
