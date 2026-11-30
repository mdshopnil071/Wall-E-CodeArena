import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { useAuth } from "../auth/AuthProvider";
import { EmptyState, ErrorState, LoadingState } from "../components/States";
import { PageHeader } from "../components/PageHeader";
import { adminApi, ApiError } from "../lib/api";
import { formatDate, formatNumber, statusLabel } from "../lib/format";
import type { AccountStatus, AdminDashboardStats, AdminUserDetail, AdminUserSummary, AuditLogItem } from "../types/api";

function AdminPagination({ page, totalPages, onChange }: { page: number; totalPages: number; onChange: (page: number) => void }) {
  if (totalPages <= 1) return null;
  return <div className="admin-pagination"><button className="button button-secondary button-small" disabled={page <= 1} onClick={() => onChange(page - 1)}>← Previous</button><span>Page <strong>{page}</strong> of {totalPages}</span><button className="button button-secondary button-small" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>Next →</button></div>;
}

function AuditRows({ items }: { items: AuditLogItem[] }) {
  return <div className="audit-list">{items.map((entry) => <article className="audit-row" key={entry.id}><span className="audit-mark" aria-hidden="true">↳</span><div className="audit-main"><div className="audit-title"><strong>{statusLabel(entry.action)}</strong><span>{entry.actor_username ? `@${entry.actor_username}` : "System"}</span></div><p>{statusLabel(entry.target_type)}{entry.target_id ? ` · ${entry.target_id}` : ""}</p>{entry.details && <details className="audit-details"><summary>View recorded details</summary><pre>{JSON.stringify(entry.details, null, 2)}</pre></details>}</div><time dateTime={entry.created_at}>{formatDate(entry.created_at, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</time></article>)}</div>;
}

const statTiles: { key: keyof AdminDashboardStats; label: string; tone?: string }[] = [
  { key: "total_users", label: "Total accounts" },
  { key: "active_users", label: "Active accounts", tone: "green" },
  { key: "inactive_users", label: "Inactive accounts", tone: "amber" },
  { key: "suspended_users", label: "Suspended", tone: "red" },
  { key: "total_contests", label: "Total contests", tone: "blue" },
  { key: "upcoming_contests", label: "Upcoming contests", tone: "blue" },
  { key: "ongoing_contests", label: "Ongoing contests", tone: "green" },
  { key: "draft_contests", label: "Contest drafts", tone: "amber" },
  { key: "total_registrations", label: "Registrations" },
];

export function AdminDashboardPage() {
  const [data, setData] = useState<AdminDashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { setData(await adminApi.dashboard(8)); }
    catch (cause) { setError(cause instanceof ApiError ? cause.message : "Could not load the admin dashboard."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  return <section className="admin-section">
    <PageHeader eyebrow="OVERVIEW" title="Operations summary" description="Counts and recent activity reported by the platform API." action={<button className="button button-secondary button-small" onClick={() => void load()}>Refresh</button>} />
    {loading ? <LoadingState label="Loading admin summary" /> : error ? <ErrorState message={error} onRetry={() => void load()} /> : data && <>
      <div className="admin-stat-grid">{statTiles.map(({ key, label, tone }) => <article className={`admin-stat card ${tone ?? ""}`} key={key}><span>{label}</span><strong>{formatNumber(data[key] as number)}</strong></article>)}</div>
      <div className="admin-dashboard-lower"><section className="card admin-panel"><div className="admin-panel-heading"><div><span className="eyebrow">AUDIT FEED</span><h2>Recent activity</h2></div><Link className="text-link" to="/admin/audit-logs">All audit logs →</Link></div>{data.recent_activity.length ? <AuditRows items={data.recent_activity} /> : <EmptyState icon="⌁" title="No activity recorded" description="Admin actions will appear here when the API records them." />}</section>
        <section className="card admin-panel contest-status-summary"><div className="admin-panel-heading"><div><span className="eyebrow">CONTESTS</span><h2>By status</h2></div><Link className="text-link" to="/admin/contests">Manage contests →</Link></div><dl>{([["Upcoming", data.upcoming_contests], ["Ongoing", data.ongoing_contests], ["Completed", data.completed_contests], ["Cancelled", data.cancelled_contests]] as [string, number][]).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{formatNumber(value)}</dd></div>)}</dl></section></div>
    </>}
  </section>;
}

function accessClass(status: string) { return `access-chip access-${status}`; }

export function AdminUsersPage() {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get("page") || 1));
  const [data, setData] = useState<Awaited<ReturnType<typeof adminApi.users>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const appliedSearch = params.get("search") || "";
  const roleFilter = params.get("role") || "all";
  const statusFilter = params.get("status") || "all";
  const [search, setSearch] = useState(appliedSearch);
  useEffect(() => setSearch(appliedSearch), [appliedSearch]);
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      setData(await adminApi.users({
        page,
        page_size: 20,
        search: appliedSearch || undefined,
        role: roleFilter === "all" ? undefined : roleFilter as "learner" | "admin",
        status: statusFilter === "all" ? undefined : statusFilter as AccountStatus,
      }));
    }
    catch (cause) { setError(cause instanceof ApiError ? cause.message : "Could not load users."); }
    finally { setLoading(false); }
  }, [page, appliedSearch, roleFilter, statusFilter]);
  useEffect(() => { void load(); }, [load]);
  const changePage = (nextPage: number) => { const next = new URLSearchParams(params); if (nextPage > 1) next.set("page", String(nextPage)); else next.delete("page"); setParams(next); };
  const applyFilters = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next = new URLSearchParams(params);
    const cleanSearch = search.trim();
    if (cleanSearch) next.set("search", cleanSearch); else next.delete("search");
    next.delete("page");
    setParams(next);
  };
  const updateFilter = (key: "role" | "status", value: string) => {
    const next = new URLSearchParams(params);
    if (value === "all") next.delete(key); else next.set(key, value);
    next.delete("page");
    setParams(next);
  };
  return <section className="admin-section">
    <PageHeader eyebrow="ACCESS CONTROL" title="User management" description="Review accounts and manage roles and access status. Search and filters apply across all accounts." action={<Link className="button button-secondary button-small" to="/admin/audit-logs">View audit logs ↗</Link>} />
    <form className="card admin-filter-bar" onSubmit={applyFilters}><label className="admin-search"><span aria-hidden="true">⌕</span><input aria-label="Search users" placeholder="Search name, handle, or email" value={search} onChange={(event) => setSearch(event.target.value)} /></label><label className="admin-select-label">Role<select value={roleFilter} onChange={(event) => updateFilter("role", event.target.value)}><option value="all">All roles</option><option value="learner">Learner</option><option value="admin">Admin</option></select></label><label className="admin-select-label">Status<select value={statusFilter} onChange={(event) => updateFilter("status", event.target.value)}><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option><option value="suspended">Suspended</option></select></label><button className="button button-secondary button-small" type="submit">Search</button></form>
    {loading ? <LoadingState label="Loading user accounts" /> : error ? <ErrorState message={error} onRetry={() => void load()} /> : data && <section className="card admin-table-card"><div className="admin-table-head"><span>{formatNumber(data.total)} matching account{data.total === 1 ? "" : "s"}</span><span>Server page {data.page} · {data.page_size} per page</span></div>{data.items.length ? <div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>ACCOUNT</th><th>ROLE</th><th>STATUS</th><th>RATING</th><th>CONTESTS</th><th>JOINED</th><th /></tr></thead><tbody>{data.items.map((item) => <UserRow key={item.id} user={item} />)}</tbody></table></div> : <EmptyState icon="⌕" title="No accounts match" description="Try a different search or filter." />}
      <AdminPagination page={data.page} totalPages={data.total_pages} onChange={changePage} /></section>}
  </section>;
}

function UserRow({ user }: { user: AdminUserSummary }) {
  return <tr><td><Link className="admin-account-link" to={`/admin/users/${encodeURIComponent(user.id)}`}><strong>{user.full_name}</strong><small>@{user.username} · {user.email}</small></Link></td><td><span className="admin-role-chip">{statusLabel(user.role)}</span></td><td><span className={accessClass(user.status)}>{statusLabel(user.status)}</span></td><td>{formatNumber(user.rating)}</td><td>{formatNumber(user.contests_participated)}</td><td>{formatDate(user.created_at, { year: "numeric", month: "short", day: "numeric" })}</td><td><Link className="text-link" to={`/admin/users/${encodeURIComponent(user.id)}`}>Details →</Link></td></tr>;
}

export function AdminUserDetailPage() {
  const { userId = "" } = useParams();
  const { user: actor } = useAuth();
  const [data, setData] = useState<AdminUserDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [saved, setSaved] = useState(false);
  const [status, setStatus] = useState<AccountStatus>("active");
  const [role, setRole] = useState<"learner" | "admin">("learner");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const isSelf = actor?.id === userId;
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { const result = await adminApi.user(userId); setData(result); setStatus(result.status); setRole(result.role); }
    catch (cause) { setError(cause instanceof ApiError ? cause.message : "Could not load account details."); }
    finally { setLoading(false); }
  }, [userId]);
  useEffect(() => { void load(); }, [load]);
  const save = async (event: FormEvent) => {
    event.preventDefault(); if (!data) return;
    setSaving(true); setSaveError(""); setSaved(false);
    try { const updated = await adminApi.updateUserAccess(userId, { status, role, reason: reason.trim() || undefined }); setData(updated); setStatus(updated.status); setRole(updated.role); setSaved(true); setReason(""); }
    catch (cause) { setSaveError(cause instanceof ApiError ? cause.message : "Access changes could not be saved."); }
    finally { setSaving(false); }
  };
  if (loading) return <section className="admin-section"><LoadingState label="Loading account detail" /></section>;
  if (error || !data) return <section className="admin-section"><ErrorState message={error || "Account not found."} onRetry={() => void load()} /></section>;
  return <section className="admin-section"><div className="admin-back-link"><Link className="text-link" to="/admin/users">← All users</Link></div><PageHeader eyebrow="ACCOUNT DETAIL" title={data.full_name} description={`@${data.username} · ${data.email}`} />
    <div className="admin-detail-grid"><section className="card admin-panel account-facts"><div className="admin-panel-heading"><div><span className="eyebrow">PROFILE RECORD</span><h2>Account information</h2></div><span className={accessClass(data.status)}>{statusLabel(data.status)}</span></div><dl>{([["User ID", data.id], ["Role", statusLabel(data.role)], ["Account active", data.is_active ? "Yes" : "No"], ["Member since", formatDate(data.created_at)], ["Last sign-in", formatDate(data.last_login_at)], ["Location", data.location || "Not provided"], ["Country", data.country_code || "Not provided"], ["Headline", data.headline || "Not provided"], ["Profile visibility", data.is_public ? "Public" : "Private"]] as [string, string][]).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>{data.bio && <p className="admin-user-bio">{data.bio}</p>}</section>
      <section className="card admin-panel"><div className="admin-panel-heading"><div><span className="eyebrow">ACCOUNT ACCESS</span><h2>Role and status</h2></div></div>{isSelf ? <div className="admin-self-lock-note">Your own role and account status controls are disabled to prevent admin lockout.</div> : <form className="admin-access-form" onSubmit={save}><label className="admin-field">Role<select value={role} onChange={(event) => setRole(event.target.value as "learner" | "admin")}><option value="learner">Learner</option><option value="admin">Admin</option></select></label><label className="admin-field">Account status<select value={status} onChange={(event) => setStatus(event.target.value as AccountStatus)}><option value="active">Active</option><option value="inactive">Inactive</option><option value="suspended">Suspended</option></select></label><label className="admin-field">Reason <span>optional, up to 300 characters</span><textarea className="text-input text-area" maxLength={300} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Record why access is changing" /></label>{saveError && <div className="form-alert form-alert-error" role="alert">{saveError}</div>}{saved && <div className="success-alert" role="status">Account access updated.</div>}<button className="button button-primary" disabled={saving}>{saving ? "Saving…" : "Save access changes"}</button></form>}</section></div>
    <section className="admin-stat-grid admin-user-stat-grid">{([["Problems solved", data.problems_solved_count], ["Submissions", data.total_submissions_count], ["Accepted", data.accepted_submissions_count], ["Contests", data.contests_participated], ["Contest wins", data.contest_wins_count], ["Current streak", data.current_streak]] as [string, number][]).map(([label, value]) => <article className="admin-stat card" key={label}><span>{label}</span><strong>{formatNumber(value)}</strong></article>)}</section>
  </section>;
}

export function AdminAuditLogsPage() {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get("page") || 1));
  const [data, setData] = useState<Awaited<ReturnType<typeof adminApi.auditLogs>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(async () => { setLoading(true); setError(""); try { setData(await adminApi.auditLogs({ page, page_size: 25 })); } catch (cause) { setError(cause instanceof ApiError ? cause.message : "Could not load audit logs."); } finally { setLoading(false); } }, [page]);
  useEffect(() => { void load(); }, [load]);
  const changePage = (nextPage: number) => { const next = new URLSearchParams(params); if (nextPage > 1) next.set("page", String(nextPage)); else next.delete("page"); setParams(next); };
  return <section className="admin-section"><PageHeader eyebrow="REVIEW / AUDIT" title="Audit logs" description="Recorded administrative actions, actor, target, and available request metadata." />{loading ? <LoadingState label="Loading audit records" /> : error ? <ErrorState message={error} onRetry={() => void load()} /> : data && <section className="card admin-panel"><div className="admin-table-head"><span>{formatNumber(data.total)} recorded event{data.total === 1 ? "" : "s"}</span><span>Newest first</span></div>{data.items.length ? <AuditRows items={data.items} /> : <EmptyState icon="⌁" title="No audit logs yet" description="No audit records are available." />}<AdminPagination page={data.page} totalPages={data.total_pages} onChange={changePage} /></section>}</section>;
}
