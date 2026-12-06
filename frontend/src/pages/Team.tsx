import { useMemo, useState, type FormEvent } from "react";
import { PasswordField } from "../components/PasswordField";
import { useAuthorization } from "../context/AuthorizationContext";
import { friendlyAuthError } from "../lib/authErrors";
import { DEPARTMENTS, roleLabel, type Department, type Role } from "../types/rbac";

export function Team() {
  const {
    company,
    profile,
    members,
    provisionedCompanies,
    canPromoteCompanyOwners,
    canPromoteManagers,
    grantCompanyOwner,
    grantManager,
    grantEmployee,
    revokeCompany,
    revokeMember,
    setMemberRole,
    setMemberDepartments,
  } = useAuthorization();

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [companyName, setCompanyName] = useState("");
  const [city, setCity] = useState("Lahore");
  const [fullName, setFullName] = useState("");
  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [departments, setDepartments] = useState<Department[]>([]);

  const sorted = useMemo(() => {
    const order: Record<Role, number> = {
      project_owner: 0,
      owner: 1,
      manager: 2,
      employee: 3,
    };
    return [...members].sort((a, b) => order[a.role] - order[b.role]);
  }, [members]);

  const isProjectOwner = profile?.role === "project_owner";
  const isCompanyOwner = profile?.role === "owner";
  const isManager = profile?.role === "manager";

  function resetForm() {
    setCompanyName("");
    setFullName("");
    setLoginId("");
    setPassword("");
    setDepartments([]);
  }

  async function onProvision(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      if (isProjectOwner) {
        await grantCompanyOwner({
          companyName,
          city,
          fullName,
          loginId,
          password,
        });
        setSuccess(
          `Company Owner access created. They can sign in with ID ${loginId.trim()} only.`,
        );
      } else if (isCompanyOwner) {
        await grantManager({ fullName, loginId, password });
        setSuccess(`Manager access created for ID ${loginId.trim()}.`);
      } else if (isManager) {
        await grantEmployee({ fullName, loginId, password, departments });
        setSuccess(`Employee access created for ID ${loginId.trim()}.`);
      }
      resetForm();
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setSubmitting(false);
    }
  }

  function toggleDept(dept: Department) {
    setDepartments((prev) =>
      prev.includes(dept) ? prev.filter((d) => d !== dept) : [...prev, dept],
    );
  }

  async function onRoleChange(memberAuthUserId: string, role: Role) {
    setError(null);
    setBusyId(memberAuthUserId);
    try {
      await setMemberRole(memberAuthUserId, role);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update role.");
    } finally {
      setBusyId(null);
    }
  }

  async function onRevokeCompany(companyId: string, name: string) {
    if (!window.confirm(`Remove access for “${name}”? Their Company Owner and team will lose app access.`)) {
      return;
    }
    setError(null);
    setSuccess(null);
    setBusyId(companyId);
    try {
      await revokeCompany(companyId);
      setSuccess(`Access removed for ${name}.`);
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setBusyId(null);
    }
  }

  async function onRevokeMember(memberAuthUserId: string, name: string) {
    if (!window.confirm(`Remove access for “${name}”? They will no longer be able to use this company.`)) {
      return;
    }
    setError(null);
    setSuccess(null);
    setBusyId(memberAuthUserId);
    try {
      await revokeMember(memberAuthUserId);
      setSuccess(`Access removed for ${name}.`);
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setBusyId(null);
    }
  }

  function canRevokeMember(memberRole: Role): boolean {
    if (isCompanyOwner) return memberRole === "manager" || memberRole === "employee";
    if (isManager) return memberRole === "employee";
    return false;
  }

  async function toggleMemberDepartment(
    memberAuthUserId: string,
    current: Department[],
    dept: Department,
  ) {
    setError(null);
    setBusyId(memberAuthUserId);
    const next = current.includes(dept)
      ? current.filter((d) => d !== dept)
      : [...current, dept];
    try {
      await setMemberDepartments(memberAuthUserId, next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update departments.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <div className="dept-tag">Team access</div>
          <p>
            {isProjectOwner &&
              "Create a company name, ID, and password. Only that ID can sign in as Company Owner."}
            {isCompanyOwner &&
              "Create a Manager ID and password from your dashboard. They sign in with those credentials."}
            {isManager &&
              "Create an Employee ID, password, and department access."}
            {!isProjectOwner && !isCompanyOwner && !isManager &&
              "Ask your manager for access credentials."}
          </p>
        </div>
      </div>

      <div className="stats-grid">
        <div className="stat-card">
          <div className="label">Company</div>
          <div className="value" style={{ fontSize: "1.15rem" }}>
            {company?.name}
          </div>
          <div className="hint">{company?.city}</div>
        </div>
        <div className="stat-card">
          <div className="label">Your role</div>
          <div className="value" style={{ fontSize: "1.15rem" }}>
            {profile ? roleLabel(profile.role) : "—"}
          </div>
          <div className="hint">ID: {profile?.loginId}</div>
        </div>
        <div className="stat-card">
          <div className="label">{isProjectOwner ? "Companies granted" : "Team size"}</div>
          <div className="value" style={{ fontSize: "1.35rem" }}>
            {isProjectOwner ? provisionedCompanies.length : sorted.length}
          </div>
          <div className="hint">
            {isProjectOwner ? "Company Owner accounts you created" : "People in this company"}
          </div>
        </div>
      </div>

      {(isProjectOwner || isCompanyOwner || isManager) && (
        <div className="panel" style={{ marginBottom: "1.25rem" }}>
          <div className="panel-head">
            <h2>
              {isProjectOwner && "Grant Company Owner access"}
              {isCompanyOwner && "Grant Manager access"}
              {isManager && "Grant Employee access"}
            </h2>
          </div>
          <div className="panel-body">
            <form className="form-stack" onSubmit={(e) => void onProvision(e)}>
              {isProjectOwner && (
                <>
                  <div className="field">
                    <label htmlFor="companyName">Company name</label>
                    <input
                      id="companyName"
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="e.g. BrightPath Agency"
                      required
                      disabled={submitting}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="city">City</label>
                    <select
                      id="city"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      disabled={submitting}
                    >
                      <option>Lahore</option>
                      <option>Karachi</option>
                      <option>Islamabad</option>
                      <option>Rawalpindi</option>
                      <option>Faisalabad</option>
                      <option>Multan</option>
                      <option>Peshawar</option>
                      <option>Other</option>
                    </select>
                  </div>
                </>
              )}

              <div className="field">
                <label htmlFor="fullName">
                  {isProjectOwner ? "Company Owner full name" : "Full name"}
                </label>
                <input
                  id="fullName"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Ali Raza"
                  required
                  disabled={submitting}
                />
              </div>

              <div className="field">
                <label htmlFor="grantLoginId">Login ID (unique)</label>
                <input
                  id="grantLoginId"
                  value={loginId}
                  onChange={(e) => setLoginId(e.target.value)}
                  placeholder="e.g. brightpath.owner"
                  autoComplete="off"
                  required
                  disabled={submitting}
                />
                <p className="field-hint">
                  Yeh ID sirf isi person ke liye hogi — duplicate ID allow nahi.
                </p>
              </div>

              <PasswordField
                id="grantPassword"
                label="Password for this ID"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min 8 chars, letter + number"
                autoComplete="new-password"
                required
                disabled={submitting}
              />

              {isManager && (
                <div className="field">
                  <span className="label-like">Departments</span>
                  <div className="chip-row" style={{ marginTop: "0.5rem" }}>
                    {DEPARTMENTS.map((dept) => {
                      const on = departments.includes(dept.id);
                      return (
                        <button
                          key={dept.id}
                          type="button"
                          className={`btn btn-sm ${on ? "btn-primary" : "btn-ghost dark"}`}
                          disabled={submitting}
                          onClick={() => toggleDept(dept.id)}
                        >
                          {on ? "✓ " : ""}
                          {dept.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {error && <p className="auth-error">{error}</p>}
              {success && <p className="auth-info">{success}</p>}

              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting
                  ? "Creating access…"
                  : isProjectOwner
                    ? "Create Company Owner login"
                    : isCompanyOwner
                      ? "Create Manager login"
                      : "Create Employee login"}
              </button>
            </form>
          </div>
        </div>
      )}

      {isProjectOwner && (
        <div className="panel" style={{ marginBottom: "1.25rem" }}>
          <div className="panel-head">
            <h2>Companies you granted</h2>
            <span className="badge badge-muted">{provisionedCompanies.length}</span>
          </div>
          <div className="panel-body list-stack">
            {provisionedCompanies.length === 0 && (
              <p className="muted">No companies yet. Create a Company Owner login above.</p>
            )}
            {provisionedCompanies.map(({ company: c, owner }) => (
              <div className="list-item" key={c.id} style={{ flexDirection: "column" }}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: "1rem",
                    width: "100%",
                    flexWrap: "wrap",
                    alignItems: "center",
                  }}
                >
                  <div>
                    <h3>{c.name}</h3>
                    <p>
                      {c.city}
                      {owner
                        ? ` · Owner ID: ${owner.loginId} · ${owner.fullName}`
                        : " · Owner pending"}
                    </p>
                  </div>
                  <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
                    <span className="badge badge-ok">Company Owner</span>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost dark"
                      disabled={busyId === c.id}
                      onClick={() => void onRevokeCompany(c.id, c.name)}
                    >
                      {busyId === c.id ? "Removing…" : "Remove access"}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {!isProjectOwner && (
        <div className="panel">
          <div className="panel-head">
            <h2>Team members</h2>
            <span className="badge badge-muted">{sorted.length} people</span>
          </div>
          <div className="panel-body list-stack">
            {sorted.map((member) => {
              const isSelf = member.authUserId === profile?.authUserId;
              const lockedRoles =
                member.role === "project_owner" ||
                (member.role === "owner" && profile?.role !== "project_owner");

              const canEditRole =
                !isSelf &&
                !lockedRoles &&
                ((canPromoteCompanyOwners &&
                  (member.role === "owner" ||
                    member.role === "manager" ||
                    member.role === "employee")) ||
                  (canPromoteManagers &&
                    profile?.role === "owner" &&
                    (member.role === "manager" || member.role === "employee")));

              const canEditDepartments =
                !isSelf &&
                member.role === "employee" &&
                (profile?.role === "owner" || profile?.role === "manager");

              const showRevoke = !isSelf && canRevokeMember(member.role);

              return (
                <div
                  className="list-item"
                  key={member.authUserId}
                  style={{ flexDirection: "column" }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: "1rem",
                      width: "100%",
                      flexWrap: "wrap",
                      alignItems: "center",
                    }}
                  >
                    <div>
                      <h3>
                        {member.fullName}
                        {isSelf ? " (you)" : ""}
                      </h3>
                      <p>
                        ID: {member.loginId} · {roleLabel(member.role)}
                      </p>
                    </div>
                    <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
                      <span
                        className={`badge ${
                          member.role === "owner"
                            ? "badge-ok"
                            : member.role === "manager"
                              ? "badge-warn"
                              : "badge-muted"
                        }`}
                      >
                        {roleLabel(member.role)}
                      </span>
                      {showRevoke && (
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost dark"
                          disabled={busyId === member.authUserId}
                          onClick={() =>
                            void onRevokeMember(member.authUserId, member.fullName)
                          }
                        >
                          {busyId === member.authUserId ? "Removing…" : "Remove access"}
                        </button>
                      )}
                    </div>
                  </div>

                  {canEditRole && (
                    <div className="field" style={{ width: "100%", marginTop: "0.75rem" }}>
                      <label htmlFor={`role-${member.authUserId}`}>Access level</label>
                      <select
                        id={`role-${member.authUserId}`}
                        value={member.role}
                        disabled={busyId === member.authUserId}
                        onChange={(e) =>
                          void onRoleChange(member.authUserId, e.target.value as Role)
                        }
                      >
                        <option value="employee">Employee</option>
                        <option value="manager">Manager</option>
                      </select>
                    </div>
                  )}

                  {canEditDepartments && (
                    <div style={{ width: "100%", marginTop: "0.75rem" }}>
                      <p className="muted" style={{ marginBottom: "0.5rem" }}>
                        Departments:
                      </p>
                      <div className="chip-row">
                        {DEPARTMENTS.map((dept) => {
                          const on = member.departments.includes(dept.id);
                          return (
                            <button
                              key={dept.id}
                              type="button"
                              className={`btn btn-sm ${on ? "btn-primary" : "btn-ghost dark"}`}
                              disabled={busyId === member.authUserId}
                              onClick={() =>
                                void toggleMemberDepartment(
                                  member.authUserId,
                                  member.departments,
                                  dept.id,
                                )
                              }
                            >
                              {on ? "✓ " : ""}
                              {dept.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="insights-banner">
        <div className="title">Access chain</div>
        <div className="insights-tips">
          <p>
            <strong>Project Owner</strong> sets company name + ID + password → Company Owner
            login.
          </p>
          <p>
            <strong>Company Owner</strong> sets ID + password → Manager login.
          </p>
          <p>
            <strong>Manager</strong> sets ID + password + departments → Employee login.
          </p>
          <p>
            Har level apni di hui access <strong>Remove access</strong> se wapas bhi le sakta hai.
          </p>
        </div>
      </div>
    </div>
  );
}
