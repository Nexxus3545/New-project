import React, { useEffect, useId, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import api from '../../utils/api'

const patientName = (patient) =>
  [patient.first_name, patient.middle_name, patient.last_name, patient.suffix].filter(Boolean).join(' ') || 'Patient record'

const patientIdentifiers = (patient) => [
  patient.patient_code,
  patient.birthing_id,
  patient.is_active === false ? 'Archived' : null,
].filter(Boolean).join(' · ')

export function usePatientSearchTerm(search) {
  const normalized = search.trim().replace(/\s+/g, ' ')
  const [term, setTerm] = useState(normalized)

  useEffect(() => {
    const timer = setTimeout(() => setTerm(normalized), 200)
    return () => clearTimeout(timer)
  }, [normalized])

  return { term, waiting: term !== normalized }
}

export function PatientSearchField({
  id, label = 'Search patients', search, onSearchChange, onSelect, onClear,
  open, onOpenChange, results, loading, error, onRetry, truncated = false,
  selectedId, selectedLabel, disabled, required,
}) {
  const autoId = useId()
  const fieldId = id || 'patient-search-' + autoId
  const listId = fieldId + '-results'
  const statusId = fieldId + '-status'
  const input = useRef(null)
  const [activeIndex, setActiveIndex] = useState(-1)
  const showing = open && !disabled
  const available = !loading && !error ? results : []
  const active = showing ? available[activeIndex] : undefined

  useEffect(() => {
    input.current?.setCustomValidity(required && (!selectedId || search !== null)
      ? 'Select a patient from the search results.'
      : '')
  }, [required, search, selectedId])

  useEffect(() => {
    if (active) document.getElementById(listId + '-' + activeIndex)?.scrollIntoView({ block: 'nearest' })
  }, [active, activeIndex, listId])

  const close = () => {
    setActiveIndex(-1)
    onOpenChange(false)
  }

  const select = (patient) => {
    close()
    onSelect(patient)
  }

  const handleKeyDown = (event) => {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      onOpenChange(true)
      const last = available.length - 1
      setActiveIndex((index) => event.key === 'ArrowDown'
        ? Math.min(index + 1, last)
        : (index <= 0 ? last : index - 1))
    } else if (event.key === 'Escape' && showing) {
      event.preventDefault()
      event.stopPropagation()
      close()
    } else if (event.key === 'Enter' && showing) {
      event.preventDefault()
      if (active) select(active)
    }
  }

  return (
    <div onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) close() }} className="min-w-0">
      <label className="label" htmlFor={fieldId}>{label}{required ? ' *' : ''}</label>
      <div className="relative">
        <input
          ref={input}
          id={fieldId}
          className={'input min-h-11' + (onClear && (search || selectedId) ? ' pr-24' : '')}
          type="text"
          role="combobox"
          value={search ?? selectedLabel ?? ''}
          disabled={disabled}
          required={required}
          maxLength={200}
          placeholder="Patient ID, Birthing ID, or name"
          autoComplete="off"
          aria-autocomplete="list"
          aria-expanded={showing}
          aria-controls={showing ? listId : undefined}
          aria-describedby={showing ? statusId : undefined}
          aria-activedescendant={active ? listId + '-' + activeIndex : undefined}
          onFocus={(event) => {
            onOpenChange(true)
            if (!search && selectedLabel) event.target.select()
          }}
          onClick={() => onOpenChange(true)}
          onChange={(event) => {
            setActiveIndex(-1)
            onSearchChange(event.target.value)
            onOpenChange(true)
          }}
          onKeyDown={handleKeyDown}
        />
        {!disabled && onClear && (search || selectedId) ? (
          <button
            type="button"
            className="absolute inset-y-0 right-1 px-3 text-sm font-semibold text-[var(--accent)] focus-visible:rounded-md"
            aria-label="Clear patient search"
            onClick={() => { setActiveIndex(-1); onClear(); input.current?.focus() }}
          >
            Clear
          </button>
        ) : null}
        {showing && (
          <div className="mt-1 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
            <ul id={listId} role="listbox" aria-label="Patient search results" aria-busy={loading} className="max-h-64 overflow-y-auto">
              {available.map((patient, index) => (
                <li
                  key={patient.id}
                  id={listId + '-' + index}
                  role="option"
                  aria-selected={index === activeIndex || (activeIndex === -1 && selectedId === patient.id)}
                  className={'cursor-pointer break-words border-b border-slate-100 px-3 py-2 last:border-b-0 hover:bg-slate-100 dark:border-slate-800 dark:hover:bg-slate-800' + (index === activeIndex ? ' bg-slate-100 dark:bg-slate-800' : '')}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => select(patient)}
                >
                  <span className="block text-sm font-semibold text-slate-900 dark:text-slate-50">{patientName(patient)}</span>
                  {patientIdentifiers(patient) && <span className="block text-sm text-slate-700 dark:text-slate-300">{patientIdentifiers(patient)}</span>}
                </li>
              ))}
            </ul>
            <p id={statusId} role="status" className={loading || error || !available.length || truncated ? 'px-3 py-2 text-sm text-slate-700 dark:text-slate-300' : 'sr-only'}>
              {loading ? 'Searching patient records…' : error ? (
                <>Patient search is unavailable. <button type="button" className="font-semibold underline" onClick={onRetry}>Try again</button></>
              ) : !available.length ? 'No matching patient records.' :
                truncated ? 'More patients match. Refine your search to narrow the list.' :
                  `${available.length} patient ${available.length === 1 ? 'result' : 'results'}.`}
            </p>
          </div>
        )}
      </div>
      {selectedId && search !== null && <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">Selected patient: {selectedLabel}</p>}
    </div>
  )
}

export default function PatientSearchSelect({
  id, value = '', onChange, selectedPatient, label = 'Search patients',
  disabled = false, required = false, status,
}) {
  const [search, setSearch] = useState(null)
  const [open, setOpen] = useState(false)
  const [chosen, setChosen] = useState(null)
  const { term, waiting } = usePatientSearchTerm(search ?? '')
  const query = useQuery({
    queryKey: ['patients', 'selection', status ?? 'all', term],
    queryFn: ({ signal }) => api.get('/patients', {
      params: { search: term || undefined, limit: 12, sort: 'name', direction: 'asc', status },
      signal,
    }).then((response) => response.data),
    enabled: open && !disabled,
    retry: false,
  })

  const results = query.data?.data ?? []
  const selected = [selectedPatient, chosen, ...results].find((patient) => patient?.id === value)
  const selectPatient = (patient) => {
    setSearch(null)
    setChosen(patient)
    onChange(patient?.id ?? '', patient ?? undefined)
  }

  return (
    <PatientSearchField
      id={id}
      label={label}
      search={search}
      onSearchChange={setSearch}
      onSelect={selectPatient}
      onClear={() => {
        selectPatient(null)
      }}
      open={open}
      onOpenChange={setOpen}
      results={results}
      loading={waiting || query.isPending}
      error={query.isError}
      onRetry={query.refetch}
      truncated={Number(query.data?.pagination?.total) > results.length}
      selectedId={value}
      selectedLabel={value ? (selected ? patientName(selected) : 'Selected patient') : ''}
      disabled={disabled}
      required={required}
    />
  )
}
