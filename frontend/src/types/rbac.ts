export type Role = "project_owner" | "owner" | "manager" | "employee";

export type Department = "marketing" | "sales" | "operations";

export const DEPARTMENTS: { id: Department; label: string; description: string }[] = [
  {
    id: "marketing",
    label: "Marketing",
    description: "Leads, content, and campaigns",
  },
  {
    id: "sales",
    label: "Sales",
    description: "Inbox and proposals",
  },
  {
    id: "operations",
    label: "Operations",
    description: "Meetings and knowledge base",
  },
];

export const ALL_DEPARTMENTS: Department[] = ["marketing", "sales", "operations"];

export interface CompanyRecord {
  id: string;
  name: string;
  city: string;
  joinCode: string;
  ownerUserId: string;
  projectOwnerId?: string;
  createdAt: string;
}

export interface ProfileRecord {
  id: string;
  authUserId: string;
  loginId: string;
  fullName: string;
  companyId: string;
  role: Role;
  departments: Department[];
  createdAt: string;
}

export function roleLabel(role: Role): string {
  switch (role) {
    case "project_owner":
      return "Project Owner";
    case "owner":
      return "Company Owner";
    case "manager":
      return "Manager";
    case "employee":
      return "Employee";
    default: {
      const _exhaustive: never = role;
      return _exhaustive;
    }
  }
}

export function parseRole(raw: unknown): Role {
  if (raw === "project_owner" || raw === "owner" || raw === "manager" || raw === "employee") {
    return raw;
  }
  return "employee";
}
