import { Link, Navigate } from "react-router-dom";
import { Brand } from "../components/Brand";
import { useAuth } from "../context/AuthContext";

export function Landing() {
  const { isAuthenticated, loading } = useAuth();

  if (loading) {
    return (
      <div className="auth-page">
        <p className="muted">Loading…</p>
      </div>
    );
  }

  if (isAuthenticated) {
    return <Navigate to="/app" replace />;
  }

  return (
    <div className="landing">
      <nav className="landing-nav">
        <Brand light />
        <div className="nav-actions">
          <Link to="/login" className="btn btn-ghost">
            Sign in
          </Link>
          <Link to="/register" className="btn btn-primary">
            Create free workspace
          </Link>
        </div>
      </nav>

      <section className="hero">
        <div className="hero-copy">
          <span className="hero-eyebrow">Built for Pakistani SMBs</span>
          <h1>Nexora AI</h1>
          <p>
            One simple workspace for Marketing, Sales, and Operations. AI agents help with
            WhatsApp leads, proposals in PKR, and meetings — you approve before anything
            is sent.
          </p>
          <div className="hero-ctas">
            <Link to="/register" className="btn btn-primary">
              Get started
            </Link>
            <Link to="/login" className="btn btn-ghost">
              Sign in
            </Link>
          </div>
        </div>

        <div className="hero-visual" aria-hidden>
          <div className="super-badge">SuperAgent · understands your request and picks the right agent</div>
          <div className="agent-row">
            <div className="agent-pill">
              <strong>Marketing</strong>
              <span>Leads · Content · Campaigns</span>
            </div>
            <div className="agent-pill">
              <strong>Sales</strong>
              <span>WhatsApp inbox · Proposals</span>
            </div>
            <div className="agent-pill">
              <strong>Operations</strong>
              <span>Meetings · Company documents</span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
