import React, { useId } from 'react'
import AppIcon from './AppIcon'

const services = [
  { name: 'MDRRMO Tiwi', category: 'Disaster response', icon: 'disasterResponse', numbers: ['0917-861-3176'], description: 'Contact the Municipal Disaster Risk Reduction and Management Office for local disaster and rescue coordination.' },
  { name: 'Tiwi Police Station', category: 'Police assistance', icon: 'police', numbers: ['0998-598-5932', '911'], description: 'Contact the police station for local police assistance or call the national emergency hotline.' },
  { name: 'Tiwi Fire Station', category: 'Fire and rescue', icon: 'fireService', numbers: ['0920-984-3746', '0961-811-5455'], description: 'Contact the fire station to report a fire or request fire and rescue assistance.' },
  { name: 'Ambulance (Centro)', category: 'Medical transport', icon: 'ambulance', numbers: ['0917-850-3407'], description: 'Call the Centro ambulance contact for transport assistance. Give your pickup address and a nearby landmark.', transport: true },
  { name: 'Ambulance (Upland)', category: 'Medical transport', icon: 'uplandAmbulance', numbers: ['0917-849-2508'], description: 'Call the Upland ambulance contact for transport assistance. Give your pickup address and a nearby landmark.', transport: true },
  { name: 'Coast Guard', category: 'Maritime assistance', icon: 'coastGuard', numbers: ['0927-553-5024'], description: 'Contact the Coast Guard for maritime or coastal emergencies. Give the last known location when calling.' },
  { name: 'Rural Health Unit', category: 'Community healthcare', icon: 'healthUnit', numbers: ['0962-780-1187'], description: 'Call the Rural Health Unit to ask about local health services, clinic hours, or where to seek care.' },
]

const toPhoneLink = (number) => number === '911' ? 'tel:911' : `tel:+63${number.replaceAll('-', '').slice(1)}`

export default function EmergencyHotlines({ id, heading: Heading = 'h2', transportFormId }) {
  const titleId = useId()

  return (
    <section id={id} aria-labelledby={titleId} className="card scroll-mt-24 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Heading id={titleId} className="section-title">Tiwi emergency and health services</Heading>
          <p className="mt-2 text-sm text-slate-700 dark:text-slate-200">Municipality of Tiwi, Albay. Select a service for details and call options.</p>
        </div>
        <a href="tel:911" className="btn-danger min-h-11 gap-2">
          <AppIcon name="phone" className="h-4 w-4" /> Call 911
        </a>
      </div>
      <ul className="m-0 grid list-none items-start gap-3 p-0 sm:grid-cols-2 xl:grid-cols-3">
        {services.map(({ name, category, icon, numbers, description, transport }) => (
          <li key={name} className="min-w-0">
            <details className="group rounded-2xl border border-slate-200 open:border-[var(--accent)] dark:border-slate-700">
              <summary className="flex min-h-24 cursor-pointer list-none items-start gap-3 rounded-2xl px-3 py-4 transition-colors hover:bg-[var(--accent-ghost)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)] [&::-webkit-details-marker]:hidden">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
                  <AppIcon name={icon} className="h-6 w-6" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold leading-snug text-slate-900 dark:text-slate-50">{name}</span>
                  <span className="mt-1 block text-sm text-slate-700 dark:text-slate-200">{category}</span>
                  <span className="mt-1 flex flex-wrap gap-x-2 text-sm font-medium tabular-nums text-[var(--accent-text)]">
                    {numbers.map((number) => <span key={number}>{number}</span>)}
                  </span>
                </span>
                <AppIcon name="chevronDown" className="mt-1 h-5 w-5 text-[var(--accent-text)] transition-transform group-open:rotate-180 motion-reduce:transition-none" />
              </summary>
              <div className="space-y-3 border-t border-slate-200 px-4 py-3 dark:border-slate-700">
                <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">{description}</p>
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  {numbers.map((number) => (
                    <a key={number} href={toPhoneLink(number)} aria-label={`Call ${name} at ${number}`}
                      className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--accent-link)] underline underline-offset-4">
                      <AppIcon name="phone" className="h-4 w-4" /> Call {number}
                    </a>
                  ))}
                </div>
                {transport && transportFormId && <a href={`#${transportFormId}`} className="btn-secondary min-h-11 text-sm">Request clinic coordination</a>}
              </div>
            </details>
          </li>
        ))}
      </ul>
    </section>
  )
}
