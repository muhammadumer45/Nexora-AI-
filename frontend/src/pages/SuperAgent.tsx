import { useState } from "react";
import type { FormEvent } from "react";
import { starterChat } from "../data/mock";
import type { ChatMessage } from "../types";

const hints = [
  {
    title: "Find leads in Lahore",
    prompt: "Find digital agencies in Lahore with websites and score them Hot, Warm, or Cold.",
  },
  {
    title: "Write an Instagram post",
    prompt: "Write an Instagram post for Pakistani SMBs about WhatsApp sales, with hashtags.",
  },
  {
    title: "Create a PKR proposal",
    prompt: "Create a proposal for ConsultPro in Islamabad: digital growth retainer, PKR 450,000, 8 weeks.",
  },
  {
    title: "Ask company documents",
    prompt: "According to our onboarding playbook, how long does client onboarding take?",
  },
];

function replyFor(prompt: string): ChatMessage {
  const lower = prompt.toLowerCase();
  let content: string;
  let agent = "SuperAgent";

  if (lower.includes("lead") || lower.includes("lahore") || lower.includes("karachi")) {
    agent = "Lead Generation Agent";
    content =
      "Sent to Marketing → Lead Generation. I found matching businesses in Pakistan and scored them Hot / Warm / Cold. Open Lead Generation to review before saving to CRM.";
  } else if (lower.includes("instagram") || lower.includes("post") || lower.includes("content") || lower.includes("whatsapp sales")) {
    agent = "Content Generation Agent";
    content =
      "Sent to Marketing → Content. A draft caption and hashtags are ready. Publishing still needs your approval in Campaigns.";
  } else if (lower.includes("proposal") || lower.includes("pkr")) {
    agent = "Proposal Agent";
    content =
      "Sent to Sales → Proposal Agent. I captured the client, scope, and PKR budget. A DOCX draft is ready — it will not be emailed until you approve.";
  } else if (lower.includes("knowledge") || lower.includes("playbook") || lower.includes("onboarding") || lower.includes("document")) {
    agent = "Knowledge Agent";
    content =
      "Sent to Operations → Knowledge. Based on Client Onboarding Playbook.pdf (§2) and Service Rate Card 2026 (PKR).pdf: standard onboarding is 10 business days (kickoff → access setup → first campaign review).";
  } else if (lower.includes("meeting")) {
    agent = "Meeting Agent";
    content =
      "Sent to Operations → Meeting Agent. Upload your call recording to get a transcript, summary, and tasks. Tasks are added only after you approve.";
  } else {
    content =
      "I can help with leads, social posts, PKR proposals, meeting summaries, or questions from your documents. Try one of the suggestions on the right.";
  }

  return {
    id: `a-${Date.now()}`,
    role: "assistant",
    content,
    agent,
    timestamp: "Just now",
  };
}

export function SuperAgent() {
  const [messages, setMessages] = useState<ChatMessage[]>(starterChat);
  const [input, setInput] = useState("");

  function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: trimmed,
      timestamp: "Just now",
    };

    setMessages((prev) => [...prev, userMsg, replyFor(trimmed)]);
    setInput("");
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    send(input);
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <p>
            Tell SuperAgent what you need in simple English. It picks the right agent.
            Nothing important is sent without your approval.
          </p>
        </div>
      </div>

      <div className="chat-layout">
        <div className="chat-panel">
          <div className="chat-messages">
            {messages.map((m) => (
              <div key={m.id} className={`bubble ${m.role}`}>
                <div className="meta">
                  {m.role === "user" ? "You" : m.agent ?? "Assistant"} · {m.timestamp}
                </div>
                {m.content}
              </div>
            ))}
          </div>
          <form className="chat-compose" onSubmit={onSubmit}>
            <textarea
              className="chat-input"
              rows={2}
              placeholder="Example: Find agencies in Karachi…"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send(input);
                }
              }}
            />
            <button type="submit" className="btn btn-primary">
              Send
            </button>
          </form>
        </div>

        <div className="side-hints">
          <p className="muted" style={{ padding: "0 0.25rem" }}>
            Quick prompts
          </p>
          {hints.map((h) => (
            <button
              key={h.title}
              type="button"
              className="hint-card"
              onClick={() => send(h.prompt)}
            >
              <strong>{h.title}</strong>
              <span>{h.prompt}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
