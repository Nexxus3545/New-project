import React from 'react'
import { clinicContact } from '../../utils/clinicContact'
import AppIcon from './AppIcon'

export default function ClinicRouteMap() {
  return (
    <section aria-label="Clinic location map" className="card min-w-0 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="section-title flex items-center gap-2">
            <AppIcon name="emergency" /> Clinic location and directions
          </h2>
          <p className="mt-2 font-semibold">{clinicContact.name}</p>
          <p className="mt-1 text-sm">{clinicContact.address}</p>
        </div>
        <a href={clinicContact.mapDirections} target="_blank" rel="noopener noreferrer" className="btn-secondary min-h-11 gap-2">
          Get directions <AppIcon name="externalLink" className="h-4 w-4" />
        </a>
      </div>
      <iframe
        title="Map of TMC Copino Birthing Home and Medical Clinic"
        src={clinicContact.mapEmbed}
        className="block h-[280px] w-full rounded-xl border border-slate-200 md:h-[360px] dark:border-slate-700"
        loading="lazy"
        referrerPolicy="no-referrer"
        allow="geolocation 'none'"
      />
    </section>
  )
}
