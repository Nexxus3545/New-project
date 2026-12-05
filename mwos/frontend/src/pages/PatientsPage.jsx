import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import api from '../utils/api'
import CoverCard from '../components/common/CoverCard'
import { WorkflowError } from '../components/common/WorkflowForm'
import { PatientSearchField, usePatientSearchTerm } from '../components/common/PatientSearchSelect'
import { clinicFacilities } from '../utils/clinicFacilities'
import PatientCareFields from '../components/patient/PatientCareFields'
import { hasMaternalCare, genderOptions } from '../utils/patientCare'
import { useAuthStore } from '../store/authStore'

const EMPTY_FORM = {
  firstName: '',
  middleName: '',
  lastName: '',
  suffix: '',
  dateOfBirth: '',
  gender: '',
  careType: 'general',
  civilStatus: '',
  religion: '',
  nationality: 'Filipino',
  occupation: '',
  placeOfBirth: '',
  phone: '',
  email: '',
  address: '',
  barangay: '',
  city: '',
  province: '',
  postalCode: '',
  birthingId: '',
  philhealthId: '',
  philhealthType: '',
  validIdType: '',
  validIdNumber: '',
  pregnancyBookletNumber: '',
  bloodType: '',
  biometricHeightCm: '',
  biometricWeightKg: '',
  allergies: '',
  existingConditions: '',
  currentMedications: '',
  emergencyContactName: '',
  emergencyContactPhone: '',
  emergencyContactRelation: '',
  credentialNotes: '',
  riskLevel: 'low',
}

const FORM_STEPS = [
  {
    label: 'Identity',
    title: 'Patient identity',
    description: 'Name, birth details, and personal profile.',
  },
  {
    label: 'Contact',
    title: 'Contact and address',
    description: 'Reachability, address, and emergency contact.',
  },
  {
    label: 'Records',
    title: 'Clinic records',
    description: 'Birthing ID, insurance, and supporting references.',
  },
  {
    label: 'Clinical',
    title: 'Clinical profile',
    description: 'Biometrics, risk level, allergies, and care notes.',
  },
]

export default function PatientsPage() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const role = useAuthStore((state) => state.user?.role)
  const canManagePatients = ['admin', 'doctor', 'midwife'].includes(role)
  const { state } = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const status = ['archived', 'inactive'].includes(searchParams.get('status')) ? 'archived' : 'active'
  const [search, setSearch] = useState(() => typeof state?.patientSearch === 'string' ? state.patientSearch.slice(0, 200) : '')
  const [showSuggestions, setShowSuggestions] = useState(false)
  const { term, waiting } = usePatientSearchTerm(search)
  const suggestionsOpen = showSuggestions && Boolean(search.trim())
  const [page, setPage] = useState(1)
  const [filters,setFilters]=useState({pregnancy:'',patient_type:'',sort:'registered',direction:'desc'})
  const [showForm, setShowForm] = useState(false)
  const [formStep, setFormStep] = useState(0)
  const [form, setForm] = useState(EMPTY_FORM)
  const [formError, setFormError] = useState('')
  const [archiveNotice, setArchiveNotice] = useState('')
  const [registeredPatient, setRegisteredPatient] = useState(null)
  const dialogRef = useRef(null)
  const formRef = useRef(null)
  const formBodyRef = useRef(null)

  useEffect(() => {
    if (!showForm) return
    const dialog = dialogRef.current
    dialog.showModal()
    return () => dialog.close()
  }, [showForm])

  useEffect(() => {
    formBodyRef.current?.scrollTo(0, 0)
  }, [formStep, formError])

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ['patients', status, term, page, filters],
    queryFn: ({ signal }) => api.get('/patients', {
      params: { search: term, limit: 50, page, status, ...filters },
      signal,
    }).then((r) => r.data),
    placeholderData: (previousData, previousQuery) =>
      previousQuery?.queryKey[1] === status && previousQuery?.queryKey[2] === term ? previousData : undefined,
  })

  useEffect(() => { setPage(1) }, [status])

  useEffect(() => {
    if (isFetching || !data?.pagination) return
    const lastPage = Math.max(1, data.pagination.pages)
    if (page > lastPage) setPage(lastPage)
  }, [data?.pagination, isFetching, page])

  const archiveMutation = useMutation({
    mutationFn: ({ id, archived }) => api.patch(`/patients/${id}/archive`, { archived }),
    onSuccess: async (_response, { id, archived }) => {
      setArchiveNotice(archived ? 'Patient moved to the archive. Their clinic history is available for future visits.' : 'Patient record restored. You can now register their next walk-in visit.')
      await Promise.all([
        ['patients'], ['patient', id], ['patient-summary', id], ['users-admin'], ['patient-flow'],
      ].map((queryKey) => qc.invalidateQueries({ queryKey })))
    },
  })

  const changeArchiveView = (nextStatus) => {
    const params = new URLSearchParams(searchParams)
    if (nextStatus === 'archived') params.set('status', 'archived')
    else params.delete('status')
    setPage(1)
    setSearchParams(params, { state })
  }

  const updateArchiveStatus = (patient) => {
    const archived = patient.is_active
    const name = `${patient.first_name} ${patient.last_name}`
    const prompt = archived
      ? `Archive the clinic record for ${name}? Their visit history and portal access will be kept.`
      : `Restore the clinic record for ${name} for their next visit?`
    if (!window.confirm(prompt)) return
    setArchiveNotice('')
    archiveMutation.mutate({ id: patient.id, archived })
  }

  const createMutation = useMutation({
    mutationFn: (body) => api.post('/patients', body),
    onSuccess: ({ data }) => {
      setRegisteredPatient(data.data)
      qc.invalidateQueries({ queryKey: ['patients'] })
      setShowForm(false)
      setForm(EMPTY_FORM)
      setFormStep(0)
      setFormError('')
    },
    onError: (err) => setFormError(err.response?.data?.message || 'Failed to register patient'),
  })

  const patients = data?.data || []
  const changeSearch = (next) => {
    setSearch(next)
    setPage(1)
  }
  const exportPage = () => {
    const cell = value => '"'+String(value??'').replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"';
    const rows=[['Patient ID','Full name','Age','Address','Patient type','Pregnancy status','Registered','Last visit','Status'],...patients.map(p=>[p.patient_code,p.first_name+' '+p.last_name,p.age,p.address,p.patient_type,p.pregnancy_status==='active'?'Pregnant':'No active pregnancy',p.created_at,p.last_visit,p.is_active?'Active':'Archived'])];
    const url=URL.createObjectURL(new Blob(['\uFEFF'+rows.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='MWOS-patients-page-'+page+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  const patientMetrics = useMemo(() => {
    const total = data?.pagination?.total
    const activePregnancies = patients.filter((patient) => patient.pregnancy_status === 'active').length
    const highRisk = patients.filter((patient) => patient.risk_level === 'high').length
    const reachable = patients.filter((patient) => patient.phone || patient.email).length

    return [
      { label: status === 'archived' ? 'Archived' : 'Active patients', value: total ?? '—', helper: search ? 'Patient profiles matching this search' : 'Patient profiles in this view' },
      { label: 'Active pregnancies', value: data ? activePregnancies : '—', helper: 'On this page · currently monitored' },
      { label: 'High risk', value: data ? highRisk : '—', helper: 'On this page · recorded high risk' },
      { label: 'Reachable', value: data ? reachable : '—', helper: 'On this page · phone or email on file' },
    ]
  }, [patients, data, search, status])

  const openForm = () => {
    setRegisteredPatient(null)
    setShowForm(true)
    setFormStep(0)
    setFormError('')
  }

  const closeForm = () => {
    setShowForm(false)
    setForm(EMPTY_FORM)
    setFormStep(0)
    setFormError('')
  }

  const handleChange = (e) => {
    setFormError('')
    setForm((current) => ({ ...current, [e.target.name]: e.target.value }))
  }

  const validateStep = (step) => {
    if (step === 0 && (!form.firstName.trim() || !form.lastName.trim() || !form.dateOfBirth)) {
      return 'First name, last name, and date of birth are required'
    }

    if (step === 1 && !form.phone.trim() && !form.email.trim()) {
      return 'Add at least one contact method so the clinic can reach the patient'
    }

    return ''
  }

  const goToStep = (target) => {
    if (createMutation.isPending) return
    if (target > formStep && !formRef.current.reportValidity()) return
    for (let step = 0; step < target; step++) {
      const message = validateStep(step)
      if (message) {
        setFormStep(step)
        setFormError(message)
        return
      }
    }
    setFormError('')
    if (target === FORM_STEPS.length) createMutation.mutate(form)
    else setFormStep(target)
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    goToStep(formStep + 1)
  }

  return (
    <div className="space-y-6"><Link className="btn-secondary" to="/patient-flow">Walk-in & patient progress</Link>
      <div className="grid gap-6 xl:grid-cols-[1.02fr_0.98fr]">
        <div className="rounded-[32px] border border-white/80 bg-gradient-to-br from-[#fff6fb] via-white to-[#f4efff] p-6 shadow-[0_24px_60px_rgba(214,92,138,0.10)] backdrop-blur dark:border-slate-800 dark:bg-slate-950/70">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
            <div className="max-w-3xl">
              <p className="text-xs font-semibold uppercase tracking-[0.28em] text-[#b44b79]/70 dark:text-[#e8b4d1]/80">Patient operations</p>
              <h1 className="mt-2 text-3xl font-semibold text-slate-900 dark:text-slate-50">Patients</h1>
              <p className="mt-2 text-sm leading-7 text-slate-500 dark:text-slate-400">
                Track registrations, review high-risk cases, and open the intake wizard for a cleaner clinic workflow.
              </p>
            </div>
            {canManagePatients && <button onClick={openForm} className="btn-primary self-start xl:self-auto">
              + Register Patient
            </button>}
          </div>

          <div className="mt-6 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {patientMetrics.map((metric) => (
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
          label="Reception & patient intake"
          title="A guided registration flow that feels clear and welcoming."
          description="Welcome patients at the clinic reception and keep registration details, emergency contacts, and medical history together."
          chips={['Identity', 'Emergency contact', 'Medical history']}
          tone="rose"
          className="h-full min-h-[22rem]"
        />
      </div>

      <div className="rounded-[28px] border border-white/80 bg-white/90 p-4 shadow-[0_24px_60px_rgba(15,118,110,0.08)] backdrop-blur dark:border-slate-800 dark:bg-slate-950/80">
        <div role="group" aria-label="Patient directory view" className="mb-4 flex flex-wrap gap-2">
          <button type="button" className={status === 'active' ? 'btn-primary' : 'btn-secondary'} aria-pressed={status === 'active'} onClick={() => changeArchiveView('active')}>Active patients</button>
          <button type="button" className={status === 'archived' ? 'btn-primary' : 'btn-secondary'} aria-pressed={status === 'archived'} onClick={() => changeArchiveView('archived')}>Archived patients</button>
        </div>
        {status === 'archived' && <p className="mb-3 text-sm text-slate-600 dark:text-slate-400">Search and view the original clinic record. Restore it before registering the patient’s next walk-in visit.</p>}
        <PatientSearchField
          id="patient-directory-search"
          search={search}
          onSearchChange={changeSearch}
          onClear={() => changeSearch('')}
          onSelect={(patient) => navigate(`/patients/${patient.id}`)}
          open={suggestionsOpen}
          onOpenChange={setShowSuggestions}
          results={patients.slice(0, 8)}
          loading={waiting || isLoading}
          error={error}
          onRetry={refetch}
          truncated={data?.pagination?.total > 8}
        />
      </div>

      <div className="flex flex-wrap items-end gap-3">
        {[
          ['pregnancy','Pregnancy',[['','All'],['active','Pregnant'],['none','No active pregnancy']]],
          ['patient_type','Patient type',[['','All'],['new','New'],['returning','Returning']]],
          ['sort','Sort by',[['registered','Registration'],['name','Name'],['age','Age'],['last_visit','Last visit']]],
          ['direction','Order',[['desc','Descending'],['asc','Ascending']]],
        ].map(([key,label,options])=><label key={key} className="text-sm">{label}<select aria-label={label} className="input" value={filters[key]} onChange={e=>{setFilters(f=>({...f,[key]:e.target.value}));setPage(1)}}>{options.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>)}
        <button className="btn-secondary" disabled={!patients.length || isFetching || waiting} onClick={exportPage}>Export this page</button>
        <p className="text-xs text-slate-500">Returning means a completed appointment or clinic visit is recorded.</p>
      </div>
      {error && !suggestionsOpen && (
        <div role="alert" className="alert-critical">
          <span>Failed to load patients</span>
          <button type="button" className="font-semibold underline" onClick={() => refetch()}>Try again</button>
        </div>
      )}
      {archiveNotice && <p role="status" className="alert-success">{archiveNotice}</p>}
      {registeredPatient && <p role="status" className="alert-success">Patient registered. <Link className="font-semibold underline" to={`/patients/${registeredPatient.id}`}>{registeredPatient.first_name} {registeredPatient.last_name} · {registeredPatient.patient_code}</Link></p>}
      <WorkflowError error={archiveMutation.error} />

      {!error && <div className="table-container">
        {isLoading || waiting ? (
          <div className="flex justify-center gap-3 py-12" role={suggestionsOpen ? undefined : 'status'}>
            <span className="loading-spinner h-6 w-6" aria-hidden="true" />
            {search ? 'Searching patient records…' : 'Loading patient records…'}
          </div>
        ) : patients.length === 0 ? (
          !suggestionsOpen && <div className="py-12 text-center text-slate-700 dark:text-slate-300">
            <p>{search ? 'No matching patient records.' : (status === 'archived' ? 'No archived patients.' : 'No active patients.')}</p>
          </div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Patient</th>
                <th>Age</th><th>Address</th><th>Patient type</th><th>Registered</th><th>Last visit</th><th>Status</th>
                <th>Risk</th>
                <th>Pregnancy</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {patients.map((patient) => (
                <tr key={patient.id}>
                  <td>
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-slate-50">{patient.first_name} {patient.last_name}</p>
                      <p className="text-sm text-slate-700 dark:text-slate-300">{new Date(patient.date_of_birth).toLocaleDateString('en-PH')}</p>
                      <p className="text-sm text-slate-700 dark:text-slate-300">{patient.patient_code || 'Patient code pending'} | {genderOptions.find((option) => option.value === patient.gender)?.label || 'Gender not provided'}</p>
                      <p className="text-sm text-slate-700 dark:text-slate-300">{hasMaternalCare(patient) ? 'Pregnancy / postnatal care' : 'General clinic care'}</p>
                    </div>
                  </td>
                  <td>{patient.age ?? '—'}</td>
                  <td className="max-w-xs whitespace-normal">{patient.address || 'Not recorded'}</td>
                  <td>{patient.patient_type}</td>
                  <td>{new Date(patient.created_at).toLocaleDateString('en-PH')}</td>
                  <td>{patient.last_visit ? new Date(patient.last_visit).toLocaleDateString('en-PH') : 'No completed visit'}</td>
                  <td><span className={`badge ${patient.is_active ? 'badge-success' : 'badge-gray'}`}>{patient.is_active ? 'Active' : 'Archived'}</span></td>
                  <td>
                    <span className={`badge ${
                      patient.risk_level === 'high' ? 'badge-danger'
                        : patient.risk_level === 'moderate' ? 'badge-warning'
                          : 'badge-success'
                    }`}
                    >
                      {patient.risk_level}
                    </span>
                  </td>
                  <td>
                    {patient.pregnancy_status === 'active' ? (
                      <span className="badge badge-info">Active</span>
                    ) : <span className="text-xs text-gray-400">-</span>}
                  </td>
                  <td>
                    <div className="flex flex-wrap gap-2">
                      <Link to={`/patients/${patient.id}`} className="btn-secondary btn-sm">View</Link>
                      {canManagePatients && typeof patient.is_active === 'boolean' && (
                        <button type="button" className="btn-secondary btn-sm" disabled={archiveMutation.isPending || isFetching} onClick={() => updateArchiveStatus(patient)}>
                          {patient.is_active ? 'Archive record' : 'Restore record'}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>}

      {data?.pagination && !error && !waiting && <nav aria-label="Patient list pages" className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500" role="status">{isFetching ? 'Updating patients…' : `${data.pagination.total} patient profiles · Page ${page} of ${Math.max(1, data.pagination.pages)}`}</p>
        <div className="flex gap-2">
          <button type="button" className="btn-secondary" disabled={page <= 1 || isFetching} onClick={() => setPage((current) => current - 1)}>Previous page</button>
          <button type="button" className="btn-secondary" disabled={page >= data.pagination.pages || isFetching} onClick={() => setPage((current) => current + 1)}>Next page</button>
        </div>
      </nav>}

      {showForm && (
        <dialog ref={dialogRef} aria-label="Patient registration" className="intake-dialog" onCancel={event => { event.preventDefault(); if (!createMutation.isPending) closeForm() }}>
          <div className="flex h-full flex-col lg:flex-row">
            <aside aria-label="Registration steps" className="intake-steps">
              <h2 className="mb-5 hidden text-2xl font-semibold lg:block">New patient intake</h2>
              <div className="grid grid-cols-4 gap-1 lg:grid-cols-1 lg:gap-2">
                {FORM_STEPS.map((item, index) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => goToStep(index)}
                    disabled={createMutation.isPending}
                    aria-current={formStep === index ? 'step' : undefined}
                    className="intake-step"
                  >
                    <span className="flex flex-col items-center gap-1 lg:flex-row lg:items-start lg:gap-3">
                      <span className="intake-step-number">{index + 1}</span>
                      <span>
                        <span className="block text-sm font-semibold">{item.label}</span>
                        <span className="mt-1 hidden text-sm leading-5 lg:block">{item.description}</span>
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </aside>

            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
              <div className="flex items-start justify-between border-b border-slate-200/80 px-5 py-5 dark:border-slate-800">
                <div>
                  <p className="text-sm font-semibold text-[var(--accent-text)]">Patient intake</p>
                  <h2 className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-50">{FORM_STEPS[formStep].title}</h2>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{FORM_STEPS[formStep].description}</p>
                </div>
                <button onClick={closeForm} disabled={createMutation.isPending} className="btn-ghost rounded-full px-3 py-2">
                  Close
                </button>
              </div>

              <form ref={formRef} onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
                <div ref={formBodyRef} className="flex-1 overflow-y-auto px-5 py-5">
                  {formError ? <div role="alert" className="alert-critical mb-5 text-sm">{formError}</div> : null}

                  <div className="mb-6">
                    <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-[0.24em] text-slate-400">
                      <span>
                        Step {formStep + 1} of {FORM_STEPS.length}
                      </span>
                      <span>{Math.round(((formStep + 1) / FORM_STEPS.length) * 100)}%</span>
                    </div>
                    <div className="mt-3 h-2 rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-2 rounded-full bg-[var(--accent)] transition-all"
                        style={{ width: `${((formStep + 1) / FORM_STEPS.length) * 100}%` }}
                      />
                    </div>
                  </div>

                  <div className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
                    <div className="space-y-5">
                      {formStep === 0 ? (
                        <div className="rounded-[28px] border border-slate-200 bg-slate-50 p-5 dark:border-slate-800 dark:bg-slate-900/70">
                          <div className="grid gap-4 md:grid-cols-2">
                            <div>
                              <label htmlFor="intake-firstName" className="label">First Name *</label>
                              <input id="intake-firstName" name="firstName" value={form.firstName} onChange={handleChange} className="input" required />
                            </div>
                            <div>
                              <label htmlFor="intake-middleName" className="label">Middle Name</label>
                              <input id="intake-middleName" name="middleName" value={form.middleName} onChange={handleChange} className="input" />
                            </div>
                            <div>
                              <label htmlFor="intake-lastName" className="label">Last Name *</label>
                              <input id="intake-lastName" name="lastName" value={form.lastName} onChange={handleChange} className="input" required />
                            </div>
                            <div>
                              <label htmlFor="intake-suffix" className="label">Suffix</label>
                              <input id="intake-suffix" name="suffix" value={form.suffix} onChange={handleChange} className="input" />
                            </div>
                            <div>
                              <label htmlFor="intake-dateOfBirth" className="label">Date of Birth *</label>
                              <input id="intake-dateOfBirth" name="dateOfBirth" type="date" value={form.dateOfBirth} onChange={handleChange} className="input" required />
                            </div>
                            <PatientCareFields value={form} onChange={(key, value) => setForm((current) => ({ ...current, [key]: value }))} />
                            <div>
                              <label htmlFor="intake-civilStatus" className="label">Civil Status</label>
                              <input id="intake-civilStatus" name="civilStatus" value={form.civilStatus} onChange={handleChange} className="input" />
                            </div>
                            <div>
                              <label htmlFor="intake-religion" className="label">Religion</label>
                              <input id="intake-religion" name="religion" value={form.religion} onChange={handleChange} className="input" />
                            </div>
                            <div>
                              <label htmlFor="intake-nationality" className="label">Nationality</label>
                              <input id="intake-nationality" name="nationality" value={form.nationality} onChange={handleChange} className="input" />
                            </div>
                            <div>
                              <label htmlFor="intake-occupation" className="label">Occupation</label>
                              <input id="intake-occupation" name="occupation" value={form.occupation} onChange={handleChange} className="input" />
                            </div>
                            <div>
                              <label htmlFor="intake-placeOfBirth" className="label">Place of Birth</label>
                              <input id="intake-placeOfBirth" name="placeOfBirth" value={form.placeOfBirth} onChange={handleChange} className="input" />
                            </div>
                          </div>
                        </div>
                      ) : null}

                      {formStep === 1 ? (
                        <div className="rounded-[28px] border border-slate-200 bg-slate-50 p-5 dark:border-slate-800 dark:bg-slate-900/70">
                          <div className="grid gap-4 md:grid-cols-2">
                            <div>
                              <label htmlFor="intake-phone" className="label">Phone</label>
                              <input id="intake-phone" name="phone" value={form.phone} onChange={handleChange} className="input" />
                            </div>
                            <div>
                              <label htmlFor="intake-email" className="label">Email</label>
                              <input id="intake-email" name="email" type="email" value={form.email} onChange={handleChange} className="input" />
                            </div>
                            <div className="md:col-span-2">
                              <label htmlFor="intake-address" className="label">Address</label>
                              <input id="intake-address" name="address" value={form.address} onChange={handleChange} className="input" />
                            </div>
                            <div>
                              <label htmlFor="intake-barangay" className="label">Barangay</label>
                              <input id="intake-barangay" name="barangay" value={form.barangay} onChange={handleChange} className="input" />
                            </div>
                            <div>
                              <label htmlFor="intake-city" className="label">City / Municipality</label>
                              <input id="intake-city" name="city" value={form.city} onChange={handleChange} className="input" />
                            </div>
                            <div>
                              <label htmlFor="intake-province" className="label">Province</label>
                              <input id="intake-province" name="province" value={form.province} onChange={handleChange} className="input" />
                            </div>
                            <div>
                              <label htmlFor="intake-postalCode" className="label">Postal Code</label>
                              <input id="intake-postalCode" name="postalCode" value={form.postalCode} onChange={handleChange} className="input" />
                            </div>
                            <div>
                              <label htmlFor="intake-emergencyContactName" className="label">Emergency Contact Name</label>
                              <input id="intake-emergencyContactName" name="emergencyContactName" value={form.emergencyContactName} onChange={handleChange} className="input" />
                            </div>
                            <div>
                              <label htmlFor="intake-emergencyContactPhone" className="label">Emergency Contact Phone</label>
                              <input id="intake-emergencyContactPhone" name="emergencyContactPhone" value={form.emergencyContactPhone} onChange={handleChange} className="input" />
                            </div>
                            <div className="md:col-span-2">
                              <label htmlFor="intake-emergencyContactRelation" className="label">Emergency Contact Relationship</label>
                              <input id="intake-emergencyContactRelation" name="emergencyContactRelation" value={form.emergencyContactRelation} onChange={handleChange} className="input" />
                            </div>
                          </div>
                        </div>
                      ) : null}

                      {formStep === 2 ? (
                        <div className="rounded-[28px] border border-slate-200 bg-slate-50 p-5 dark:border-slate-800 dark:bg-slate-900/70">
                          <div className="grid gap-4 md:grid-cols-2">
                            <div>
                              <label htmlFor="intake-birthingId" className="label">Birthing ID</label>
                              <input id="intake-birthingId" name="birthingId" value={form.birthingId} onChange={handleChange} className="input" placeholder="Leave blank to auto-generate" />
                            </div>
                            <div>
                              <label htmlFor="intake-philhealthId" className="label">PhilHealth ID</label>
                              <input id="intake-philhealthId" name="philhealthId" value={form.philhealthId} onChange={handleChange} className="input" />
                            </div>
                            <div>
                              <label htmlFor="intake-philhealthType" className="label">PhilHealth Type</label>
                              <input id="intake-philhealthType" name="philhealthType" value={form.philhealthType} onChange={handleChange} className="input" />
                            </div>
                            <div>
                              <label htmlFor="intake-validIdType" className="label">Valid ID Type</label>
                              <input id="intake-validIdType" name="validIdType" value={form.validIdType} onChange={handleChange} className="input" />
                            </div>
                            <div>
                              <label htmlFor="intake-validIdNumber" className="label">Valid ID Number</label>
                              <input id="intake-validIdNumber" name="validIdNumber" value={form.validIdNumber} onChange={handleChange} className="input" />
                            </div>
                            <div>
                              <label htmlFor="intake-pregnancyBookletNumber" className="label">Pregnancy Booklet Number</label>
                              <input id="intake-pregnancyBookletNumber" name="pregnancyBookletNumber" value={form.pregnancyBookletNumber} onChange={handleChange} className="input" />
                            </div>
                            <div className="md:col-span-2">
                              <label htmlFor="intake-credentialNotes" className="label">Credential Notes</label>
                              <textarea id="intake-credentialNotes" name="credentialNotes" value={form.credentialNotes} onChange={handleChange} className="input" rows={3} />
                            </div>
                          </div>
                        </div>
                      ) : null}

                      {formStep === 3 ? (
                        <div className="rounded-[28px] border border-slate-200 bg-slate-50 p-5 dark:border-slate-800 dark:bg-slate-900/70">
                          <div className="grid gap-4 md:grid-cols-2">
                            <div>
                              <label htmlFor="intake-bloodType" className="label">Blood Type</label>
                              <input id="intake-bloodType" name="bloodType" value={form.bloodType} onChange={handleChange} className="input" />
                            </div>
                            <div>
                              <label htmlFor="intake-riskLevel" className="label">Risk Level</label>
                              <select id="intake-riskLevel" name="riskLevel" value={form.riskLevel} onChange={handleChange} className="input">
                                <option value="low">Low</option>
                                <option value="moderate">Moderate</option>
                                <option value="high">High</option>
                              </select>
                            </div>
                            <div>
                              <label htmlFor="intake-biometricHeightCm" className="label">Height (cm)</label>
                              <input id="intake-biometricHeightCm" name="biometricHeightCm" type="number" step="0.01" value={form.biometricHeightCm} onChange={handleChange} className="input" />
                            </div>
                            <div>
                              <label htmlFor="intake-biometricWeightKg" className="label">Weight (kg)</label>
                              <input id="intake-biometricWeightKg" name="biometricWeightKg" type="number" step="0.01" value={form.biometricWeightKg} onChange={handleChange} className="input" />
                            </div>
                            <div className="md:col-span-2">
                              <label htmlFor="intake-allergies" className="label">Known Allergies</label>
                              <input id="intake-allergies" name="allergies" value={form.allergies} onChange={handleChange} className="input" placeholder="None known" />
                            </div>
                            <div className="md:col-span-2">
                              <label htmlFor="intake-existingConditions" className="label">Existing Conditions</label>
                              <textarea id="intake-existingConditions" name="existingConditions" value={form.existingConditions} onChange={handleChange} className="input" rows={2} />
                            </div>
                            <div className="md:col-span-2">
                              <label htmlFor="intake-currentMedications" className="label">Current Medications</label>
                              <textarea id="intake-currentMedications" name="currentMedications" value={form.currentMedications} onChange={handleChange} className="input" rows={2} />
                            </div>
                          </div>
                        </div>
                      ) : null}
                    </div>

                    <aside className="space-y-4">
                      <div className="rounded-[28px] border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-950/70">
                        <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-400">Current snapshot</p>
                        <div className="mt-4 space-y-3 text-sm text-slate-600 dark:text-slate-300">
                          <div className="rounded-2xl bg-slate-50 px-4 py-3 dark:bg-slate-900/80">
                            <p className="text-xs uppercase tracking-[0.22em] text-slate-400">Identity</p>
                            <p className="mt-1 font-semibold text-slate-900 dark:text-slate-50">
                              {form.firstName || 'First name'} {form.lastName || 'Last name'}
                            </p>
                            <p className="mt-1 text-xs text-slate-500">{form.dateOfBirth || 'Date of birth pending'}</p>
                          </div>
                          <div className="rounded-2xl bg-slate-50 px-4 py-3 dark:bg-slate-900/80">
                            <p className="text-xs uppercase tracking-[0.22em] text-slate-400">Contact</p>
                            <p className="mt-1 font-semibold text-slate-900 dark:text-slate-50">{form.phone || form.email || 'Contact not set'}</p>
                            <p className="mt-1 text-xs text-slate-500">{form.city || form.barangay || 'Address pending'}</p>
                          </div>
                          <div className="rounded-2xl bg-slate-50 px-4 py-3 dark:bg-slate-900/80">
                            <p className="text-xs uppercase tracking-[0.22em] text-slate-400">Records</p>
                            <p className="mt-1 font-semibold text-slate-900 dark:text-slate-50">{form.birthingId || 'Birthing ID pending'}</p>
                            <p className="mt-1 text-xs text-slate-500">{form.philhealthId || 'PhilHealth not set'}</p>
                          </div>
                          <div className="rounded-2xl bg-slate-50 px-4 py-3 dark:bg-slate-900/80">
                            <p className="text-xs uppercase tracking-[0.22em] text-slate-400">Clinical</p>
                            <p className="mt-1 font-semibold capitalize text-slate-900 dark:text-slate-50">{form.riskLevel} risk</p>
                            <p className="mt-1 text-xs text-slate-500">
                              {form.bloodType ? `Blood type ${form.bloodType}` : 'Blood type pending'}
                            </p>
                          </div>
                        </div>
                      </div>

                    </aside>
                  </div>
                </div>

                <div className="border-t border-slate-200/80 px-3 py-3 dark:border-slate-800 sm:px-5 sm:py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => goToStep(formStep - 1)}
                      disabled={formStep === 0 || createMutation.isPending}
                      className="btn-secondary disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Back
                    </button>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={closeForm} disabled={createMutation.isPending} className="btn-secondary">
                        Cancel
                      </button>
                      <button type="submit" disabled={createMutation.isPending} className="btn-primary">
                        {createMutation.isPending ? 'Saving...' : formStep === FORM_STEPS.length - 1 ? 'Register Patient' : 'Continue'}
                      </button>
                    </div>
                  </div>
                </div>
              </form>
            </div>
          </div>
        </dialog>
      )}
    </div>
  )
}
