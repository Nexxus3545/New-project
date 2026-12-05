import { CLINIC_FACEBOOK_PAGE } from './mediaSource.js'

const clinicMapDestination = encodeURIComponent('TMC Copino Birthing Home and Medical Clinic, Purok 1 Gajo, Tiwi, Albay')

// Public details confirmed by the clinic project owner; not notification credentials.
export const clinicContact = {
  name: 'TMC Copino Birthing Home & Medical Clinic',
  address: 'PI Gajo, Tiwi, Albay',
  days: 'Monday - Sunday',
  hours: 'Open 24 hours',
  timezone: 'Philippine time (UTC+8)',
  phones: [
    { number: '09064747935', href: 'tel:+639064747935' },
    { number: '09102169083', href: 'tel:+639102169083' },
  ],
  email: 'nexxus1122@gmail.com',
  facebook: CLINIC_FACEBOOK_PAGE,
  mapSearch: `https://www.google.com/maps/search/?api=1&query=${clinicMapDestination}`,
  mapDirections: `https://www.google.com/maps/dir/?api=1&destination=${clinicMapDestination}`,
  mapEmbed: `https://www.google.com/maps?q=${clinicMapDestination}&output=embed`,
}
