import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { approvals, leads, meetings } from "../data/mock";

const stats = [
  { label: "Hot leads", value: "12", hint: "↑ 3 this week", ico: "◎", tone: "" },
  { label: "Waiting for you", value: "2", hint: "Approvals pending", ico: "✓", tone: "amber" },
  { label: "Open chats", value: "18", hint: "WhatsApp & email", ico: "✉", tone: "coral" },
  { label: "Docs indexed", value: "3", hint: "Ready for Q&A", ico: "▣", tone: "mint" },
];

export function Dashboard() {
  const { user } = useAuth();
  const pending = approvals.filter((a) => a.status === "pending");
  const name =
    (user?.user_metadata?.full_name as string | undefined)?.split(" ")[0] ||
    (user?.user_metadata?.company as string | undefined)?.split("·")[0]?.trim() ||
    "there";

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h2 style={{ fontSize: "1.55rem" }}>Welcome back, {name} 👋</h2>
          <p>
            Your Pakistan workspace — leads, WhatsApp chats, PKR proposals, and meetings in
            one place. You approve before anything is sent.
          </p>
        </div>
        <Link to="/app/proposals" className="btn btn-primary">
          + New proposal
        </Link>
      </div>

      <div className="stats-grid">
        {stats.map((s) => (
          <div className="stat-card" key={s.label}>
            <div className={`stat-ico ${s.tone}`}>{s.ico}</div>
            <div className="label">{s.label}</div>
            <div className="value">{s.value}</div>
            <div className="hint">{s.hint}</div>
          </div>
        ))}
      </div>

      <div className="dash-actions">
        <div className="feature-card">
          <div className="badge-row">
            <span className="badge badge-ok">Ready</span>
            <span className="badge badge-muted">Meeting Agent</span>
          </div>
          <h3 style={{ fontSize: "1.15rem" }}>Latest meeting summary</h3>
          <p className="muted">
            {meetings[0]?.title} — summary and tasks are ready. Approve to add them to your
            CRM.
          </p>
          <div className="feature-visual" aria-hidden>
            <span style={{ height: "45%" }} />
            <span style={{ height: "70%" }} />
            <span style={{ height: "35%" }} />
            <span style={{ height: "85%" }} />
            <span style={{ height: "55%" }} />
            <span style={{ height: "65%" }} />
            <span style={{ height: "40%" }} />
            <span style={{ height: "75%" }} />
          </div>
          <Link to="/app/meetings" className="btn btn-ghost dark btn-sm">
            Open meetings
          </Link>
        </div>

        <div className="action-card violet">
          <div className="action-illu">✦</div>
          <div>
            <h3>Ask SuperAgent</h3>
            <p>Type what you need in plain English. We route it to the right agent.</p>
          </div>
          <Link to="/app/superagent" className="btn btn-primary">
            Start chat
          </Link>
        </div>

        <div className="action-card mint">
          <div className="action-illu">◎</div>
          <div>
            <h3>Find leads</h3>
            <p>Search businesses in Lahore, Karachi, Islamabad, and more.</p>
          </div>
          <Link to="/app/leads" className="btn btn-mint">
            Generate leads
          </Link>
        </div>
      </div>

      <div className="grid-2">
        <div className="panel">
          <div className="panel-head">
            <h2>Recent leads</h2>
            <Link to="/app/leads" className="btn btn-ghost dark btn-sm">
              View all
            </Link>
          </div>
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Company</th>
                <th>Score</th>
                <th>Source</th>
              </tr>
            </thead>
            <tbody>
              {leads.slice(0, 5).map((lead) => (
                <tr key={lead.id}>
                  <td>
                    <strong>{lead.name}</strong>
                  </td>
                  <td className="muted">{lead.company}</td>
                  <td>
                    <span className={`badge badge-${lead.score.toLowerCase()}`}>
                      {lead.score}
                    </span>
                  </td>
                  <td className="muted">{lead.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="insight-side">
          <div className="panel">
            <div className="panel-head">
              <h2>Needs your approval</h2>
              <Link to="/app/approvals" className="btn btn-ghost dark btn-sm">
                Open
              </Link>
            </div>
            <div className="panel-body list-stack">
              {pending.map((item) => (
                <div className="list-item" key={item.id}>
                  <div>
                    <h3>{item.action}</h3>
                    <p>
                      {item.agent} · {item.department}
                    </p>
                  </div>
                  <span className="badge badge-warn">Pending</span>
                </div>
              ))}
            </div>
          </div>

          <div className="insight-metric">
            <div className="ico">PKR</div>
            <div>
              <strong>Local pricing</strong>
              <span>Proposals and budgets in Pakistani Rupees</span>
            </div>
          </div>
          <div className="insight-metric">
            <div className="ico mint">WA</div>
            <div>
              <strong>WhatsApp first</strong>
              <span>Built for how Pakistani clients actually chat</span>
            </div>
          </div>
          <div className="insight-metric">
            <div className="ico amber">2</div>
            <div>
              <strong>Actions waiting</strong>
              <span>Nothing sends until you say yes</span>
            </div>
          </div>
        </div>
      </div>

      <div className="insights-banner">
        <div className="title">✦ Quick tips</div>
        <div className="insights-tips">
          <p>
            <strong>2 hot leads</strong> are ready — review them before adding to CRM.
          </p>
          <p>
            ConsultPro proposal (<strong>PKR 450,000</strong>) is waiting for approval.
          </p>
          <p>
            Upload company PDFs in <strong>Knowledge</strong> for accurate answers.
          </p>
        </div>
      </div>

      <div className="secure-bar">
        🛡 Your company data stays private · Timezone: Asia/Karachi (PKT)
      </div>
    </div>
  );
}
