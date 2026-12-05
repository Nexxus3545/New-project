import React from 'react'
import { Link } from 'react-router-dom'
import BrandMark from '../components/common/BrandMark'
import EmergencyHotlines from '../components/common/EmergencyHotlines'

export default function EmergencyHotlinesPage() {
  return <main className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:px-8">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <BrandMark compact sublabel="Birthing home & medical clinic" />
      <Link className="btn-secondary" to="/">Clinic home</Link>
    </div>
    <EmergencyHotlines id="emergency-hotlines" heading="h1" />
  </main>
}
