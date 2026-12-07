// App routes: public landing + login/register for guests, and the /app
// workspace behind auth, department access, and the app shell.
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "./components/layout/AppShell";
import { DepartmentRoute } from "./components/DepartmentRoute";
import { GuestRoute } from "./components/GuestRoute";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { AuthProvider } from "./context/AuthContext";
import { AuthorizationProvider } from "./context/AuthorizationContext";
import { Approvals } from "./pages/Approvals";
import { Connections } from "./pages/Connections";
import { Dashboard } from "./pages/Dashboard";
import { Landing } from "./pages/Landing";
import { Login } from "./pages/Login";
import { Campaigns } from "./pages/marketing/Campaigns";
import { Content } from "./pages/marketing/Content";
import { Leads } from "./pages/marketing/Leads";
import { Knowledge } from "./pages/operations/Knowledge";
import { Meetings } from "./pages/operations/Meetings";
import { Register } from "./pages/Register";
import { Inbox } from "./pages/sales/Inbox";
import { Proposals } from "./pages/sales/Proposals";
import { Settings } from "./pages/Settings";
import { SuperAgent } from "./pages/SuperAgent";
import { Team } from "./pages/Team";

// Route tree: guest pages, then the protected /app workspace with its pages.
export default function App() {
  return (
    <AuthProvider>
      <AuthorizationProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<Landing />} />

            {/* Login and register are for signed-out visitors only. */}
            <Route element={<GuestRoute />}>
              <Route path="/login" element={<Login />} />
              <Route path="/register" element={<Register />} />
            </Route>

            {/* Everything under /app needs a session, a company profile, and department access. */}
            <Route path="/app" element={<ProtectedRoute />}>
              <Route element={<DepartmentRoute />}>
                <Route element={<AppShell />}>
                  <Route index element={<Dashboard />} />
                  <Route path="superagent" element={<SuperAgent />} />
                  <Route path="approvals" element={<Approvals />} />
                  <Route path="leads" element={<Leads />} />
                  <Route path="content" element={<Content />} />
                  <Route path="campaigns" element={<Campaigns />} />
                  <Route path="inbox" element={<Inbox />} />
                  <Route path="proposals" element={<Proposals />} />
                  <Route path="meetings" element={<Meetings />} />
                  <Route path="knowledge" element={<Knowledge />} />
                  <Route path="connections" element={<Connections />} />
                  <Route path="settings" element={<Settings />} />
                  <Route path="team" element={<Team />} />
                </Route>
              </Route>
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthorizationProvider>
    </AuthProvider>
  );
}
