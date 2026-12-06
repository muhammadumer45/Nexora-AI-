import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useAuthorization } from "../context/AuthorizationContext";
import { roleLabel } from "../types/rbac";

export function Settings() {
  const { userId } = useAuth();
  const { company, profile, canManageTeam } = useAuthorization();

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <p>Company details for Pakistan. Manage who can see each department in Team access.</p>
        </div>
        {canManageTeam && (
          <Link to="/app/team" className="btn btn-primary">
            Open team access
          </Link>
        )}
      </div>

      <div className="grid-2">
        <div className="panel">
          <div className="panel-head">
            <h2>Workspace</h2>
          </div>
          <div className="panel-body form-stack">
            <div className="field">
              <label htmlFor="ws">Company name</label>
              <input id="ws" defaultValue={company?.name ?? ""} readOnly />
            </div>
            <div className="field">
              <label htmlFor="city">City</label>
              <input id="city" defaultValue={company?.city ?? "Lahore"} readOnly />
            </div>
            <div className="field">
              <label htmlFor="code">Join code (for employees)</label>
              <input id="code" defaultValue={company?.joinCode ?? ""} readOnly />
            </div>
            <div className="field">
              <label htmlFor="tz">Timezone</label>
              <select id="tz" defaultValue="PKT">
                <option value="PKT">Asia/Karachi (Pakistan Standard Time)</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="currency">Currency</label>
              <select id="currency" defaultValue="PKR">
                <option value="PKR">PKR — Pakistani Rupee</option>
              </select>
            </div>
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>Your access</h2>
          </div>
          <div className="panel-body list-stack">
            <div className="list-item">
              <div>
                <h3>ID</h3>
                <p>{userId}</p>
              </div>
            </div>
            <div className="list-item">
              <div>
                <h3>Role</h3>
                <p>{profile ? roleLabel(profile.role) : "—"}</p>
              </div>
            </div>
            <div className="list-item">
              <div>
                <h3>How authorization works</h3>
                <p>Owner → gives Manager access → Manager assigns departments to employees.</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="secure-bar">
        🛡 Department pages are hidden unless your role allows them
      </div>
    </div>
  );
}
