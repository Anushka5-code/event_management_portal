import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from './lib/queryClient';
import { AuthProvider, useAuth } from './hooks/useAuth';
import AppLayout from './components/AppLayout';
import Login from './pages/Login';
import Register from './pages/Register';
import VerifyEmail from './pages/VerifyEmail';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import Dashboard from './pages/Dashboard';
import Events from './pages/Events';
import EventDetail from './pages/EventDetail';
import CreateEvent from './pages/CreateEvent';
import ManageEvent from './pages/ManageEvent';
import Approvals from './pages/Approvals';
import Attendance from './pages/Attendance';
import Checkin from './pages/Checkin';
import Scan from './pages/Scan';
import MyQr from './pages/MyQr';
import EventCertificates from './pages/EventCertificates';
import MyCertificates from './pages/MyCertificates';
import Feedback from './pages/Feedback';
import Admin from './pages/Admin';
import VerifyCertificate from './pages/VerifyCertificate';
import Notifications from './pages/Notifications';
import Profile from './pages/Profile';
import Hackathons from './pages/Hackathons';
import Activity from './pages/Activity';
import MyTeam from './pages/MyTeam';



function Loading() {
  return (
    <div className="min-h-screen flex items-center justify-center text-gray-600">Loading…</div>
  );
}

// Only for logged-in users. Others go to /login.
function ProtectedRoute() {
  const { user, isLoading } = useAuth();
  if (isLoading) return <Loading />;
  if (!user) return <Navigate to="/login" replace />;
  return <Outlet />;
}

// Login and Register: logged-in users go to the Dashboard.
function PublicOnlyRoute() {
  const { user, isLoading } = useAuth();
  if (isLoading) return <Loading />;
  if (user) return <Navigate to="/" replace />;
  return <Outlet />;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <Routes>
            {/* Open to everyone */}
            <Route path="/verify-email" element={<VerifyEmail />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/verify/:code" element={<VerifyCertificate />} />

            {/* Only when logged out */}
            <Route element={<PublicOnlyRoute />}>
              <Route path="/login" element={<Login />} />
              <Route path="/register" element={<Register />} />
            </Route>

            {/* Only when logged in */}
            <Route element={<ProtectedRoute />}>
              <Route element={<AppLayout />}>
                <Route path="/" element={<Dashboard />} />
                <Route path="/events" element={<Events />} />
                <Route path="/events/new" element={<CreateEvent />} />
                <Route path="/events/:id" element={<EventDetail />} />
                <Route path="/events/:id/manage" element={<ManageEvent />} />
                <Route path="/events/:id/attendance" element={<Attendance />} />
                <Route path="/events/:id/qr" element={<MyQr />} />
                <Route path="/events/:id/certificates" element={<EventCertificates />} />
                <Route path="/events/:id/feedback" element={<Feedback />} />
                <Route path="/checkin/:id" element={<Checkin />} />
                <Route path="/scan/:id" element={<Scan />} />
                <Route path="/certificates" element={<MyCertificates />} />
                <Route path="/approvals" element={<Approvals />} />
                <Route path="/notifications" element={<Notifications />} />
                <Route path="/profile" element={<Profile />} />
                <Route path="/admin" element={<Admin />} />
               <Route path="/hackathons" element={<Hackathons />} />
               <Route path="/activity" element={<Activity />} />
              <Route path="/my-team" element={<MyTeam />} />



              </Route>
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}