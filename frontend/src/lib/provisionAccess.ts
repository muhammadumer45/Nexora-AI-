import { createAuthAccountKeepingSession } from "./provisionAccount";
import {
  attachProvisionedCompanyOwner,
  attachProvisionedEmployee,
  attachProvisionedManager,
} from "./rbacStore";
import type { CompanyRecord, Department, ProfileRecord } from "../types/rbac";

export async function provisionCompanyOwnerAccess(
  actor: ProfileRecord,
  input: {
    companyName: string;
    city: string;
    fullName: string;
    loginId: string;
    password: string;
  },
): Promise<{ company: CompanyRecord; profile: ProfileRecord }> {
  if (!input.companyName.trim()) {
    throw new Error("Company name is required.");
  }

  const account = await createAuthAccountKeepingSession({
    loginId: input.loginId,
    password: input.password,
    fullName: input.fullName,
  });

  return attachProvisionedCompanyOwner(actor, {
    authUserId: account.authUserId,
    loginId: account.loginId,
    fullName: input.fullName,
    companyName: input.companyName,
    city: input.city || "Lahore",
  });
}

export async function provisionManagerAccess(
  actor: ProfileRecord,
  input: { fullName: string; loginId: string; password: string },
): Promise<ProfileRecord> {
  const account = await createAuthAccountKeepingSession({
    loginId: input.loginId,
    password: input.password,
    fullName: input.fullName,
  });

  return attachProvisionedManager(actor, {
    authUserId: account.authUserId,
    loginId: account.loginId,
    fullName: input.fullName,
  });
}

export async function provisionEmployeeAccess(
  actor: ProfileRecord,
  input: {
    fullName: string;
    loginId: string;
    password: string;
    departments: Department[];
  },
): Promise<ProfileRecord> {
  const account = await createAuthAccountKeepingSession({
    loginId: input.loginId,
    password: input.password,
    fullName: input.fullName,
  });

  return attachProvisionedEmployee(actor, {
    authUserId: account.authUserId,
    loginId: account.loginId,
    fullName: input.fullName,
    departments: input.departments,
  });
}
