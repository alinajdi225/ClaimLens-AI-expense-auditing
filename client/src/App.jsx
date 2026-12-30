import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import ProtectedRoute from './components/ProtectedRoute';
import { useAuth } from './context/AuthContext';
import { PageLoader } from './components/ui';
import Login from './pages/Login';
import Register from './pages/Register';

// Route-level code splitting keeps the charting library out of the login bundle.
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Claims = lazy(() => import('./pages/Claims'));
const NewClaim = lazy(() => import('./pages/NewClaim'));
const ClaimDetail = lazy(() => import('./pages/ClaimDetail'));
const Policies = lazy(() => import('./pages/Policies'));
const Team = lazy(() => import('./pages/Team'));
const AiUsage = lazy(() => import('./pages/AiUsage'));
const NotFound = lazy(() => import('./pages/NotFound'));

function GuestOnly({ children }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  return user ? <Navigate to="/" replace /> : children;
}

export default function App() {
  return (
    <Suspense fallback={<PageLoader />}>
    <Routes>
      <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
      <Route path="/register" element={<GuestOnly><Register /></GuestOnly>} />

      <Route element={<ProtectedRoute />}>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="claims" element={<Claims mode="mine" />} />
          <Route path="claims/new" element={<NewClaim />} />
          <Route path="claims/:id" element={<ClaimDetail />} />
          <Route path="policies" element={<Policies />} />
          <Route element={<ProtectedRoute roles={['manager', 'admin']} />}>
            <Route path="review" element={<Claims mode="review" />} />
          </Route>
          <Route element={<ProtectedRoute roles={['admin']} />}>
            <Route path="team" element={<Team />} />
            <Route path="ai-usage" element={<AiUsage />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Route>
      </Route>
    </Routes>
    </Suspense>
  );
}
