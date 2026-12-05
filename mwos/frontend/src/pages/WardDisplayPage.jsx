import React, { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useAuthStore } from '../store/authStore'
import api from '../utils/api'
import '../styles/wardDisplay.css'

const pageSize = 5
const refreshInterval = 15000
const clinicDate = new Intl.DateTimeFormat('en-PH', {
  dateStyle: 'long', timeZone: 'Asia/Manila',
})
const sectionDate = new Intl.DateTimeFormat('en-PH', {
  month: 'short', day: 'numeric', timeZone: 'Asia/Manila',
})

const lanes = [
  { key: 'appointments', title: 'Delivery appointments', empty: 'No pending delivery appointments today.' },
  { key: 'admissions', title: 'Currently admitted', empty: 'No active ward admissions.' },
  { key: 'assistance', title: 'Assistance queue', empty: 'No open ward tasks due.' },
]

const formatClinicDate = (key, formatter) => formatter.format(new Date(`${key}T00:00:00+08:00`))

function WardLane({ lane, rows, page, today }) {
  const start = page * pageSize
  const visible = rows.slice(start, start + pageSize)

  return <section className="ward-lane" aria-label={lane.title}>
    <header>
      <h2>{lane.title}</h2>
      <span aria-label={`${rows.length} entries`}>{rows.length}</span>
    </header>
    {visible.length ? <ol start={start + 1}>
      {visible.map((row, index) => <li key={start + index}>
        <span className="ward-queue-number" aria-hidden="true">{String(start + index + 1).padStart(2, '0')}</span>
        <div>
          <strong>{row.patient_label || 'Unlabelled patient'}</strong>
          {lane.key === 'assistance' && <span className="ward-queue-action">{row.action}</span>}
        </div>
        <div className="ward-queue-time">
          {row.due_date && row.due_date !== today && <span>{formatClinicDate(row.due_date, sectionDate)}</span>}
          <span>{row.time || 'No set time'}</span>
        </div>
      </li>)}
    </ol> : <p className="ward-lane-empty">{rows.length ? 'All entries in this section appeared on earlier pages.' : lane.empty}</p>}
  </section>
}

export default function WardDisplayPage() {
  const display = useRef(null)
  const userId = useAuthStore(state => state.user?.id)
  const isHydrating = useAuthStore(state => state.isHydrating)
  const [showNames, setShowNames] = useState(false)
  const [hidden, setHidden] = useState(false)
  const [sessionChanged, setSessionChanged] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [fullscreenError, setFullscreenError] = useState(false)
  const [page, setPage] = useState(0)

  const board = useQuery({
    queryKey: ['ward-display', userId, showNames],
    queryFn: ({ signal }) => api.get('/deliveries/ward/display', {
      params: { names: showNames ? 'shown' : 'hidden' }, signal,
    }).then(response => response.data.data),
    enabled: Boolean(userId) && !isHydrating && !hidden && !sessionChanged,
    refetchInterval: refreshInterval,
    retry: false,
    gcTime: 0,
  })
  const data = board.data
  const pages = Math.max(1, ...lanes.map(({ key }) => Math.ceil((data?.[key].length || 0) / pageSize)))
  const currentPage = Math.min(page, pages - 1)
  const showBoard = data && !isHydrating && !hidden && !sessionChanged && !board.isError && !board.isPaused

  useEffect(() => {
    const updateFullscreen = () => setFullscreen(document.fullscreenElement === display.current)
    const checkSession = event => {
      if (event.key !== 'user' && event.key !== null) return
      let updatedUser
      try { updatedUser = JSON.parse(localStorage.getItem('user')) } catch { updatedUser = null }
      if (updatedUser?.id !== userId) setSessionChanged(true)
    }
    document.addEventListener('fullscreenchange', updateFullscreen)
    window.addEventListener('storage', checkSession)
    return () => {
      document.removeEventListener('fullscreenchange', updateFullscreen)
      window.removeEventListener('storage', checkSession)
    }
  }, [userId])

  useEffect(() => {
    if (pages === 1 || !showBoard) return
    const timer = window.setInterval(() => setPage(previous => (previous + 1) % pages), 12000)
    return () => window.clearInterval(timer)
  }, [pages, Boolean(showBoard)])

  async function toggleFullscreen() {
    setFullscreenError(false)
    try {
      if (fullscreen) await document.exitFullscreen()
      else await display.current.requestFullscreen()
    } catch {
      setFullscreenError(true)
    }
  }

  function toggleDisplay() {
    setPage(0)
    setShowNames(false)
    setHidden(previous => !previous)
  }

  return <main ref={display} className="ward-display">
    <header className="ward-display-header">
      <div>
        <p className="ward-display-clinic">TMC Copino Birthing Home and Medical Clinic</p>
        <h1>Ward display</h1>
        {showBoard && <p>{formatClinicDate(data.date, clinicDate)} · Philippine time</p>}
      </div>
      <div className="ward-display-controls">
        {!sessionChanged && <button type="button" className="ward-display-primary" onClick={toggleFullscreen}>{fullscreen ? 'Exit full screen' : 'Full screen'}</button>}
        {!sessionChanged && <button type="button" onClick={toggleDisplay}>{hidden ? 'Resume display' : 'Hide display'}</button>}
        {(showBoard || showNames) && !hidden && !sessionChanged && <button type="button" aria-pressed={showNames} onClick={() => { setPage(0); setShowNames(previous => !previous) }}>{showNames ? 'Hide patient names' : 'Show names on staff-only screen'}</button>}
        <Link to={sessionChanged ? '/login' : '/dashboard'}>{sessionChanged ? 'Return to sign in' : 'Dashboard'}</Link>
      </div>
    </header>

    {!fullscreen && <p className="ward-display-hint">Move this tab to the connected TV, then choose Full screen. Use patient names only on a screen visible to clinic staff.</p>}
    {fullscreenError && <p className="ward-display-hint" role="status">Use your browser’s full-screen option on this device.</p>}
    {showBoard ? <>
      <div className="ward-display-grid">
        {lanes.map(lane => <WardLane key={lane.key} lane={lane} rows={data[lane.key]} page={currentPage} today={data.date} />)}
      </div>
      <footer className="ward-display-footer">
        <p>Confirm the patient and care instructions in the record before assisting.</p>
        {pages > 1 && <div className="ward-display-controls" aria-label="Queue pages">
          <button type="button" onClick={() => setPage((currentPage + pages - 1) % pages)}>Previous</button>
          <span>Page {currentPage + 1} of {pages}</span>
          <button type="button" onClick={() => setPage((currentPage + 1) % pages)}>Next</button>
        </div>}
        <p>Updates every 15 seconds</p>
      </footer>
    </> : <div className="ward-display-message" role="status">
      {sessionChanged ? 'The staff session changed. Sign in to open the board again.'
        : hidden ? 'Ward display hidden.'
          : board.isError || board.isPaused ? 'Ward display unavailable. Reconnecting to MWOS…'
            : 'Loading the ward display…'}
      {board.isError && !hidden && !sessionChanged && <button type="button" onClick={() => board.refetch()}>Retry now</button>}
    </div>}
  </main>
}
