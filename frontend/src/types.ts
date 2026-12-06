export type LeadScore = "Hot" | "Warm" | "Cold";
export type ApprovalStatus = "pending" | "approved" | "rejected";
export type Channel = "WhatsApp" | "Instagram" | "Messenger" | "Email";

export interface Lead {
  id: string;
  name: string;
  company: string;
  email: string;
  score: LeadScore;
  source: string;
  createdAt: string;
}

export interface ContentDraft {
  id: string;
  platform: "Instagram" | "Facebook" | "LinkedIn";
  caption: string;
  hashtags: string[];
  status: "draft" | "scheduled" | "published";
  scheduledFor?: string;
}

export interface Conversation {
  id: string;
  contact: string;
  channel: Channel;
  preview: string;
  unread: number;
  dealStage: string;
}

export interface Proposal {
  id: string;
  client: string;
  title: string;
  budget: string;
  status: "draft" | "awaiting_approval" | "sent";
  updatedAt: string;
}

export interface Meeting {
  id: string;
  title: string;
  date: string;
  duration: string;
  summary: string;
  actionItems: number;
  status: "processing" | "ready" | "approved";
}

export interface KnowledgeDoc {
  id: string;
  name: string;
  type: "PDF" | "DOCX";
  chunks: number;
  uploadedAt: string;
}

export interface ApprovalRequest {
  id: string;
  action: string;
  agent: string;
  department: "Marketing" | "Sales" | "Operations";
  preview: string;
  status: ApprovalStatus;
  createdAt: string;
}

export interface Connection {
  id: string;
  name: Channel;
  status: "connected" | "disconnected" | "error";
  account?: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  agent?: string;
  timestamp: string;
}
