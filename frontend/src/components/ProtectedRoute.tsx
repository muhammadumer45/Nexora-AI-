import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export function ProtectedRoute() {
  const { session, loading, configured, isAuthenticated } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <h1>Checking session</h1>
          <p className="muted">Please wait while we verify your login…</p>
        </div>
      </div>
    );
  }

  if (!configured) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <h1>Supabase setup needed</h1>
          <p className="muted">
            Create <code>frontend/.env</code> from <code>.env.example</code> with your project URL
            and anon key, then restart <code>npm run dev</code>.
          </p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated || !session?.user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  return <Outlet />;
}
