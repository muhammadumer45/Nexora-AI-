// Demo data for the UI: sample leads, drafts, conversations, proposals,
// meetings, documents, approvals, connections, and a starter chat.
import type {
  ApprovalRequest,
  ChatMessage,
  Connection,
  ContentDraft,
  Conversation,
  KnowledgeDoc,
  Lead,
  Meeting,
  Proposal,
} from "../types";

// Sample leads for the Lead Generation page.
export const leads: Lead[] = [
  {
    id: "l1",
    name: "Ayesha Khan",
    company: "PixelCraft Studio · Lahore",
    email: "ayesha@pixelcraft.pk",
    score: "Hot",
    source: "Lead Generation Agent",
    createdAt: "2026-10-20",
  },
  {
    id: "l2",
    name: "Omar Farooq",
    company: "RetailNest · Karachi",
    email: "omar@retailnest.pk",
    score: "Warm",
    source: "Instagram",
    createdAt: "2026-10-19",
  },
  {
    id: "l3",
    name: "Sara Malik",
    company: "ConsultPro · Islamabad",
    email: "sara@consultpro.pk",
    score: "Cold",
    source: "Lead Generation Agent",
    createdAt: "2026-10-18",
  },
  {
    id: "l4",
    name: "Hassan Ali",
    company: "ShipFast Logistics · Faisalabad",
    email: "hassan@shipfast.pk",
    score: "Hot",
    source: "WhatsApp",
    createdAt: "2026-10-17",
  },
];

// Sample content drafts for the Content page.
export const drafts: ContentDraft[] = [
  {
    id: "c1",
    platform: "Instagram",
    caption:
      "Run Marketing, Sales, and Operations from one AI workspace — built for Pakistani SMBs. You approve every important action.",
    hashtags: ["#PakistanBusiness", "#SMBGrowth", "#NexoraAI", "#WhatsAppMarketing"],
    status: "draft",
  },
  {
    id: "c2",
    platform: "LinkedIn",
    caption:
      "Pakistani teams juggle WhatsApp, Instagram, email, and spreadsheets. Nexora AI connects them with human approval before anything is sent.",
    hashtags: ["#B2BPakistan", "#Automation", "#NexoraAI"],
    status: "scheduled",
    scheduledFor: "23 Oct 2026 · 10:00 PKT",
  },
  {
    id: "c3",
    platform: "Facebook",
    caption:
      "Case study: a Lahore agency cut proposal time by half using Nexora’s Proposal Agent (PKR pricing, local clients).",
    hashtags: ["#Lahore", "#Agencies", "#CaseStudy"],
    status: "published",
  },
];

// Sample inbox conversations.
export const conversations: Conversation[] = [
  {
    id: "cv1",
    contact: "Ayesha Khan · PixelCraft (Lahore)",
    channel: "WhatsApp",
    preview: "Can you share the revised campaign timeline?",
    unread: 2,
    dealStage: "Negotiation",
  },
  {
    id: "cv2",
    contact: "Omar Farooq · RetailNest (Karachi)",
    channel: "Instagram",
    preview: "Interested in the social content package.",
    unread: 0,
    dealStage: "Qualified",
  },
  {
    id: "cv3",
    contact: "Sara Malik · ConsultPro (Islamabad)",
    channel: "Email",
    preview: "Please send the proposal draft when ready.",
    unread: 1,
    dealStage: "Proposal",
  },
];

// Sample proposals for the Sales pages.
export const proposals: Proposal[] = [
  {
    id: "p1",
    client: "ConsultPro · Islamabad",
    title: "Q4 Digital Growth Retainer",
    budget: "PKR 450,000",
    status: "awaiting_approval",
    updatedAt: "2026-10-21",
  },
  {
    id: "p2",
    client: "RetailNest · Karachi",
    title: "Instagram Launch Sprint",
    budget: "PKR 180,000",
    status: "draft",
    updatedAt: "2026-10-20",
  },
  {
    id: "p3",
    client: "ShipFast Logistics · Faisalabad",
    title: "WhatsApp Inbox + CRM Pilot",
    budget: "PKR 320,000",
    status: "sent",
    updatedAt: "2026-10-15",
  },
];

// Sample meetings with summaries and action items.
export const meetings: Meeting[] = [
  {
    id: "m1",
    title: "ConsultPro kickoff (Zoom)",
    date: "21 Oct 2026",
    duration: "42 min",
    summary:
      "Agreed on deliverables, budget in PKR, and a 5 Nov go-live. Client wants weekly WhatsApp status updates.",
    actionItems: 4,
    status: "ready",
  },
  {
    id: "m2",
    title: "Internal ops standup",
    date: "20 Oct 2026",
    duration: "18 min",
    summary: "Prioritised document indexing and a same-day approval SLA for the team.",
    actionItems: 2,
    status: "approved",
  },
  {
    id: "m3",
    title: "RetailNest discovery call",
    date: "22 Oct 2026",
    duration: "—",
    summary: "Transcription in progress…",
    actionItems: 0,
    status: "processing",
  },
];

// Sample indexed documents for the Knowledge Base page.
export const knowledgeDocs: KnowledgeDoc[] = [
  {
    id: "k1",
    name: "Brand Voice Guidelines (PK).docx",
    type: "DOCX",
    chunks: 48,
    uploadedAt: "2026-10-10",
  },
  {
    id: "k2",
    name: "Service Rate Card 2026 (PKR).pdf",
    type: "PDF",
    chunks: 22,
    uploadedAt: "2026-10-12",
  },
  {
    id: "k3",
    name: "Client Onboarding Playbook.pdf",
    type: "PDF",
    chunks: 61,
    uploadedAt: "2026-10-18",
  },
];

// Sample approval requests awaiting a human decision.
export const approvals: ApprovalRequest[] = [
  {
    id: "a1",
    action: "Send proposal to ConsultPro",
    agent: "Proposal Agent",
    department: "Sales",
    preview:
      "Email sara@consultpro.pk with Q4 Digital Growth Retainer (PKR 450,000) and a short intro note.",
    status: "pending",
    createdAt: "21 Oct 2026 · 2:22 PM PKT",
  },
  {
    id: "a2",
    action: "Publish Instagram post",
    agent: "Campaign Scheduler",
    department: "Marketing",
    preview: "Scheduled for 23 Oct · 10:00 PKT · post about Pakistani SMBs and WhatsApp.",
    status: "pending",
    createdAt: "21 Oct 2026 · 11:05 AM PKT",
  },
  {
    id: "a3",
    action: "Create CRM tasks from meeting",
    agent: "Meeting Agent",
    department: "Operations",
    preview: "4 follow-up tasks from the ConsultPro kickoff call.",
    status: "approved",
    createdAt: "20 Oct 2026 · 4:40 PM PKT",
  },
];

// Sample connected channels (WhatsApp, Instagram, Messenger, Email).
export const connections: Connection[] = [
  { id: "n1", name: "WhatsApp", status: "connected", account: "+92 300 ••• 4821" },
  { id: "n2", name: "Instagram", status: "connected", account: "@nexora.pakistan" },
  { id: "n3", name: "Messenger", status: "disconnected" },
  { id: "n4", name: "Email", status: "connected", account: "hello@yourcompany.pk" },
];

// Opening message shown in the SuperAgent chat.
export const starterChat: ChatMessage[] = [
  {
    id: "cm1",
    role: "assistant",
    content:
      "Assalamu alaikum — I’m Nexora SuperAgent. Ask me to find leads in Lahore or Karachi, draft social posts, prepare a PKR proposal, summarise a meeting, or search your documents. I never send anything without your approval.",
    agent: "SuperAgent",
    timestamp: "Just now",
  },
];
