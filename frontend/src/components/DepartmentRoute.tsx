// Route guard for /app: needs a company profile and a role, then checks department access.
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuthorization } from "../context/AuthorizationContext";
import { firstAllowedPath } from "../lib/permissions";

// Redirects to the first allowed page when the current path is off-limits.
export function DepartmentRoute() {
  const { loading, role, departments, canAccess, profile, company } = useAuthorization();
  const location = useLocation();

  if (loading) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <h1>Loading access</h1>
          <p className="muted">Checking your role and department permissions…</p>
        </div>
      </div>
    );
  }

  // No company profile yet: the account must finish company setup first.
  if (!profile || !company || !role) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <h1>Complete company setup</h1>
          <p className="muted">
            Your account has no company profile yet. Sign out and register again as
            “Create company” (Owner) or “Join company” with a join code.
          </p>
        </div>
      </div>
    );
  }

  if (!canAccess(location.pathname)) {
    return <Navigate to={firstAllowedPath(role, departments)} replace />;
  }

  return <Outlet />;
}
