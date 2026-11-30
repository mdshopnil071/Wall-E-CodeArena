import type {
  AuthUser,
  AdminDashboardStats,
  AdminUserAccessUpdate,
  AdminUserDetail,
  AdminUserListResponse,
  AuditLogListResponse,
  ContestCancelRequest,
  ContestCreateRequest,
  ContestDetail,
  ContestListResponse,
  ContestParticipantListResponse,
  ContestProblemResponse,
  ContestSortBy,
  ContestStatus,
  ContestRegistrationResponse,
  ContestUpdateRequest,
  ChangePasswordRequest,
  LeaderboardResponse,
  LeaderboardScope,
  LoginRequest,
  MessageResponse,
  ProfileUpdateRequest,
  RegisterRequest,
  TokenResponse,
  UserProfile,
} from "../types/api";
import { clearSessionToken, getSessionToken } from "./session";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000/api/v1").replace(/\/$/, "");

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

function describeError(detail: unknown): string {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    const messages = detail
      .map((item) => {
        if (typeof item === "object" && item !== null && "msg" in item) {
          return String(item.msg);
        }
        return "";
      })
      .filter(Boolean);
    return messages.join(" ") || "Please check the information and try again.";
  }
  return "Something went wrong. Please try again.";
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const token = getSessionToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers,
      credentials: "omit",
    });
  } catch {
    throw new ApiError("Could not reach CodeArena. Check that the API server is running.", 0);
  }

  if (response.status === 401) {
    clearSessionToken();
    window.dispatchEvent(new Event("walle:session-expired"));
  }

  if (!response.ok) {
    let detail: unknown;
    try {
      const body: unknown = await response.json();
      if (typeof body === "object" && body !== null && "detail" in body) {
        detail = body.detail;
      }
    } catch {
      detail = null;
    }
    throw new ApiError(describeError(detail), response.status);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export const authApi = {
  login(payload: LoginRequest) {
    return apiRequest<TokenResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  register(payload: RegisterRequest) {
    return apiRequest<TokenResponse>("/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  me() {
    return apiRequest<AuthUser>("/auth/me");
  },
  changePassword(payload: ChangePasswordRequest) {
    return apiRequest<MessageResponse>("/auth/change-password", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
};

export const profileApi = {
  mine() {
    return apiRequest<UserProfile>("/profiles/me");
  },
  update(payload: ProfileUpdateRequest) {
    return apiRequest<UserProfile>("/profiles/me", {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },
  byUsername(username: string) {
    return apiRequest<UserProfile>(`/profiles/${encodeURIComponent(username)}`);
  },
};

export interface ContestListParams {
  status?: ContestStatus;
  search?: string;
  sort_by?: ContestSortBy;
  sort_order?: "asc" | "desc";
  page?: number;
  page_size?: number;
  include_drafts?: boolean;
}

function queryString<T extends object>(values: T): string {
  const query = new URLSearchParams();
  Object.entries(values).forEach(([key, value]) => {
    if (value !== undefined && value !== "") query.set(key, String(value));
  });
  const result = query.toString();
  return result ? `?${result}` : "";
}

export const contestApi = {
  list(params: ContestListParams = {}) {
    return apiRequest<ContestListResponse>(`/contests${queryString(params)}`);
  },
  bySlug(slug: string) {
    return apiRequest<ContestDetail>(`/contests/${encodeURIComponent(slug)}`);
  },
  register(contestId: string) {
    return apiRequest<ContestRegistrationResponse>(`/contests/${encodeURIComponent(contestId)}/register`, { method: "POST" });
  },
  cancelRegistration(contestId: string) {
    return apiRequest<ContestRegistrationResponse>(`/contests/${encodeURIComponent(contestId)}/registration`, { method: "DELETE" });
  },
};

export interface LeaderboardParams {
  page?: number;
  page_size?: number;
}

export const leaderboardApi = {
  get(scope: Exclude<LeaderboardScope, "contest">, params: LeaderboardParams = {}) {
    return apiRequest<LeaderboardResponse>(`/leaderboards${queryString({ scope, ...params })}`);
  },
  forContest(contestId: string, params: LeaderboardParams = {}) {
    return apiRequest<LeaderboardResponse>(`/leaderboards/contests/${encodeURIComponent(contestId)}${queryString(params)}`);
  },
};

export interface AdminPageParams {
  page?: number;
  page_size?: number;
}

export interface AdminUserListParams extends AdminPageParams {
  search?: string;
  role?: "learner" | "admin";
  status?: "active" | "inactive" | "suspended";
}

export const adminApi = {
  dashboard(recentLimit = 10) {
    return apiRequest<AdminDashboardStats>(`/admin/dashboard${queryString({ recent_limit: recentLimit })}`);
  },
  users(params: AdminUserListParams = {}) {
    return apiRequest<AdminUserListResponse>(`/admin/users${queryString(params)}`);
  },
  user(userId: string) {
    return apiRequest<AdminUserDetail>(`/admin/users/${encodeURIComponent(userId)}`);
  },
  updateUserAccess(userId: string, payload: AdminUserAccessUpdate) {
    return apiRequest<AdminUserDetail>(`/admin/users/${encodeURIComponent(userId)}/access`, { method: "PATCH", body: JSON.stringify(payload) });
  },
  auditLogs(params: AdminPageParams = {}) {
    return apiRequest<AuditLogListResponse>(`/admin/audit-logs${queryString(params)}`);
  },
};

export const adminContestApi = {
  create(payload: ContestCreateRequest) {
    return apiRequest<ContestDetail>("/admin/contests", { method: "POST", body: JSON.stringify(payload) });
  },
  update(contestId: string, payload: ContestUpdateRequest) {
    return apiRequest<ContestDetail>(`/admin/contests/${encodeURIComponent(contestId)}`, { method: "PATCH", body: JSON.stringify(payload) });
  },
  publish(contestId: string) {
    return apiRequest<ContestDetail>(`/admin/contests/${encodeURIComponent(contestId)}/publish`, { method: "POST" });
  },
  unpublish(contestId: string) {
    return apiRequest<ContestDetail>(`/admin/contests/${encodeURIComponent(contestId)}/unpublish`, { method: "POST" });
  },
  cancel(contestId: string, payload: ContestCancelRequest) {
    return apiRequest<ContestDetail>(`/admin/contests/${encodeURIComponent(contestId)}/cancel`, { method: "POST", body: JSON.stringify(payload) });
  },
  participants(contestId: string, params: AdminPageParams = {}) {
    return apiRequest<ContestParticipantListResponse>(`/admin/contests/${encodeURIComponent(contestId)}/participants${queryString(params)}`);
  },
  linkProblem(contestId: string, problemId: string) {
    return apiRequest<ContestProblemResponse>(`/admin/contests/${encodeURIComponent(contestId)}/problems/${encodeURIComponent(problemId)}`, { method: "POST" });
  },
  unlinkProblem(contestId: string, problemId: string) {
    return apiRequest<ContestProblemResponse>(`/admin/contests/${encodeURIComponent(contestId)}/problems/${encodeURIComponent(problemId)}`, { method: "DELETE" });
  },
};
