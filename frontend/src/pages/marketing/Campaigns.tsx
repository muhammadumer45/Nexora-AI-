import { drafts } from "../../data/mock";

export function Campaigns() {
  const queue = drafts.filter((d) => d.status !== "published");

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <div className="dept-tag">◎ Marketing</div>
          <p>
            Schedule posts for Instagram, Facebook, and LinkedIn. Times use Pakistan
            Standard Time (PKT). Publishing always needs your approval.
          </p>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head">
          <h2>Publish queue</h2>
          <span className="badge badge-warn">{queue.length} ready</span>
        </div>
        <table className="table">
          <thead>
            <tr>
              <th>Platform</th>
              <th>Preview</th>
              <th>Status</th>
              <th>When (PKT)</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {queue.map((item) => (
              <tr key={item.id}>
                <td>
                  <strong>{item.platform}</strong>
                </td>
                <td className="muted">{item.caption.slice(0, 70)}…</td>
                <td>
                  <span className="badge badge-warn">
                    {item.status === "scheduled" ? "Scheduled" : "Draft"}
                  </span>
                </td>
                <td className="muted">{item.scheduledFor ?? "Not set"}</td>
                <td>
                  <button type="button" className="btn btn-primary btn-sm">
                    Request publish
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
