import React, { useState } from 'react'

export default function SharedLocationMap({ src, title }) {
  const [openedLocation, setOpenedLocation] = useState('')

  if (openedLocation !== src) {
    return (
      <div className="space-y-3 p-5">
        <p className="text-sm">Loading this map sends the displayed coordinates to Google Maps.</p>
        <button type="button" className="btn-secondary" onClick={() => setOpenedLocation(src)}>Show shared location on map</button>
      </div>
    )
  }

  return <iframe title={title} src={src} className="block h-[360px] w-full border-0"
    loading="lazy" referrerPolicy="no-referrer" allow="geolocation 'none'" />
}
