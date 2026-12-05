import React, { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import api from '../../utils/api'
import { WorkflowError } from '../common/WorkflowForm'

const key = ['appointment-estimates']
const currency = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' })

export function useVisitEstimates() {
  return useQuery({ queryKey: key, queryFn: () => api.get('/appointments/estimates').then(response => response.data.data) })
}

export function rateFor(rates, type) {
  return rates?.find(row => row.appointment_type === type)?.amount ?? null
}

export function EstimatedAmount({ amount }) {
  return amount == null ? 'Contact the clinic for a quote' : currency.format(Number(amount))
}

export function VisitEstimate({ query, type }) {
  return <div role="status" className="rounded-xl border border-slate-200 p-4 text-sm text-slate-800 dark:border-slate-700 dark:text-slate-100">
    {query.isPending ? 'Loading visit estimate…' : query.isError
      ? <>Unable to load visit prices. <button className="underline" type="button" onClick={() => query.refetch()}>Retry</button></>
      : <><strong>Estimated patient fee · <EstimatedAmount amount={rateFor(query.data, type)} /></strong>
        <p className="mt-1">{type === 'delivery' ? 'The clinic handles PhilHealth reimbursement for delivery.' : 'Your final charge for services provided will appear in Billing.'}</p></>}
  </div>
}

export function EditVisitEstimates({ labels, query }) {
  const client = useQueryClient()
  const [editing, setEditing] = useState(null)
  const [amount, setAmount] = useState('')
  const save = useMutation({
    mutationFn: () => api.put('/appointments/estimates/' + editing, { amount }),
    onSuccess: ({ data }) => {
      client.setQueryData(key, rows => [...(rows || []).filter(row => row.appointment_type !== editing), data.data])
      setEditing(null)
    },
  })
  return <details className="card"><summary className="cursor-pointer font-semibold">Manage visit estimates</summary>
    <p className="my-3 text-sm">Updated prices apply to new bookings.</p>
    {query.isPending ? <p>Loading prices…</p> : query.isError ? <button className="btn-secondary" onClick={() => query.refetch()}>Reload prices</button> :
    <ul className="divide-y">{Object.entries(labels).filter(([type]) => type !== 'delivery').map(([type, label]) => <li key={type} className="flex flex-wrap items-center justify-between gap-3 py-2">
      <span>{label} · <EstimatedAmount amount={rateFor(query.data, type)} /></span>
      {editing === type ? <form className="flex flex-wrap items-end gap-2" onSubmit={event => { event.preventDefault(); save.mutate() }}>
        <label className="label">Estimated fee (PHP)<input required className="input" type="number" min="0" max="99999999" step="0.01" value={amount} onChange={event => setAmount(event.target.value)} /></label>
        <button disabled={save.isPending} className="btn-primary">Save estimate</button>
        <button disabled={save.isPending} type="button" className="btn-secondary" onClick={() => setEditing(null)}>Cancel</button>
        <WorkflowError error={save.error}/>
      </form> : <button className="btn-secondary" disabled={save.isPending} onClick={() => { save.reset(); setEditing(type); setAmount(rateFor(query.data,type) ?? '') }}>Edit {label.toLowerCase()} fee</button>}
    </li>)}</ul>}
  </details>
}
