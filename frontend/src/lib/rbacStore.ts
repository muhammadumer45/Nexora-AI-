import { supabase } from "./supabase";
import { normalizeUserId } from "./userId";
import type { CompanyRecord, Department, ProfileRecord, Role } from "../types/rbac";
import { ALL_DEPARTMENTS, parseRole } from "../types/rbac";

export const LOGIN_ID_TAKEN_MESSAGE =
  "This ID is already taken. Choose a different unique ID.";

const STORAGE_KEY = "nexora_rbac_v1";

interface RbacStore {
  companies: CompanyRecord[];
  profiles: ProfileRecord[];
}

function emptyStore(): RbacStore {
  return { companies: [], profiles: [] };
}

function readStore(): RbacStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyStore();
    return JSON.parse(raw) as RbacStore;
  } catch {
    return emptyStore();
  }
}

function writeStore(store: RbacStore) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
}

function makeJoinCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i += 1) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

function uid(): string {
  return crypto.randomUUID();
}

/** One probe per half minute. A missing table must not be rechecked on every RBAC call. */
let readyCache: { value: boolean; at: number } | null = null;
const READY_TTL_MS = 30_000;

/** Try Supabase tables; fall back to localStorage for demo/FYP. */
async function supabaseReady(): Promise<boolean> {
  if (readyCache && Date.now() - readyCache.at < READY_TTL_MS) {
    return readyCache.value;
  }
  const { error } = await supabase.from("profiles").select("id").limit(1);
  const value = !error;
  readyCache = { value, at: Date.now() };
  return value;
}

function loginIdsMatch(a: string, b: string): boolean {
  return normalizeUserId(a) === normalizeUserId(b);
}

/** True if another person already uses this login ID. */
export async function isLoginIdTaken(
  rawLoginId: string,
  exceptAuthUserId?: string,
): Promise<boolean> {
  const id = normalizeUserId(rawLoginId);
  if (!id) return false;

  if (await supabaseReady()) {
    const { data, error } = await supabase.rpc("is_login_id_taken", {
      p_login_id: id,
    });
    if (!error) {
      if (!data) return false;
      // RPC is global; allow the same user updating their own profile.
      if (exceptAuthUserId) {
        const { data: mine } = await supabase
          .from("profiles")
          .select("id")
          .eq("id", exceptAuthUserId)
          .eq("login_id", id)
          .maybeSingle();
        if (mine) return false;
      }
      return Boolean(data);
    }
    // Fallback if RPC not deployed yet: probe insert uniqueness via select.
    const { data: rows } = await supabase
      .from("profiles")
      .select("id, login_id")
      .ilike("login_id", id)
      .limit(5);
    if (rows?.length) {
      return rows.some(
        (row) =>
          loginIdsMatch(String(row.login_id), id) &&
          row.id !== exceptAuthUserId,
      );
    }
  }

  const store = readStore();
  return store.profiles.some(
    (p) =>
      loginIdsMatch(p.loginId, id) &&
      (!exceptAuthUserId || p.authUserId !== exceptAuthUserId),
  );
}

export async function assertLoginIdAvailable(
  rawLoginId: string,
  exceptAuthUserId?: string,
): Promise<string> {
  const id = normalizeUserId(rawLoginId);
  if (!id) throw new Error("Please enter a valid ID.");
  if (await isLoginIdTaken(id, exceptAuthUserId)) {
    throw new Error(LOGIN_ID_TAKEN_MESSAGE);
  }
  return id;
}

function uniqueConstraintError(err: unknown): boolean {
  const msg =
    err && typeof err === "object" && "message" in err
      ? String((err as { message: string }).message).toLowerCase()
      : err instanceof Error
        ? err.message.toLowerCase()
        : "";
  const code =
    err && typeof err === "object" && "code" in err
      ? String((err as { code: string }).code)
      : "";
  return (
    code === "23505" ||
    msg.includes("profiles_login_id_unique") ||
    msg.includes("duplicate key") ||
    msg.includes("unique constraint")
  );
}

export async function createCompanyAsOwner(input: {
  authUserId: string;
  loginId: string;
  fullName: string;
  companyName: string;
  city: string;
  joinCode?: string;
  role?: "project_owner" | "owner";
}): Promise<{ company: CompanyRecord; profile: ProfileRecord }> {
  const joinCode = (input.joinCode ?? makeJoinCode()).toUpperCase();
  const loginId = await assertLoginIdAvailable(input.loginId, input.authUserId);
  const role: Role = input.role ?? "owner";

  if (await supabaseReady()) {
    const { data: company, error: companyError } = await supabase
      .from("companies")
      .insert({
        name: input.companyName,
        city: input.city,
        join_code: joinCode,
        owner_id: input.authUserId,
      })
      .select("*")
      .single();

    if (companyError) throw companyError;

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .insert({
        id: input.authUserId,
        login_id: loginId,
        full_name: input.fullName,
        company_id: company.id,
        role,
        departments: ALL_DEPARTMENTS,
      })
      .select("*")
      .single();

    if (profileError) {
      if (uniqueConstraintError(profileError)) throw new Error(LOGIN_ID_TAKEN_MESSAGE);
      throw profileError;
    }

    return {
      company: mapCompany(company),
      profile: mapProfile(profile),
    };
  }

  const store = readStore();
  const company: CompanyRecord = {
    id: uid(),
    name: input.companyName,
    city: input.city,
    joinCode,
    ownerUserId: input.authUserId,
    createdAt: new Date().toISOString(),
  };
  const profile: ProfileRecord = {
    id: uid(),
    authUserId: input.authUserId,
    loginId,
    fullName: input.fullName,
    companyId: company.id,
    role,
    departments: [...ALL_DEPARTMENTS],
    createdAt: new Date().toISOString(),
  };
  store.companies.push(company);
  store.profiles.push(profile);
  writeStore(store);
  return { company, profile };
}

export async function joinCompanyAsEmployee(input: {
  authUserId: string;
  loginId: string;
  fullName: string;
  joinCode: string;
}): Promise<{ company: CompanyRecord; profile: ProfileRecord }> {
  const code = input.joinCode.trim().toUpperCase();
  const loginId = await assertLoginIdAvailable(input.loginId, input.authUserId);

  if (await supabaseReady()) {
    const { data: companies, error: companyError } = await supabase.rpc(
      "get_company_by_join_code",
      { p_code: code },
    );

    if (companyError) throw companyError;
    const company = Array.isArray(companies) ? companies[0] : companies;
    if (!company) throw new Error("Invalid company code. Ask your owner for the join code.");

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .insert({
        id: input.authUserId,
        login_id: loginId,
        full_name: input.fullName,
        company_id: company.id,
        role: "employee",
        departments: [],
      })
      .select("*")
      .single();

    if (profileError) {
      if (uniqueConstraintError(profileError)) throw new Error(LOGIN_ID_TAKEN_MESSAGE);
      throw profileError;
    }

    return {
      company: mapCompany(company as Record<string, unknown>),
      profile: mapProfile(profile),
    };
  }

  const store = readStore();
  const company = store.companies.find((c) => c.joinCode === code);
  if (!company) throw new Error("Invalid company code. Ask your owner for the join code.");

  if (store.profiles.some((p) => p.authUserId === input.authUserId)) {
    throw new Error("This account already belongs to a company.");
  }

  const profile: ProfileRecord = {
    id: uid(),
    authUserId: input.authUserId,
    loginId,
    fullName: input.fullName,
    companyId: company.id,
    role: "employee",
    departments: [],
    createdAt: new Date().toISOString(),
  };
  store.profiles.push(profile);
  writeStore(store);
  return { company, profile };
}

/** Local company + profile when Supabase tables are missing or the remote write fails. */
export function ensureLocalWorkspace(input: {
  authUserId: string;
  loginId: string;
  fullName: string;
  companyName: string;
  city: string;
  joinCode?: string;
  role?: "project_owner" | "owner";
}): { company: CompanyRecord; profile: ProfileRecord } {
  const loginId = normalizeUserId(input.loginId);
  const role: Role = input.role ?? "owner";
  const store = readStore();
  const existingProfile = store.profiles.find(
    (p) => p.authUserId === input.authUserId || loginIdsMatch(p.loginId, loginId),
  );
  let company = existingProfile
    ? store.companies.find((c) => c.id === existingProfile.companyId)
    : undefined;
  if (!company && input.joinCode) {
    company = store.companies.find(
      (c) => c.joinCode.toUpperCase() === input.joinCode?.toUpperCase(),
    );
  }

  if (!company) {
    company = {
      id: uid(),
      name: input.companyName,
      city: input.city,
      joinCode: (input.joinCode ?? makeJoinCode()).toUpperCase(),
      ownerUserId: input.authUserId,
      createdAt: new Date().toISOString(),
    };
    store.companies.push(company);
  } else {
    company = {
      ...company,
      name: input.companyName || company.name,
      city: input.city || company.city,
      ownerUserId: input.authUserId,
      joinCode: company.joinCode || (input.joinCode ?? makeJoinCode()).toUpperCase(),
    };
    const companyIndex = store.companies.findIndex((c) => c.id === company?.id);
    if (companyIndex >= 0) store.companies[companyIndex] = company;
  }

  const profile: ProfileRecord = existingProfile
    ? {
        ...existingProfile,
        authUserId: input.authUserId,
        loginId,
        fullName: input.fullName || existingProfile.fullName,
        companyId: company.id,
        role,
        departments: [...ALL_DEPARTMENTS],
      }
    : {
        id: uid(),
        authUserId: input.authUserId,
        loginId,
        fullName: input.fullName,
        companyId: company.id,
        role,
        departments: [...ALL_DEPARTMENTS],
        createdAt: new Date().toISOString(),
      };

  const profileIndex = store.profiles.findIndex((p) => p.id === profile.id);
  if (profileIndex >= 0) store.profiles[profileIndex] = profile;
  else store.profiles.push(profile);

  try {
    writeStore(store);
  } catch {
    // Keep the in-memory workspace even if this browser blocks storage.
  }
  return { company, profile };
}

/** Ensure founder login (23F-0717) is always Project Owner in Supabase / local store. */
export async function ensureFounderOwnerAccess(input: {
  authUserId: string;
  loginId: string;
  fullName: string;
  companyName: string;
  city: string;
  joinCode: string;
}): Promise<{ company: CompanyRecord; profile: ProfileRecord }> {
  try {
    return await provisionFounderOwnerAccess(input);
  } catch {
    return ensureLocalWorkspace({ ...input, role: "project_owner" });
  }
}

async function provisionFounderOwnerAccess(input: {
  authUserId: string;
  loginId: string;
  fullName: string;
  companyName: string;
  city: string;
  joinCode: string;
}): Promise<{ company: CompanyRecord; profile: ProfileRecord }> {
  if (!(await supabaseReady())) {
    return ensureLocalWorkspace({ ...input, role: "project_owner" });
  }

  const existing = await loadProfileForUser(input.authUserId);
  const founderLoginId = normalizeUserId(input.loginId);

  if (existing) {
    if (existing.profile.role === "project_owner") {
      return existing;
    }

    // Promote founder to Project Owner + full departments.
    if (await supabaseReady()) {
      await supabase
        .from("companies")
        .update({ owner_id: input.authUserId, name: input.companyName, city: input.city })
        .eq("id", existing.company.id);

      const { data, error } = await supabase
        .from("profiles")
        .update({
          role: "project_owner",
          departments: ALL_DEPARTMENTS,
          full_name: input.fullName,
          login_id: founderLoginId,
        })
        .eq("id", input.authUserId)
        .select("*")
        .single();
      if (error) {
        if (uniqueConstraintError(error)) throw new Error(LOGIN_ID_TAKEN_MESSAGE);
        throw error;
      }
      return {
        company: {
          ...existing.company,
          name: input.companyName,
          city: input.city,
          ownerUserId: input.authUserId,
        },
        profile: mapProfile(data),
      };
    }

    const store = readStore();
    const pIdx = store.profiles.findIndex((p) => p.authUserId === input.authUserId);
    const cIdx = store.companies.findIndex((c) => c.id === existing.company.id);
    if (pIdx >= 0) {
      store.profiles[pIdx] = {
        ...store.profiles[pIdx],
        role: "project_owner",
        departments: [...ALL_DEPARTMENTS],
        fullName: input.fullName,
        loginId: founderLoginId,
      };
    }
    if (cIdx >= 0) {
      store.companies[cIdx] = {
        ...store.companies[cIdx],
        name: input.companyName,
        city: input.city,
        ownerUserId: input.authUserId,
        joinCode: store.companies[cIdx].joinCode || input.joinCode,
      };
    }
    writeStore(store);
    return {
      company: store.companies[cIdx] ?? existing.company,
      profile: store.profiles[pIdx] ?? existing.profile,
    };
  }

  return createCompanyAsOwner({
    authUserId: input.authUserId,
    loginId: founderLoginId,
    fullName: input.fullName,
    companyName: input.companyName,
    city: input.city,
    joinCode: input.joinCode,
    role: "project_owner",
  });
}

export async function loadProfileForUser(
  authUserId: string,
): Promise<{ company: CompanyRecord; profile: ProfileRecord } | null> {
  if (await supabaseReady()) {
    const { data: profile, error } = await supabase
      .from("profiles")
      .select("*, companies(*)")
      .eq("id", authUserId)
      .maybeSingle();

    if (error) throw error;
    if (!profile) return null;

    const companyRaw = Array.isArray(profile.companies)
      ? profile.companies[0]
      : profile.companies;
    if (!companyRaw) return null;

    return {
      company: mapCompany(companyRaw),
      profile: mapProfile(profile),
    };
  }

  const store = readStore();
  const profile = store.profiles.find((p) => p.authUserId === authUserId);
  if (!profile) return null;
  const company = store.companies.find((c) => c.id === profile.companyId);
  if (!company) return null;
  return { company, profile };
}

export async function listCompanyMembers(companyId: string): Promise<ProfileRecord[]> {
  if (await supabaseReady()) {
    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .eq("company_id", companyId)
      .order("created_at", { ascending: true });
    if (error) throw error;
    return (data ?? []).map(mapProfile);
  }

  return readStore()
    .profiles.filter((p) => p.companyId === companyId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function updateMemberRole(
  actor: ProfileRecord,
  memberAuthUserId: string,
  role: Role,
): Promise<ProfileRecord> {
  if (memberAuthUserId === actor.authUserId) {
    throw new Error("You cannot change your own role.");
  }
  if (role === "project_owner") {
    throw new Error("Project Owner role cannot be assigned this way.");
  }

  if (actor.role === "project_owner") {
    if (role !== "owner" && role !== "manager" && role !== "employee") {
      throw new Error("Invalid role.");
    }
  } else if (actor.role === "owner") {
    if (role !== "manager" && role !== "employee") {
      throw new Error("Company Owner can only grant Manager or Employee access.");
    }
  } else {
    throw new Error("Only Project Owner or Company Owner can change access levels.");
  }

  const departments =
    role === "owner" || role === "manager" ? [...ALL_DEPARTMENTS] : [];

  if (await supabaseReady()) {
    const { data: target, error: targetError } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", memberAuthUserId)
      .eq("company_id", actor.companyId)
      .single();
    if (targetError) throw targetError;
    if (target.role === "project_owner") {
      throw new Error("Cannot change the Project Owner.");
    }
    if (actor.role === "owner" && target.role === "owner") {
      throw new Error("Cannot change another Company Owner. Ask the Project Owner.");
    }

    const { data, error } = await supabase
      .from("profiles")
      .update({ role, departments })
      .eq("id", memberAuthUserId)
      .eq("company_id", actor.companyId)
      .select("*")
      .single();
    if (error) throw error;

    if (actor.role === "project_owner" && role === "owner") {
      await supabase
        .from("companies")
        .update({ owner_id: memberAuthUserId })
        .eq("id", actor.companyId);
    }

    return mapProfile(data);
  }

  const store = readStore();
  const idx = store.profiles.findIndex(
    (p) => p.authUserId === memberAuthUserId && p.companyId === actor.companyId,
  );
  if (idx < 0) throw new Error("Team member not found.");
  if (store.profiles[idx].role === "project_owner") {
    throw new Error("Cannot change the Project Owner.");
  }
  if (actor.role === "owner" && store.profiles[idx].role === "owner") {
    throw new Error("Cannot change another Company Owner. Ask the Project Owner.");
  }
  store.profiles[idx] = {
    ...store.profiles[idx],
    role,
    departments:
      role === "owner" || role === "manager"
        ? [...ALL_DEPARTMENTS]
        : store.profiles[idx].departments,
  };
  if (actor.role === "project_owner" && role === "owner") {
    const cIdx = store.companies.findIndex((c) => c.id === actor.companyId);
    if (cIdx >= 0) {
      store.companies[cIdx] = {
        ...store.companies[cIdx],
        ownerUserId: memberAuthUserId,
      };
    }
  }
  writeStore(store);
  return store.profiles[idx];
}

export async function updateMemberDepartments(
  actor: ProfileRecord,
  memberAuthUserId: string,
  departments: Department[],
): Promise<ProfileRecord> {
  if (
    actor.role !== "project_owner" &&
    actor.role !== "owner" &&
    actor.role !== "manager"
  ) {
    throw new Error("Only Project Owner, Company Owner, or Manager can assign departments.");
  }
  if (
    memberAuthUserId === actor.authUserId &&
    (actor.role === "project_owner" || actor.role === "owner")
  ) {
    throw new Error("You already have access to all departments.");
  }

  const unique = [...new Set(departments)];

  if (await supabaseReady()) {
    const { data: target, error: targetError } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", memberAuthUserId)
      .eq("company_id", actor.companyId)
      .single();
    if (targetError) throw targetError;
    if (target.role === "project_owner" || target.role === "owner") {
      throw new Error("Cannot edit Project Owner or Company Owner departments.");
    }
    if (actor.role === "manager" && target.role !== "employee") {
      throw new Error("Managers can only assign departments to employees.");
    }

    const { data, error } = await supabase
      .from("profiles")
      .update({ departments: unique })
      .eq("id", memberAuthUserId)
      .select("*")
      .single();
    if (error) throw error;
    return mapProfile(data);
  }

  const store = readStore();
  const idx = store.profiles.findIndex(
    (p) => p.authUserId === memberAuthUserId && p.companyId === actor.companyId,
  );
  if (idx < 0) throw new Error("Team member not found.");
  const target = store.profiles[idx];
  if (target.role === "project_owner" || target.role === "owner") {
    throw new Error("Cannot edit Project Owner or Company Owner departments.");
  }
  if (actor.role === "manager" && target.role !== "employee") {
    throw new Error("Managers can only assign departments to employees.");
  }
  store.profiles[idx] = { ...target, departments: unique };
  writeStore(store);
  return store.profiles[idx];
}

/** Project Owner: create a company + Company Owner profile for a provisioned auth user. */
export async function attachProvisionedCompanyOwner(
  actor: ProfileRecord,
  input: {
    authUserId: string;
    loginId: string;
    fullName: string;
    companyName: string;
    city: string;
  },
): Promise<{ company: CompanyRecord; profile: ProfileRecord }> {
  if (actor.role !== "project_owner") {
    throw new Error("Only the Project Owner can grant Company Owner access.");
  }

  const loginId = normalizeUserId(input.loginId);
  const joinCode = makeJoinCode();

  if (await supabaseReady()) {
    const { data: company, error: companyError } = await supabase
      .from("companies")
      .insert({
        name: input.companyName.trim(),
        city: input.city.trim() || "Lahore",
        join_code: joinCode,
        owner_id: input.authUserId,
        project_owner_id: actor.authUserId,
      })
      .select("*")
      .single();
    if (companyError) throw companyError;

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .insert({
        id: input.authUserId,
        login_id: loginId,
        full_name: input.fullName.trim(),
        company_id: company.id,
        role: "owner",
        departments: ALL_DEPARTMENTS,
      })
      .select("*")
      .single();
    if (profileError) {
      if (uniqueConstraintError(profileError)) throw new Error(LOGIN_ID_TAKEN_MESSAGE);
      throw profileError;
    }

    return { company: mapCompany(company), profile: mapProfile(profile) };
  }

  const store = readStore();
  const company: CompanyRecord = {
    id: uid(),
    name: input.companyName.trim(),
    city: input.city.trim() || "Lahore",
    joinCode,
    ownerUserId: input.authUserId,
    projectOwnerId: actor.authUserId,
    createdAt: new Date().toISOString(),
  };
  const profile: ProfileRecord = {
    id: uid(),
    authUserId: input.authUserId,
    loginId,
    fullName: input.fullName.trim(),
    companyId: company.id,
    role: "owner",
    departments: [...ALL_DEPARTMENTS],
    createdAt: new Date().toISOString(),
  };
  store.companies.push(company);
  store.profiles.push(profile);
  writeStore(store);
  return { company, profile };
}

/** Company Owner: add a Manager to the same company. */
export async function attachProvisionedManager(
  actor: ProfileRecord,
  input: { authUserId: string; loginId: string; fullName: string },
): Promise<ProfileRecord> {
  if (actor.role !== "owner" && actor.role !== "project_owner") {
    throw new Error("Only the Company Owner can grant Manager access.");
  }

  const loginId = normalizeUserId(input.loginId);

  if (await supabaseReady()) {
    const { data, error } = await supabase
      .from("profiles")
      .insert({
        id: input.authUserId,
        login_id: loginId,
        full_name: input.fullName.trim(),
        company_id: actor.companyId,
        role: "manager",
        departments: ALL_DEPARTMENTS,
      })
      .select("*")
      .single();
    if (error) {
      if (uniqueConstraintError(error)) throw new Error(LOGIN_ID_TAKEN_MESSAGE);
      throw error;
    }
    return mapProfile(data);
  }

  const store = readStore();
  const profile: ProfileRecord = {
    id: uid(),
    authUserId: input.authUserId,
    loginId,
    fullName: input.fullName.trim(),
    companyId: actor.companyId,
    role: "manager",
    departments: [...ALL_DEPARTMENTS],
    createdAt: new Date().toISOString(),
  };
  store.profiles.push(profile);
  writeStore(store);
  return profile;
}

/** Manager: add an Employee with department access. */
export async function attachProvisionedEmployee(
  actor: ProfileRecord,
  input: {
    authUserId: string;
    loginId: string;
    fullName: string;
    departments: Department[];
  },
): Promise<ProfileRecord> {
  if (
    actor.role !== "manager" &&
    actor.role !== "owner" &&
    actor.role !== "project_owner"
  ) {
    throw new Error("Only a Manager can grant Employee access.");
  }
  if (!input.departments.length) {
    throw new Error("Pick at least one department for this employee.");
  }

  const loginId = normalizeUserId(input.loginId);
  const departments = [...new Set(input.departments)];

  if (await supabaseReady()) {
    const { data, error } = await supabase
      .from("profiles")
      .insert({
        id: input.authUserId,
        login_id: loginId,
        full_name: input.fullName.trim(),
        company_id: actor.companyId,
        role: "employee",
        departments,
      })
      .select("*")
      .single();
    if (error) {
      if (uniqueConstraintError(error)) throw new Error(LOGIN_ID_TAKEN_MESSAGE);
      throw error;
    }
    return mapProfile(data);
  }

  const store = readStore();
  const profile: ProfileRecord = {
    id: uid(),
    authUserId: input.authUserId,
    loginId,
    fullName: input.fullName.trim(),
    companyId: actor.companyId,
    role: "employee",
    departments,
    createdAt: new Date().toISOString(),
  };
  store.profiles.push(profile);
  writeStore(store);
  return profile;
}

/** Project Owner: remove a granted company (and all its members' app access). */
export async function revokeCompanyAccess(
  actor: ProfileRecord,
  companyId: string,
): Promise<void> {
  if (actor.role !== "project_owner") {
    throw new Error("Only the Project Owner can remove Company Owner access.");
  }
  if (companyId === actor.companyId) {
    throw new Error("You cannot delete your own Project Owner workspace.");
  }

  if (await supabaseReady()) {
    const { data: company, error: findError } = await supabase
      .from("companies")
      .select("id, project_owner_id")
      .eq("id", companyId)
      .maybeSingle();
    if (findError) throw findError;
    if (!company || company.project_owner_id !== actor.authUserId) {
      throw new Error("Company not found, or you did not grant this access.");
    }

    const { error } = await supabase.from("companies").delete().eq("id", companyId);
    if (error) throw error;
    return;
  }

  const store = readStore();
  const company = store.companies.find((c) => c.id === companyId);
  if (!company || company.projectOwnerId !== actor.authUserId) {
    throw new Error("Company not found, or you did not grant this access.");
  }
  store.profiles = store.profiles.filter((p) => p.companyId !== companyId);
  store.companies = store.companies.filter((c) => c.id !== companyId);
  writeStore(store);
}

/**
 * Company Owner / Manager: remove a person's access (profile).
 * Auth login may still exist, but they lose app/company access.
 */
export async function revokeMemberAccess(
  actor: ProfileRecord,
  memberAuthUserId: string,
): Promise<void> {
  if (memberAuthUserId === actor.authUserId) {
    throw new Error("You cannot remove your own access.");
  }

  if (await supabaseReady()) {
    const { data: target, error: targetError } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", memberAuthUserId)
      .eq("company_id", actor.companyId)
      .maybeSingle();
    if (targetError) throw targetError;
    if (!target) throw new Error("Team member not found.");

    const targetRole = parseRole(target.role);
    assertCanRevoke(actor.role, targetRole);

    const { error } = await supabase
      .from("profiles")
      .delete()
      .eq("id", memberAuthUserId)
      .eq("company_id", actor.companyId);
    if (error) throw error;
    return;
  }

  const store = readStore();
  const idx = store.profiles.findIndex(
    (p) => p.authUserId === memberAuthUserId && p.companyId === actor.companyId,
  );
  if (idx < 0) throw new Error("Team member not found.");
  assertCanRevoke(actor.role, store.profiles[idx].role);
  store.profiles.splice(idx, 1);
  writeStore(store);
}

function assertCanRevoke(actorRole: Role, targetRole: Role): void {
  if (targetRole === "project_owner") {
    throw new Error("Cannot remove the Project Owner.");
  }
  switch (actorRole) {
    case "project_owner":
      // Prefer revokeCompanyAccess for whole companies; member revoke is allowed in-company.
      return;
    case "owner":
      if (targetRole !== "manager" && targetRole !== "employee") {
        throw new Error("Company Owner can only remove Managers or Employees.");
      }
      return;
    case "manager":
      if (targetRole !== "employee") {
        throw new Error("Managers can only remove Employees.");
      }
      return;
    case "employee":
      throw new Error("You do not have permission to remove this access.");
    default: {
      const _exhaustive: never = actorRole;
      throw new Error(`Unsupported role: ${_exhaustive}`);
    }
  }
}

export async function listCompaniesForProjectOwner(
  projectOwnerAuthId: string,
): Promise<Array<{ company: CompanyRecord; owner: ProfileRecord | null }>> {
  if (await supabaseReady()) {
    const { data: companies, error } = await supabase
      .from("companies")
      .select("*")
      .eq("project_owner_id", projectOwnerAuthId)
      .order("created_at", { ascending: false });
    if (error) throw error;

    const result: Array<{ company: CompanyRecord; owner: ProfileRecord | null }> = [];
    for (const row of companies ?? []) {
      const company = mapCompany(row);
      const { data: ownerRow } = await supabase
        .from("profiles")
        .select("*")
        .eq("company_id", company.id)
        .eq("role", "owner")
        .maybeSingle();
      result.push({
        company,
        owner: ownerRow ? mapProfile(ownerRow) : null,
      });
    }
    return result;
  }

  const store = readStore();
  return store.companies
    .filter((c) => c.projectOwnerId === projectOwnerAuthId)
    .map((company) => ({
      company,
      owner:
        store.profiles.find((p) => p.companyId === company.id && p.role === "owner") ?? null,
    }));
}

function mapCompany(row: Record<string, unknown>): CompanyRecord {
  return {
    id: String(row.id),
    name: String(row.name),
    city: String(row.city ?? "Lahore"),
    joinCode: String(row.join_code ?? row.joinCode),
    ownerUserId: String(row.owner_id ?? row.ownerUserId),
    projectOwnerId: row.project_owner_id
      ? String(row.project_owner_id)
      : row.projectOwnerId
        ? String(row.projectOwnerId)
        : undefined,
    createdAt: String(row.created_at ?? row.createdAt ?? new Date().toISOString()),
  };
}

function mapProfile(row: Record<string, unknown>): ProfileRecord {
  const departments = Array.isArray(row.departments)
    ? (row.departments as Department[])
    : [];
  return {
    id: String(row.id),
    authUserId: String(row.id),
    loginId: String(row.login_id ?? row.loginId ?? ""),
    fullName: String(row.full_name ?? row.fullName ?? ""),
    companyId: String(row.company_id ?? row.companyId),
    role: parseRole(row.role),
    departments,
    createdAt: String(row.created_at ?? row.createdAt ?? new Date().toISOString()),
  };
}
