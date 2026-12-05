import { canAccessConsultationBilling, getConsultationBillId } from './consultationBilling.js'

const patientDestinations = { appointment: '/my/appointments', team: '/my/doctors', telehealth: '/my/telehealth' }
const staffRoles = new Set(['admin', 'doctor', 'midwife', 'nurse'])
const patientIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

export const getStaffPatientRecordId = (search = '') => {
  const id = new URLSearchParams(search).get('patientRecord')
  return id && patientIdPattern.test(id) ? id : ''
}

export const getPortalIntent = (search = '') => {
  const value = new URLSearchParams(search).get('intent')
  return Object.hasOwn(patientDestinations, value) ? value : ''
}

export const getPortalDestination = (user, intent = '') => {
  const knownIntent = Object.hasOwn(patientDestinations, intent) ? intent : ''
  if (!user) return `/login${knownIntent ? `?intent=${knownIntent}` : ''}`
  if (user.role === 'patient') return patientDestinations[knownIntent] || '/my/dashboard'
  return staffRoles.has(user.role) ? '/dashboard' : '/'
}

export function getPortalDestinationFromSearch(user, search) {
  const patientId = getStaffPatientRecordId(search)
  if (patientId) {
    if (!user) return `/login?patientRecord=${patientId}`
    if (staffRoles.has(user.role)) return `/patients/${patientId}`
  }
  const billId = getConsultationBillId(search)
  if (billId) {
    const billQuery = `?consultationBill=${billId}`
    if (!user) return `/login${billQuery}`
    if (canAccessConsultationBilling(user.role)) return `${user.role === 'patient' ? '/my/scheduling' : '/scheduling'}${billQuery}`
  }
  return getPortalDestination(user, getPortalIntent(search))
}
