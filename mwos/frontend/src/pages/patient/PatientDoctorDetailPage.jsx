import React from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import api from '../../utils/api'

const roleLabel = (role) => role === 'midwife' ? 'Midwife' : 'Doctor'

const specialtyCopy = {
  doctor: ['Prenatal visits', 'Risk review', 'Lab result follow-up'],
  midwife: ['Routine checkups', 'Birth preparation', 'Postpartum guidance'],
}

export default function PatientDoctorDetailPage() {
  const { id } = useParams()

  const { data, isLoading, error } = useQuery({
    queryKey: ['patient-directory-doctor-detail'],
    queryFn: () => api.get('/interactions/directory').then((response) => response.data.data),
  })

  const doctor = (data?.staff || []).find((member) => member.id === id)

  if (isLoading) return <div className="flex justify-center py-16"><div className="loading-spinner h-8 w-8" /></div>
  if (error) return <div className="alert-critical"><span>{error.response?.data?.message || 'Failed to load provider.'}</span></div>
  if (!doctor) return <div className="card text-sm text-gray-500">Provider not found.</div>

  const specialties = specialtyCopy[doctor.role] || specialtyCopy.doctor

  return (
    <div className="space-y-6">
      <div className="page-header">
        <div>
          <h1 className="page-title">{doctor.first_name} {doctor.last_name}</h1>
          <p className="page-sub">{roleLabel(doctor.role)} • TMC Copino Birthing Home and Medical Clinic</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="space-y-6">
          <div className="card">
            <h3 className="section-title">About this provider</h3>
            <p className="mt-3 text-sm text-gray-600">
              Choose from this provider’s posted time slots. The clinic reviews your request and sends an update once your visit is confirmed.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <span className="badge badge-info">{roleLabel(doctor.role)}</span>
            </div>
          </div>

          <div className="card">
            <h3 className="section-title">Visit discussion topics</h3>
            <p className="mt-3 text-sm text-gray-500">General conversation topics, not a verified list of this provider's specialties.</p>
            <div className="mt-4 space-y-3 text-sm text-gray-600">
              {specialties.map((item) => (
                <div key={item} className="flex items-center gap-3 rounded-2xl bg-gray-50 px-4 py-3">
                  <span className="badge badge-gray">+</span>
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-6">
          <div className="card">
            <h3 className="section-title">Quick actions</h3>
            <div className="mt-4 flex flex-col gap-3">
              <Link to={`/my/appointments?provider=${doctor.id}`} className="btn-primary justify-center">Find an in-person appointment</Link>
              {doctor.role === 'doctor' && <Link to={`/my/scheduling?provider=${doctor.id}`} className="btn-secondary justify-center">View consultation schedules</Link>}
              <Link to="/my/doctors" className="btn-ghost justify-center">Back to doctors</Link>
            </div>
          </div>

          <div className="card">
            <h3 className="section-title">Scheduling</h3>
            <p className="mt-4 text-sm text-gray-500">
              Select a visit date to check open times. Appointment availability updates as requests are placed or cancelled.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
