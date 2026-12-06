import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useAuth } from "./AuthContext";
import {
  createCompanyAsOwner,
  ensureFounderOwnerAccess,
  ensureLocalWorkspace,
  joinCompanyAsEmployee,
  listCompaniesForProjectOwner,
  listCompanyMembers,
  loadProfileForUser,
  revokeCompanyAccess,
  revokeMemberAccess,
  updateMemberDepartments,
  updateMemberRole,
} from "../lib/rbacStore";
import {
  provisionCompanyOwnerAccess,
  provisionEmployeeAccess,
  provisionManagerAccess,
} from "../lib/provisionAccess";
import { FOUNDER, isFounderLoginId } from "../lib/founder";
import {
  canAccessPath,
  canManageTeam,
  canPromoteCompanyOwners,
  canPromoteManagers,
} from "../lib/permissions";
import { authEmailToUserId } from "../lib/userId";
import type { CompanyRecord, Department, ProfileRecord, Role } from "../types/rbac";

interface ProvisionedCompany {
  company: CompanyRecord;
  owner: ProfileRecord | null;
}

interface AuthorizationContextValue {
  loading: boolean;
  company: CompanyRecord | null;
  profile: ProfileRecord | null;
  members: ProfileRecord[];
  provisionedCompanies: ProvisionedCompany[];
  role: Role | null;
  departments: Department[];
  canManageTeam: boolean;
  canPromoteCompanyOwners: boolean;
  canPromoteManagers: boolean;
  canAccess: (pathname: string) => boolean;
  refreshAuthorization: () => Promise<void>;
  bootstrapOwnerCompany: (input: {
    companyName: string;
    city: string;
    fullName: string;
    loginId: string;
  }) => Promise<void>;
  bootstrapJoinCompany: (input: {
    joinCode: string;
    fullName: string;
    loginId: string;
  }) => Promise<void>;
  setMemberRole: (memberAuthUserId: string, role: Role) => Promise<void>;
  setMemberDepartments: (
    memberAuthUserId: string,
    departments: Department[],
  ) => Promise<void>;
  grantCompanyOwner: (input: {
    companyName: string;
    city: string;
    fullName: string;
    loginId: string;
    password: string;
  }) => Promise<void>;
  grantManager: (input: {
    fullName: string;
    loginId: string;
    password: string;
  }) => Promise<void>;
  grantEmployee: (input: {
    fullName: string;
    loginId: string;
    password: string;
    departments: Department[];
  }) => Promise<void>;
  revokeCompany: (companyId: string) => Promise<void>;
  revokeMember: (memberAuthUserId: string) => Promise<void>;
}

const AuthorizationContext = createContext<AuthorizationContextValue | null>(null);

export function AuthorizationProvider({ children }: { children: ReactNode }) {
  const { user, isAuthenticated } = useAuth();
  const userRef = useRef(user);
  userRef.current = user;
  const profileRef = useRef<ProfileRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [company, setCompany] = useState<CompanyRecord | null>(null);
  const [profile, setProfile] = useState<ProfileRecord | null>(null);
  const [members, setMembers] = useState<ProfileRecord[]>([]);
  const [provisionedCompanies, setProvisionedCompanies] = useState<ProvisionedCompany[]>([]);
  profileRef.current = profile;

  const refreshAuthorization = useCallback(async () => {
    const currentUser = userRef.current;
    if (!currentUser) {
      setCompany(null);
      setProfile(null);
      setMembers([]);
      setProvisionedCompanies([]);
      setLoading(false);
      return;
    }

    const showSpinner = profileRef.current === null;
    if (showSpinner) setLoading(true);
    try {
      const emailLogin = authEmailToUserId(currentUser.email);
      const metaUserId = currentUser.user_metadata?.user_id as string | undefined;
      const metaLogin = metaUserId || emailLogin;
      const metaName =
        (currentUser.user_metadata?.full_name as string | undefined) ||
        emailLogin ||
        FOUNDER.fullName;
      const founder =
        isFounderLoginId(metaLogin) ||
        isFounderLoginId(emailLogin) ||
        isFounderLoginId(metaUserId ?? "");

      let loaded = await loadProfileForUser(currentUser.id);

      // Founder login ID is stored as Project Owner in Supabase / local RBAC.
      if (founder) {
        loaded = await ensureFounderOwnerAccess({
          authUserId: currentUser.id,
          loginId: FOUNDER.loginId,
          fullName: metaName || FOUNDER.fullName,
          companyName: FOUNDER.companyName,
          city: FOUNDER.city,
          joinCode: FOUNDER.joinCodePreferred,
        });
      }

      if (!loaded) {
        const companyLabel = String(currentUser.user_metadata?.company ?? "");
        const [companyName, cityFromLabel] = companyLabel.split("·").map((part) => part.trim());
        const city =
          (currentUser.user_metadata?.city as string | undefined) || cityFromLabel || "Lahore";
        loaded = ensureLocalWorkspace({
          authUserId: currentUser.id,
          loginId: metaLogin || emailLogin || "owner",
          fullName: metaName,
          companyName: companyName || "My company",
          city,
          role: "owner",
        });
      }
      setCompany(loaded.company);
      setProfile(loaded.profile);
      if (
        loaded.profile.role === "project_owner" ||
        loaded.profile.role === "owner" ||
        loaded.profile.role === "manager"
      ) {
        const team = await listCompanyMembers(loaded.company.id);
        setMembers(team);
      } else {
        setMembers([loaded.profile]);
      }

      if (loaded.profile.role === "project_owner") {
        const companies = await listCompaniesForProjectOwner(currentUser.id);
        setProvisionedCompanies(companies);
      } else {
        setProvisionedCompanies([]);
      }
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, []);

  const authUserId = user?.id ?? null;

  useEffect(() => {
    if (!isAuthenticated || !authUserId) {
      setCompany(null);
      setProfile(null);
      setMembers([]);
      setProvisionedCompanies([]);
      setLoading(false);
      return;
    }
    void refreshAuthorization();
  }, [isAuthenticated, authUserId, refreshAuthorization]);

  const bootstrapOwnerCompany = useCallback(
    async (input: {
      companyName: string;
      city: string;
      fullName: string;
      loginId: string;
    }) => {
      if (!user) throw new Error("You must be signed in.");
      const created = await createCompanyAsOwner({
        authUserId: user.id,
        loginId: input.loginId,
        fullName: input.fullName,
        companyName: input.companyName,
        city: input.city,
      });
      setCompany(created.company);
      setProfile(created.profile);
      setMembers([created.profile]);
    },
    [user],
  );

  const bootstrapJoinCompany = useCallback(
    async (input: { joinCode: string; fullName: string; loginId: string }) => {
      if (!user) throw new Error("You must be signed in.");
      const joined = await joinCompanyAsEmployee({
        authUserId: user.id,
        loginId: input.loginId,
        fullName: input.fullName,
        joinCode: input.joinCode,
      });
      setCompany(joined.company);
      setProfile(joined.profile);
      setMembers([joined.profile]);
    },
    [user],
  );

  const setMemberRole = useCallback(
    async (memberAuthUserId: string, role: Role) => {
      if (!profile) throw new Error("Profile not loaded.");
      await updateMemberRole(profile, memberAuthUserId, role);
      await refreshAuthorization();
    },
    [profile, refreshAuthorization],
  );

  const setMemberDepartments = useCallback(
    async (memberAuthUserId: string, departments: Department[]) => {
      if (!profile) throw new Error("Profile not loaded.");
      await updateMemberDepartments(profile, memberAuthUserId, departments);
      await refreshAuthorization();
    },
    [profile, refreshAuthorization],
  );

  const grantCompanyOwner = useCallback(
    async (input: {
      companyName: string;
      city: string;
      fullName: string;
      loginId: string;
      password: string;
    }) => {
      if (!profile) throw new Error("Profile not loaded.");
      await provisionCompanyOwnerAccess(profile, input);
      await refreshAuthorization();
    },
    [profile, refreshAuthorization],
  );

  const grantManager = useCallback(
    async (input: { fullName: string; loginId: string; password: string }) => {
      if (!profile) throw new Error("Profile not loaded.");
      await provisionManagerAccess(profile, input);
      await refreshAuthorization();
    },
    [profile, refreshAuthorization],
  );

  const grantEmployee = useCallback(
    async (input: {
      fullName: string;
      loginId: string;
      password: string;
      departments: Department[];
    }) => {
      if (!profile) throw new Error("Profile not loaded.");
      await provisionEmployeeAccess(profile, input);
      await refreshAuthorization();
    },
    [profile, refreshAuthorization],
  );

  const revokeCompany = useCallback(
    async (companyId: string) => {
      if (!profile) throw new Error("Profile not loaded.");
      await revokeCompanyAccess(profile, companyId);
      await refreshAuthorization();
    },
    [profile, refreshAuthorization],
  );

  const revokeMember = useCallback(
    async (memberAuthUserId: string) => {
      if (!profile) throw new Error("Profile not loaded.");
      await revokeMemberAccess(profile, memberAuthUserId);
      await refreshAuthorization();
    },
    [profile, refreshAuthorization],
  );

  const role = profile?.role ?? null;
  const departments = profile?.departments ?? [];

  const value = useMemo<AuthorizationContextValue>(
    () => ({
      loading,
      company,
      profile,
      members,
      provisionedCompanies,
      role,
      departments,
      canManageTeam: role ? canManageTeam(role) : false,
      canPromoteCompanyOwners: role ? canPromoteCompanyOwners(role) : false,
      canPromoteManagers: role ? canPromoteManagers(role) : false,
      canAccess: (pathname: string) =>
        role ? canAccessPath(pathname, role, departments) : false,
      refreshAuthorization,
      bootstrapOwnerCompany,
      bootstrapJoinCompany,
      setMemberRole,
      setMemberDepartments,
      grantCompanyOwner,
      grantManager,
      grantEmployee,
      revokeCompany,
      revokeMember,
    }),
    [
      loading,
      company,
      profile,
      members,
      provisionedCompanies,
      role,
      departments,
      refreshAuthorization,
      bootstrapOwnerCompany,
      bootstrapJoinCompany,
      setMemberRole,
      setMemberDepartments,
      grantCompanyOwner,
      grantManager,
      grantEmployee,
      revokeCompany,
      revokeMember,
    ],
  );

  return (
    <AuthorizationContext.Provider value={value}>{children}</AuthorizationContext.Provider>
  );
}

export function useAuthorization() {
  const ctx = useContext(AuthorizationContext);
  if (!ctx) {
    throw new Error("useAuthorization must be used within AuthorizationProvider");
  }
  return ctx;
}
