import type { Department, Role } from "../types/rbac";
import { ALL_DEPARTMENTS } from "../types/rbac";

/** Route → required department (null = any signed-in user with basic access). */
export const ROUTE_DEPARTMENT: Record<string, Department | "admin" | "team" | null> = {
  "/app": null,
  "/app/superagent": null,
  "/app/approvals": null,
  "/app/leads": "marketing",
  "/app/content": "marketing",
  "/app/campaigns": "marketing",
  "/app/inbox": "sales",
  "/app/proposals": "sales",
  "/app/meetings": "operations",
  "/app/knowledge": "operations",
  "/app/connections": "admin",
  "/app/settings": "admin",
  "/app/team": "team",
};

export function isLeadershipRole(role: Role): boolean {
  return role === "project_owner" || role === "owner" || role === "manager";
}

export function effectiveDepartments(role: Role, departments: Department[]): Department[] {
  if (isLeadershipRole(role)) return [...ALL_DEPARTMENTS];
  return departments;
}

export function canAccessAdmin(role: Role): boolean {
  return isLeadershipRole(role);
}

export function canManageTeam(role: Role): boolean {
  return isLeadershipRole(role);
}

/** Project Owner can grant Company Owner access. */
export function canPromoteCompanyOwners(role: Role): boolean {
  return role === "project_owner";
}

/** Company Owner can grant Manager access. */
export function canPromoteManagers(role: Role): boolean {
  return role === "project_owner" || role === "owner";
}

export function canAccessPath(
  pathname: string,
  role: Role,
  departments: Department[],
): boolean {
  const key = Object.keys(ROUTE_DEPARTMENT)
    .sort((a, b) => b.length - a.length)
    .find((route) => pathname === route || (route !== "/app" && pathname.startsWith(`${route}/`)));

  const requirement = key ? ROUTE_DEPARTMENT[key] : null;

  if (requirement === null || requirement === undefined) {
    if (pathname === "/app" || pathname === "/app/") return true;
    if (isLeadershipRole(role)) return true;
    return effectiveDepartments(role, departments).length > 0;
  }

  if (requirement === "admin") return canAccessAdmin(role);
  if (requirement === "team") return canManageTeam(role);

  const allowed = effectiveDepartments(role, departments);
  return allowed.includes(requirement);
}

export function firstAllowedPath(role: Role, departments: Department[]): string {
  const candidates = [
    "/app",
    "/app/superagent",
    "/app/leads",
    "/app/inbox",
    "/app/meetings",
    "/app/approvals",
  ];
  for (const path of candidates) {
    if (canAccessPath(path, role, departments)) return path;
  }
  return "/app";
}
