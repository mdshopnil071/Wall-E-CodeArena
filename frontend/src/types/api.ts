export type UserRole = "learner" | "admin";
export type AccountStatus = "active" | "inactive" | "suspended";

export interface AuthUser {
  id: string;
  full_name: string;
  username: string;
  email: string;
  role: UserRole;
  status: AccountStatus;
  is_active: boolean;
  created_at: string;
  last_login_at: string | null;
  avatar_url: string | null;
}

export interface TokenResponse {
  access_token: string;
  token_type: "bearer";
  expires_at: string;
  user: AuthUser;
}

export interface LoginRequest {
  identifier: string;
  password: string;
}

export interface ChangePasswordRequest {
  current_password: string;
  new_password: string;
  confirm_new_password: string;
}

export interface MessageResponse {
  message: string;
}

export interface RegisterRequest {
  full_name: string;
  username: string;
  email: string;
  password: string;
  confirm_password: string;
}

export interface ProfileUpdateRequest {
  full_name?: string;
  avatar_url?: string | null;
  headline?: string | null;
  bio?: string | null;
  location?: string | null;
  country_code?: string | null;
  github_url?: string | null;
  website_url?: string | null;
  is_public?: boolean;
}

export interface CodingStats {
  total_problems_solved: number;
  easy_solved: number;
  medium_solved: number;
  hard_solved: number;
  total_submissions: number;
  accepted_submissions: number;
  acceptance_rate: number;
  rating: number;
  peak_rating: number;
  current_streak: number;
  longest_streak: number;
  contests_participated: number;
  contest_wins: number;
  global_rank: number | null;
  integration_note: string;
}

export interface Achievement {
  id: string;
  code: string;
  title: string;
  description: string;
  category: string;
  icon: string;
  points: number;
  unlocked: boolean;
  unlocked_at: string | null;
}

export interface ContestHistoryItem {
  contest_id: string;
  slug: string;
  title: string;
  status: string;
  registration_status: string;
  start_time: string;
  end_time: string;
  score: number;
  problems_solved: number;
  final_rank: number | null;
  registered_at: string;
}

export interface ActivityHistoryItem {
  id: string;
  problem_id: string;
  problem_title: string | null;
  verdict: string;
  language: string | null;
  execution_time_ms: number | null;
  memory_kb: number | null;
  score_awarded: number;
  submitted_at: string;
}

export interface UserProfile {
  user_id: string;
  full_name: string;
  username: string;
  email: string | null;
  role: UserRole;
  status: AccountStatus;
  avatar_url: string | null;
  headline: string | null;
  bio: string | null;
  location: string | null;
  country_code: string | null;
  github_url: string | null;
  website_url: string | null;
  is_public: boolean;
  member_since: string;
  stats: CodingStats;
  achievements: Achievement[];
  contest_history: ContestHistoryItem[];
  recent_activity: ActivityHistoryItem[];
}

export type ContestStatus = "draft" | "upcoming" | "ongoing" | "completed" | "cancelled";
export type ContestRegistrationStatus = "registered" | "cancelled" | "disqualified" | null;
export type ContestSortBy = "title" | "start_time" | "end_time" | "created_at";
export type LeaderboardScope = "global" | "weekly" | "monthly" | "contest";

export interface ContestSummary {
  id: string;
  slug: string;
  title: string;
  short_description: string;
  scoring_type: string;
  start_time: string;
  end_time: string;
  registration_deadline: string;
  duration_minutes: number;
  max_participants: number | null;
  participant_count: number;
  is_published: boolean;
  is_cancelled: boolean;
  status: ContestStatus;
  registration_status: ContestRegistrationStatus;
  can_register: boolean;
  allow_late_registration: boolean;
  allow_registration_cancel: boolean;
  created_at: string;
}

export interface ContestDetail extends ContestSummary {
  description: string;
  rules: string;
  scoring_config: Record<string, unknown> | null;
  cancelled_reason: string | null;
  server_time: string;
  problem_ids: string[];
}

export interface ContestListResponse {
  items: ContestSummary[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
  server_time: string;
}

export interface ContestRegistrationResponse {
  contest_id: string;
  user_id: string;
  status: Exclude<ContestRegistrationStatus, null>;
  registered_at: string;
  cancelled_at: string | null;
  message: string;
}

export interface LeaderboardEntry {
  rank: number;
  user_id: string;
  username: string;
  full_name: string;
  avatar_url: string | null;
  headline: string | null;
  country_code: string | null;
  rating: number;
  total_score: number;
  problems_solved: number;
  contest_wins: number;
  current_streak: number;
  accepted_submissions: number;
  total_penalty_seconds: number;
  last_accepted_at: string | null;
  is_current_user: boolean;
}

export interface LeaderboardResponse {
  scope: LeaderboardScope;
  contest_id: string | null;
  contest_title: string | null;
  items: LeaderboardEntry[];
  current_user_entry: LeaderboardEntry | null;
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
  generated_at: string;
}

export interface AuditLogItem {
  id: string;
  actor_user_id: string | null;
  actor_username: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  details: Record<string, unknown> | null;
  ip_address: string | null;
  created_at: string;
}

export interface AdminDashboardStats {
  total_users: number;
  active_users: number;
  inactive_users: number;
  suspended_users: number;
  total_contests: number;
  draft_contests: number;
  upcoming_contests: number;
  ongoing_contests: number;
  completed_contests: number;
  cancelled_contests: number;
  total_registrations: number;
  recent_activity: AuditLogItem[];
}

export interface AdminUserSummary {
  id: string;
  full_name: string;
  username: string;
  email: string;
  role: UserRole;
  status: AccountStatus;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
  rating: number;
  problems_solved_count: number;
  contests_participated: number;
}

export interface AdminUserDetail extends AdminUserSummary {
  avatar_url: string | null;
  headline: string | null;
  bio: string | null;
  location: string | null;
  country_code: string | null;
  github_url: string | null;
  website_url: string | null;
  is_public: boolean;
  current_streak: number;
  longest_streak: number;
  total_submissions_count: number;
  accepted_submissions_count: number;
  contest_wins_count: number;
}

export interface AdminUserListResponse {
  items: AdminUserSummary[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface AdminUserAccessUpdate {
  status?: AccountStatus;
  is_active?: boolean;
  role?: UserRole;
  reason?: string;
}

export interface AuditLogListResponse {
  items: AuditLogItem[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface ContestCreateRequest {
  title: string;
  slug?: string;
  short_description: string;
  description: string;
  rules: string;
  scoring_type: "standard_icpc" | "ioi_points" | "time_bonus";
  scoring_config?: Record<string, unknown> | null;
  start_time: string;
  end_time: string;
  registration_deadline: string;
  max_participants?: number | null;
  allow_late_registration: boolean;
  allow_registration_cancel: boolean;
  is_published: false;
}

export type ContestUpdateRequest = Partial<Omit<ContestCreateRequest, "slug" | "is_published">>;

export interface ContestCancelRequest {
  reason: string;
}

export interface ContestProblemResponse {
  contest_id: string;
  problem_id: string;
  message: string;
}

export interface ContestParticipant {
  id: string;
  user_id: string;
  username: string;
  full_name: string;
  avatar_url: string | null;
  status: string;
  score: number;
  problems_solved: number;
  total_penalty_seconds: number;
  final_rank: number | null;
  registered_at: string;
}

export interface ContestParticipantListResponse {
  contest_id: string;
  contest_title: string;
  items: ContestParticipant[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}
