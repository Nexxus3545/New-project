import React, { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import api from '../../utils/api'
import { useAuthStore } from '../../store/authStore'
import { WorkflowForm, QueryState, WorkflowError, required } from './WorkflowForm'
import PatientSearchSelect from './PatientSearchSelect'
import { downloadText } from '../../utils/exportRecords'

export function PickupRequests() {
  const role = useAuthStore(s => s.user?.role), qc = useQueryClient()
  const [selected, setSelected] = useState(null), [status, setStatus] = useState('')
  const list = useQuery({queryKey:['pharmacy-pickups'],queryFn:()=>api.get('/pharmacy/pickups').then(r=>r.data.data),refetchInterval:30000})
  const save = useMutation({mutationFn:f=>api.patch(`/pharmacy/pickups/${selected.id}`,{...f,status}),onSuccess:()=>{
    setSelected(null)
    qc.invalidateQueries({queryKey:['pharmacy-pickups']})
    qc.invalidateQueries({queryKey:['medicines']})
    qc.invalidateQueries({queryKey:['inventory-stock']})
    qc.invalidateQueries({queryKey:['stock-history']})
  }})
  const canReview = ['admin','doctor','nurse'].includes(role)
  return <section className="card space-y-4"><h2 className="section-title">Pharmacy pickup requests</h2><p className="text-sm text-slate-500">The clinic reviews each request and any required prescription. Stock is deducted only when medicines are handed over.</p>
    {selected && <WorkflowForm key={selected.id+status} title={`${status === 'ready'?'Review and prepare':status==='dispensed'?'Confirm medicines handed over':'Cancel request'} · ${selected.patient_name}`} fields={[required(['reviewNote','Clinic / cancellation note','textarea']),...(status==='ready'?[required(['reviewConfirmed','I reviewed the order, medicine suitability, and any required prescription','checkbox'])]:[])]} onSave={save.mutate} pending={save.isPending} error={save.error} onCancel={()=>setSelected(null)}/>}
    <QueryState query={list}>{!list.data?.length&&<p className="text-sm">No pickup requests yet.</p>}<div className="grid gap-3 md:grid-cols-2">{list.data?.map(r=><article className="rounded-xl border border-slate-200 p-4" key={r.id}><div className="flex flex-wrap justify-between gap-2"><h3 className="font-semibold">{r.patient_name}</h3><span className="badge badge-gray">{r.status}</span></div><p className="mt-1 text-xs text-slate-500">{new Date(r.created_at).toLocaleString()} · {r.id.slice(0,8)}</p><ul className="my-3 list-inside list-disc text-sm">{r.items.map(i=><li key={i.id}>{i.item_name} {i.dosage} · {i.quantity} {i.unit}</li>)}</ul>{r.notes&&<p className="text-sm">Request: {r.notes}</p>}{r.review_note&&<p className="mt-2 text-sm">Clinic note: {r.review_note}</p>}<div className="mt-3 flex flex-wrap gap-2">{(canReview?(r.status==='requested'?['ready','cancelled']:r.status==='ready'?['dispensed','cancelled']:[]):role==='patient'&&r.status==='requested'?['cancelled']:[]).map(s=><button key={s} className="btn-secondary" onClick={()=>{save.reset();setSelected(r);setStatus(s)}}>{s==='ready'?'Review request':s==='dispensed'?'Record handover':'Cancel request'}</button>)}</div></article>)}</div></QueryState>
  </section>
}

export function ReferralRecords() {
 const role=useAuthStore(s=>s.user?.role),staff=role!=='patient',qc=useQueryClient(),[mode,setMode]=useState(null),[selected,setSelected]=useState(null)
 const [patientId, setPatientId] = useState('')
 const list=useQuery({queryKey:['clinic-referrals'],queryFn:()=>api.get('/referrals').then(r=>r.data.data)})
 const save=useMutation({mutationFn:f=>mode==='new'?api.post('/referrals',f):api.patch(`/referrals/${selected.id}`,f),onSuccess:()=>{setMode(null);qc.invalidateQueries({queryKey:['clinic-referrals']})}})
 const transitions={requested:['accepted','cancelled'],accepted:['in_transit','cancelled'],in_transit:['handed_over','cancelled'],handed_over:['closed']}
 const exportReferral=r=>downloadText(`MWOS-referral-${r.id}.txt`,[`TMC Copino — Referral handover record`,`Reference: ${r.id}`,`Patient: ${r.patient_name}`,`Receiving facility: ${r.destination}`,`Contact: ${r.receiving_contact||'Not recorded'}`,`Status: ${r.status}`,`Reason: ${r.reason}`,`Handover summary: ${r.clinical_summary||'Not recorded'}`,'',...r.events.map(e=>`${new Date(e.created_at).toLocaleString()} | ${e.status} | ${e.note}`)].join('\n'),'text/plain;charset=utf-8')
 return <section className="card space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="section-title">Referral & handover records</h2>{staff&&<button className="btn-primary" onClick={()=>{setPatientId('');setMode('new');save.reset()}}>Record referral</button>}</div><p className="text-sm text-slate-500">Record the receiving facility, confirmed acceptance, transport, and handover. A saved referral does not dispatch an ambulance or contact a hospital automatically.</p>
 {mode && <WorkflowForm
  key={mode + (selected?.id || '')}
  title={mode === 'new' ? 'New referral' : 'Update handover status'}
  fields={mode === 'new' ? [
   required(['destination', 'Receiving facility']),
   required(['reason', 'Reason for referral', 'textarea']),
   ['clinicalSummary', 'Clinician-provided handover summary', 'textarea'],
   ['receivingContact', 'Receiving contact'],
  ] : [
   required(['status', 'Confirmed status', 'select', transitions[selected.status] || []]),
   required(['note', 'Confirmation / handover details', 'textarea']),
  ]}
  onSave={(form) => save.mutate(mode === 'new' ? { ...form, patientId } : form)}
  pending={save.isPending}
  error={save.error}
  onCancel={() => setMode(null)}
 >
  {mode === 'new' && <PatientSearchSelect label="Patient" value={patientId} onChange={(id) => setPatientId(id)} disabled={save.isPending} required />}
 </WorkflowForm>}
 <QueryState query={list}>{!list.data?.length&&<p>No referrals recorded.</p>}<div className="space-y-3">{list.data?.map(r=><article className="rounded-xl border border-slate-200 p-4" key={r.id}><h3 className="font-semibold">{r.patient_name} → {r.destination}</h3><p className="my-2 text-sm">{r.reason}</p><span className="badge badge-gray">{r.status}</span><details className="my-3"><summary className="cursor-pointer">View handover timeline</summary>{r.events.map(e=><p className="mt-2 text-sm" key={e.id}>{new Date(e.created_at).toLocaleString()} · {e.status}: {e.note}</p>)}</details><div className="flex gap-3">{staff&&transitions[r.status]?.length&&<button className="btn-secondary" onClick={()=>{setSelected(r);setMode('status');save.reset()}}>Update status</button>}<button className="btn-secondary" onClick={()=>exportReferral(r)}>Download handover</button></div></article>)}</div></QueryState></section>
}
