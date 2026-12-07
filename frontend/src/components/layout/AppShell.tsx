// App shell: sidebar navigation, top bar, and the page outlet.
// The nav is filtered to the pages the current role may access.
import { useMemo, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useAuthorization } from "../../context/AuthorizationContext";
import { roleLabel } from "../../types/rbac";
import { Brand } from "../Brand";

// Sidebar sections and links, grouped by department.
const nav = [
  {
    label: "Workspace",
    items: [
      { to: "/app", end: true, text: "Dashboard", ico: "◆" },
      { to: "/app/superagent", text: "SuperAgent", ico: "✦" },
      { to: "/app/approvals", text: "Approvals", ico: "✓" },
    ],
  },
  {
    label: "Marketing",
    items: [
      { to: "/app/leads", text: "Lead Generation", ico: "◎" },
      { to: "/app/content", text: "Content", ico: "✎" },
      { to: "/app/campaigns", text: "Campaigns", ico: "◷" },
    ],
  },
  {
    label: "Sales",
    items: [
      { to: "/app/inbox", text: "Sales Inbox", ico: "✉" },
      { to: "/app/proposals", text: "Proposals", ico: "▤" },
    ],
  },
  {
    label: "Operations",
    items: [
      { to: "/app/meetings", text: "Meetings", ico: "◉" },
      { to: "/app/knowledge", text: "Knowledge Base", ico: "▣" },
    ],
  },
  {
    label: "Admin",
    items: [
      { to: "/app/team", text: "Team access", ico: "👥" },
      { to: "/app/connections", text: "Connections", ico: "⚭" },
      { to: "/app/settings", text: "Settings", ico: "⚙" },
    ],
  },
];

// Page title and subtitle shown in the top bar for each route.
const titles: Record<string, { title: string; sub?: string }> = {
  "/app": { title: "Dashboard", sub: "Your Pakistan AI workspace" },
  "/app/superagent": { title: "SuperAgent", sub: "Ask in plain English" },
  "/app/approvals": { title: "Approvals", sub: "Review before anything is sent" },
  "/app/leads": { title: "Lead Generation", sub: "Find and score local businesses" },
  "/app/content": { title: "Content", sub: "Draft posts for review" },
  "/app/campaigns": { title: "Campaigns", sub: "Schedule in Pakistan time (PKT)" },
  "/app/inbox": { title: "Sales Inbox", sub: "WhatsApp, Instagram & email" },
  "/app/proposals": { title: "Proposals", sub: "Create proposals in PKR" },
  "/app/meetings": { title: "Meetings", sub: "Transcripts, summaries & tasks" },
  "/app/knowledge": { title: "Knowledge", sub: "Ask your company documents" },
  "/app/connections": { title: "Connections", sub: "Link WhatsApp and other channels" },
  "/app/settings": { title: "Settings", sub: "Company, timezone & preferences" },
  "/app/team": {
    title: "Team access",
    sub: "Project Owner → Company Owner → Manager → Employee",
  },
};

// Layout for every /app page: sidebar + top bar + routed page.
export function AppShell() {
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { user, userId, signOut } = useAuth();
  const { canAccess, canManageTeam, role, company, profile } = useAuthorization();
  const meta = titles[pathname] ?? { title: "Nexora AI" };
  const displayName =
    profile?.fullName ||
    (user?.user_metadata?.full_name as string | undefined) ||
    company?.name ||
    "Workspace";
  const shortName = displayName.split(" ")[0];
  const initial = displayName.trim().charAt(0).toUpperCase() || "N";
  const shownId = userId || "—";
  const hidePageTitle = pathname === "/app";

  // Hide nav sections the user has no access to.
  const filteredNav = useMemo(
    () =>
      nav
        .map((section) => ({
          ...section,
          items: section.items.filter((item) => canAccess(item.to)),
        }))
        .filter((section) => section.items.length > 0),
    [canAccess],
  );

  // Sign out and return to the login page.
  async function handleSignOut() {
    setSigningOut(true);
    try {
      await signOut();
      navigate("/login", { replace: true });
    } catch {
      setSigningOut(false);
    }
  }

  return (
    <div className="app-shell">
      <div
        className={`overlay${open ? " show" : ""}`}
        onClick={() => setOpen(false)}
        aria-hidden={!open}
      />
      <aside className={`sidebar${open ? " open" : ""}`}>
        <div className="sidebar-brand">
          <Brand to="/app" light />
        </div>
        {filteredNav.map((section) => (
          <div className="nav-section" key={section.label}>
            <div className="nav-label">{section.label}</div>
            {section.items.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}
                onClick={() => setOpen(false)}
              >
                <span className="nav-ico" aria-hidden>
                  {item.ico}
                </span>
                {item.text}
              </NavLink>
            ))}
          </div>
        ))}

        <div className="sidebar-card">
          <strong>{company?.name ?? "Your company"}</strong>
          <p>
            {role ? roleLabel(role) : "Member"}
            {company?.joinCode ? ` · Code ${company.joinCode}` : ""}
          </p>
          {canManageTeam && (
            <NavLink
              to="/app/team"
              className="btn btn-primary btn-sm"
              onClick={() => setOpen(false)}
            >
              Manage access
            </NavLink>
          )}
          <div className="sidebar-user">
            <div className="avatar">{initial}</div>
            <div className="meta">
              <strong>{displayName}</strong>
              <span>ID: {shownId}</span>
            </div>
          </div>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
            <button type="button" className="menu-btn" onClick={() => setOpen(true)}>
              Menu
            </button>
            {!hidePageTitle && (
              <div>
                <h1>{meta.title}</h1>
                {meta.sub && <div className="topbar-sub">{meta.sub}</div>}
              </div>
            )}
            {hidePageTitle && (
              <div>
                <h1>Nexora AI</h1>
                <div className="topbar-sub">
                  {company?.name ?? "Workspace"} · {role ? roleLabel(role) : "Member"}
                </div>
              </div>
            )}
          </div>
          <div className="topbar-actions">
            {canAccess("/app/approvals") && (
              <NavLink to="/app/approvals" className="notif-pill">
                Approvals
              </NavLink>
            )}
            <div className="topbar-profile">
              <div className="avatar">{initial}</div>
              <span>{shortName}</span>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleSignOut}
              disabled={signingOut}
            >
              {signingOut ? "…" : "Sign out"}
            </button>
          </div>
        </header>
        <Outlet />
      </div>
    </div>
  );
}
