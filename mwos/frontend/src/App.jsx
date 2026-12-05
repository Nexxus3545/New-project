import React, { useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { useAuthStore } from './store/authStore'
import { getPortalDestinationFromSearch } from './utils/portalNavigation'
import LandingPage from './pages/LandingPage'
import EmergencyHotlinesPage from './pages/EmergencyHotlinesPage'

// Layouts
import AppLayout from './components/common/AppLayout'
import AuthLayout from './components/common/AuthLayout'

// Auth pages
import LoginPage from './pages/LoginPage'
import RegisterPage from './pages/RegisterPage'
import ForgotPasswordPage from './pages/ForgotPasswordPage'
import ResetPasswordPage from './pages/ResetPasswordPage'
import ReactivateAccountPage from './pages/ReactivateAccountPage'
import DownloadPage from './pages/DownloadPage'
import OAuthCallback from './pages/OAuthCallback'

// Staff pages
import DashboardPage from './pages/DashboardPage'
import WardDisplayPage from './pages/WardDisplayPage'
import PatientsPage from './pages/PatientsPage'
import PatientFlowPage from './pages/PatientFlowPage'
import PatientDetailPage from './pages/PatientDetailPage'
import AppointmentsPage from './pages/AppointmentsPage'
import SchedulingPage from './pages/SchedulingPage'
import VitalsPage from './pages/VitalsPage'
import { DeliveryWorkspace, PostnatalWorkspace, PediatricWorkspace } from './pages/ClinicalWorkflows'
import PatientBirthPlanPage from './pages/patient/PatientBirthPlanPage'
import InventoryPage from './pages/InventoryPage'
import BillingPage from './pages/BillingPage'
import ReportsPage from './pages/ReportsPage'
import EducationPage from './pages/EducationPage'
import UsersPage from './pages/UsersPage'
import CompliancePage from './pages/CompliancePage'
import AccountCenterPage from './pages/AccountCenterPage'
import InteractionsPage from './pages/InteractionsPage'
import MessagesPage from './pages/MessagesPage'
import TelehealthPage from './pages/TelehealthPage'
import ExaminationsPage from './pages/ExaminationsPage'
import ImmunizationsPage from './pages/ImmunizationsPage'
import EmergencyMapPage from './pages/EmergencyMapPage'

// Patient portal pages
import PatientDashboardPage from './pages/patient/PatientDashboardPage'
import PatientAppointmentsPage from './pages/patient/PatientAppointmentsPage'
import PatientBillingPage from './pages/patient/PatientBillingPage'
import PatientVitalsPage from './pages/patient/PatientVitalsPage'
import PatientRecordsPage from './pages/patient/PatientRecordsPage'
import PatientEducationPage from './pages/patient/PatientEducationPage'
import PatientDoctorsPage from './pages/patient/PatientDoctorsPage'
import PatientDoctorDetailPage from './pages/patient/PatientDoctorDetailPage'
import PatientPharmacyPage from './pages/patient/PatientPharmacyPage'
import PatientMedicineDetailPage from './pages/patient/PatientMedicineDetailPage'
import PatientCheckoutPage from './pages/patient/PatientCheckoutPage'
import PatientCheckoutSuccessPage from './pages/patient/PatientCheckoutSuccessPage'
import PatientNotificationsPage from './pages/patient/PatientNotificationsPage'
import PatientReportsPage from './pages/patient/PatientReportsPage'
import PatientEmergencyPage from './pages/patient/PatientEmergencyPage'
import PatientRoutingPage from './pages/PatientRoutingPage'

const staffRoles = ['admin','doctor','midwife','nurse']
const adminRoles = ['admin']

const ProtectedRoute = ({ children, roles, superAdminOnly = false }) => {
  const user = useAuthStore((s) => s.user)
  const isHydrating = useAuthStore((s) => s.isHydrating)
  if (isHydrating && !user) return <div className="flex min-h-screen items-center justify-center"><div className="loading-spinner w-10 h-10" /></div>
  if (!user) return <Navigate to="/login" replace />
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />
  if (superAdminOnly && !user.isSuperAdmin) return <Navigate to="/dashboard" replace />
  return children
}

const EntryRoute = () => {
  const user = useAuthStore((s) => s.user)
  const isHydrating = useAuthStore((s) => s.isHydrating)
  const location = useLocation()
  if (isHydrating && !user) return <div className="flex min-h-screen items-center justify-center"><div className="loading-spinner w-10 h-10" /></div>
  return <Navigate to={getPortalDestinationFromSearch(user, location.search)} replace />
}

export default function App() {
  const hydrateSession = useAuthStore((s) => s.hydrateSession)

  useEffect(() => {
    hydrateSession()
  }, [hydrateSession])

  return (
    <BrowserRouter>
      <Routes>
        {/* Auth */}
        <Route element={<AuthLayout />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/reactivate-account" element={<ReactivateAccountPage />} />
          <Route path="/oauth-callback" element={<OAuthCallback />} />
        </Route>

        <Route path="/" element={<LandingPage />} />
        <Route path="/emergency-hotlines" element={<EmergencyHotlinesPage />} />
        <Route path="/portal" element={<EntryRoute />} />
        <Route path="/download" element={<DownloadPage />} />
        <Route path="/ward-display" element={<ProtectedRoute roles={staffRoles}><WardDisplayPage /></ProtectedRoute>} />

        {/* Staff portal */}
        <Route element={
          <ProtectedRoute roles={staffRoles}>
            <AppLayout />
          </ProtectedRoute>
        }>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/patients" element={<PatientsPage />} />
          <Route path="/patient-flow" element={<PatientFlowPage />} />
          <Route path="/patients/:id" element={<PatientDetailPage />} />
          <Route path="/appointments" element={<AppointmentsPage />} />
          <Route path="/scheduling" element={<SchedulingPage />} />
          <Route path="/prenatal-care" element={<VitalsPage />} />
          <Route path="/prenatal-monitoring" element={<VitalsPage />} />
          <Route path="/vitals" element={<VitalsPage />} />
          <Route path="/postnatal-care" element={<PostnatalWorkspace />} />
          <Route path="/postnatal-monitoring" element={<PostnatalWorkspace />} />
          <Route path="/deliveries" element={<DeliveryWorkspace />} />
          <Route path="/labor-delivery" element={<DeliveryWorkspace />} />
          <Route path="/examinations" element={<ExaminationsPage />} />
          <Route path="/medical-records" element={<ExaminationsPage />} />
          <Route path="/immunizations" element={<ImmunizationsPage />} />
          <Route path="/pediatric-monitoring" element={<PediatricWorkspace />} />
          <Route path="/medicines" element={<InventoryPage />} />
          <Route path="/inventory" element={<InventoryPage />} />
          <Route path="/billing" element={<ProtectedRoute roles={['admin', 'doctor']}><BillingPage /></ProtectedRoute>} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="/reports-analytics" element={<ReportsPage />} />
          <Route path="/education" element={<EducationPage />} />
          <Route path="/health-education" element={<EducationPage />} />
          <Route path="/interactions" element={<InteractionsPage />} />
          <Route path="/telehealth" element={<TelehealthPage />} />
          <Route path="/messages" element={<MessagesPage />} />
          <Route path="/notifications" element={<PatientNotificationsPage patient={false} />} />
          <Route path="/assistant" element={<Navigate to="/messages?view=support" replace />} />
          <Route path="/emergency-map" element={<EmergencyMapPage />} />
          <Route path="/patient-routing" element={<PatientRoutingPage />} />
          <Route path="/account" element={<AccountCenterPage key="staff-profile" />} />
          <Route path="/settings" element={<AccountCenterPage key="staff-settings" section="settings" />} />
          <Route path="/compliance" element={
            <ProtectedRoute roles={adminRoles} superAdminOnly>
              <CompliancePage />
            </ProtectedRoute>
          } />
          <Route path="/users" element={
            <ProtectedRoute roles={adminRoles} superAdminOnly>
              <UsersPage key="user-management" />
            </ProtectedRoute>
          } />
          <Route path="/staff-qualifications" element={
            <ProtectedRoute roles={adminRoles} superAdminOnly>
              <UsersPage key="staff-credentials" staffCredentials />
            </ProtectedRoute>
          } />
        </Route>

        {/* Patient portal */}
        <Route element={
          <ProtectedRoute roles={['patient']}>
            <AppLayout patient />
          </ProtectedRoute>
        }>
          <Route path="/my" element={<Navigate to="/my/dashboard" replace />} />
          <Route path="/my/dashboard" element={<PatientDashboardPage />} />
          <Route path="/my/doctors" element={<PatientDoctorsPage />} />
          <Route path="/my/doctors/:id" element={<PatientDoctorDetailPage />} />
          <Route path="/my/pharmacy" element={<PatientPharmacyPage />} />
          <Route path="/my/pharmacy/checkout" element={<PatientCheckoutPage />} />
          <Route path="/my/pharmacy/success" element={<PatientCheckoutSuccessPage />} />
          <Route path="/my/pharmacy/:id" element={<PatientMedicineDetailPage />} />
          <Route path="/my/notifications" element={<PatientNotificationsPage />} />
          <Route path="/my/reports" element={<PatientReportsPage />} />
          <Route path="/my/appointments" element={<PatientAppointmentsPage />} />
          <Route path="/my/billing" element={<PatientBillingPage />} />
          <Route path="/my/visit-progress" element={<PatientFlowPage />} />
          <Route path="/my/scheduling" element={<SchedulingPage />} />
          <Route path="/my/vitals" element={<PatientVitalsPage />} />
          <Route path="/my/pregnancy" element={<PatientVitalsPage />} />
          <Route path="/my/birth-plan" element={<PatientBirthPlanPage />} />
          <Route path="/my/records" element={<PatientRecordsPage />} />
          <Route path="/my/health-records" element={<PatientRecordsPage />} />
          <Route path="/my/baby" element={<PediatricWorkspace />} />
          <Route path="/my/education" element={<PatientEducationPage />} />
          <Route path="/my/health-tips" element={<PatientEducationPage />} />
          <Route path="/my/interactions" element={<MessagesPage />} />
          <Route path="/my/telehealth" element={<TelehealthPage />} />
          <Route path="/my/messages" element={<MessagesPage />} />
          <Route path="/my/assistant" element={<Navigate to="/my/messages?view=support" replace />} />
          <Route path="/my/emergency" element={<PatientEmergencyPage />} />
          <Route path="/my/patient-routing" element={<PatientRoutingPage />} />
          <Route path="/my/profile" element={<AccountCenterPage key="patient-profile" />} />
          <Route path="/my/settings" element={<AccountCenterPage key="patient-settings" section="settings" />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
