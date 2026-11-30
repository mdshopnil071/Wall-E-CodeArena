import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { useAuth } from "../auth/AuthProvider";
import { EmptyState, ErrorState, LoadingState } from "../components/States";
import { PageHeader } from "../components/PageHeader";
import { ApiError, contestApi, leaderboardApi } from "../lib/api";
import { formatDate, formatNumber, statusLabel } from "../lib/format";
import type { ContestDetail, ContestStatus, ContestSummary, LeaderboardEntry, LeaderboardResponse, LeaderboardScope } from "../types/api";

const PAGE_SIZE = 10;

function utcDate(value: string): string {
  return formatDate(value, { timeZone: "UTC", year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function contestStatusClass(status: ContestStatus): string {
  return `contest-status status-${status}`;
}

function ContestCountdown({ contest, serverTime }: { contest: Pick<ContestDetail, "start_time" | "end_time" | "status">; serverTime: string }) {
  const [remaining, setRemaining] = useState(0);
  useEffect(() => {
    const serverAtLoad = new Date(serverTime).getTime();
    const clientAtLoad = Date.now();
    const update = () => {
      const serverNow = serverAtLoad + (Date.now() - clientAtLoad);
      const target = contest.status === "ongoing" ? new Date(contest.end_time).getTime() : new Date(contest.start_time).getTime();
      setRemaining(Math.max(0, target - serverNow));
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [contest.end_time, contest.start_time, contest.status, serverTime]);
  if (contest.status !== "upcoming" && contest.status !== "ongoing") return <span className="contest-countdown">Schedule in UTC</span>;
  const totalSeconds = Math.floor(remaining / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const clock = `${String(hours).padStart(2, "0")}h ${String(minutes).padStart(2, "0")}m ${String(seconds).padStart(2, "0")}s`;
  return <span className="contest-countdown">{contest.status === "ongoing" ? "Ends in" : "Starts in"} {days ? `${days}d ` : ""}{clock}</span>;
}

function ContestCard({ contest, serverTime }: { contest: ContestSummary; serverTime: string }) {
  return (
    <article className="card contest-card">
      <div className="contest-card-top"><span className={contestStatusClass(contest.status)}>{statusLabel(contest.status)}</span><ContestCountdown contest={contest} serverTime={serverTime} /></div>
      <div className="contest-card-copy"><h2><Link to={`/contests/${encodeURIComponent(contest.slug)}`}>{contest.title}</Link></h2><p>{contest.short_description}</p></div>
      <div className="contest-card-meta">
        <span><small>STARTS</small>{utcDate(contest.start_time)} UTC</span>
        <span><small>DURATION</small>{contest.duration_minutes} min</span>
        <span><small>PARTICIPANTS</small>{formatNumber(contest.participant_count)}{contest.max_participants ? ` / ${formatNumber(contest.max_participants)}` : ""}</span>
      </div>
      <div className="contest-card-bottom"><span>{statusLabel(contest.scoring_type)}</span><Link className="text-link" to={`/contests/${encodeURIComponent(contest.slug)}`}>Contest details <span aria-hidden="true">→</span></Link></div>
    </article>
  );
}

export function ContestListPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawStatus = searchParams.get("status");
  const status = rawStatus && ["upcoming", "ongoing", "completed"].includes(rawStatus) ? rawStatus as Exclude<ContestStatus, "draft"> : undefined;
  const page = Math.max(1, Number(searchParams.get("page") || 1));
  const [searchInput, setSearchInput] = useState(searchParams.get("search") ?? "");
  const [sortBy, setSortBy] = useState(searchParams.get("sort_by") || "start_time");
  const [sortOrder, setSortOrder] = useState(searchParams.get("sort_order") || "asc");
  const [payload, setPayload] = useState<Awaited<ReturnType<typeof contestApi.list>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await contestApi.list({ status, search: searchParams.get("search") || undefined, sort_by: sortBy as "title" | "start_time" | "end_time" | "created_at", sort_order: sortOrder as "asc" | "desc", page, page_size: PAGE_SIZE });
      setPayload(response);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not load contests.");
    } finally {
      setLoading(false);
    }
  }, [page, searchParams, sortBy, sortOrder, status]);

  useEffect(() => { void load(); }, [load]);

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    const next = new URLSearchParams(searchParams);
    if (searchInput.trim()) next.set("search", searchInput.trim()); else next.delete("search");
    next.delete("page");
    setSearchParams(next);
  };
  const changeStatus = (nextStatus: string) => {
    const next = new URLSearchParams(searchParams);
    if (nextStatus) next.set("status", nextStatus); else next.delete("status");
    next.delete("page");
    setSearchParams(next);
  };
  const changePage = (nextPage: number) => {
    const next = new URLSearchParams(searchParams);
    if (nextPage > 1) next.set("page", String(nextPage)); else next.delete("page");
    setSearchParams(next);
  };

  return (
    <div className="page-wrap contest-page">
      <PageHeader eyebrow="ARENA / SCHEDULE" title="Contests" description="Find a scheduled contest, review its rules, and register. Registration eligibility is confirmed by the server." action={<Link className="button button-secondary" to="/leaderboard">View leaderboards <span aria-hidden="true">↗</span></Link>} />
      <section className="contest-toolbar card" aria-label="Contest filters">
        <div className="contest-filter-tabs" role="group" aria-label="Filter contests by status">
          {[ ["", "All contests"], ["upcoming", "Upcoming"], ["ongoing", "Ongoing"], ["completed", "Completed"] ].map(([value, label]) => <button key={value} className={`filter-tab${(status ?? "") === value ? " selected" : ""}`} onClick={() => changeStatus(value)}>{label}</button>)}
        </div>
        <form className="contest-filter-form" onSubmit={submitSearch}>
          <label className="contest-search"><span aria-hidden="true">⌕</span><input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="Search contests" aria-label="Search contests" /><button className="button button-small button-secondary" type="submit">Search</button></label>
          <label className="contest-sort">Sort by<select value={sortBy} onChange={(event) => setSortBy(event.target.value)}><option value="start_time">Start time</option><option value="end_time">End time</option><option value="title">Title</option><option value="created_at">Recently added</option></select></label>
          <button className="button button-small button-quiet" type="button" onClick={() => setSortOrder(sortOrder === "asc" ? "desc" : "asc")} aria-label={`Sort ${sortOrder === "asc" ? "descending" : "ascending"}`}>{sortOrder === "asc" ? "↑ Ascending" : "↓ Descending"}</button>
        </form>
      </section>
      {loading ? <LoadingState label="Loading contests" /> : error ? <ErrorState message={error} onRetry={() => void load()} /> : payload?.items.length ? <>
        <div className="contest-result-line"><span>{formatNumber(payload.total)} contest{payload.total === 1 ? "" : "s"}</span><span>Schedule and countdowns use server UTC time</span></div>
        <div className="contest-grid">{payload.items.map((contest) => <ContestCard key={contest.id} contest={contest} serverTime={payload.server_time} />)}</div>
        <Pagination page={payload.page} totalPages={payload.total_pages} onPage={changePage} />
      </> : <EmptyState icon="◷" title="No contests found" description="There are no published contests matching these filters yet." action={searchParams.size > 0 ? <button className="button button-secondary button-small" onClick={() => { setSearchInput(""); setSearchParams({}); }}>Clear filters</button> : undefined} />}
    </div>
  );
}

function Pagination({ page, totalPages, onPage }: { page: number; totalPages: number; onPage: (page: number) => void }) {
  if (totalPages <= 1) return null;
  return <div className="contest-pagination"><button className="button button-secondary button-small" disabled={page <= 1} onClick={() => onPage(page - 1)}>← Previous</button><span>Page <strong>{page}</strong> of {totalPages}</span><button className="button button-secondary button-small" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>Next →</button></div>;
}

function LeaderboardTable({ data, loading, error, page, onPage, retry, currentUserId }: { data: LeaderboardResponse | null; loading: boolean; error: string; page: number; onPage: (page: number) => void; retry: () => void; currentUserId?: string }) {
  if (loading) return <LoadingState label="Loading trusted standings" />;
  if (error) return <ErrorState message={error} onRetry={retry} />;
  if (!data || (!data.items.length && !data.current_user_entry)) return <EmptyState icon="⌁" title="No standings yet" description="The leaderboard will show verified scores after trusted judge records are available." />;
  return <>
    {data.current_user_entry && !data.items.some((entry) => entry.user_id === currentUserId) && <div className="your-rank-banner"><span>Your current rank</span><strong>#{formatNumber(data.current_user_entry.rank)}</strong><span>{formatNumber(data.current_user_entry.total_score)} pts · {data.current_user_entry.username}</span></div>}
    {data.items.length === 0 ? <EmptyState title="No entries on this page" description="Your rank is outside this page. Use the page controls to explore the standings." /> : <div className="leaderboard-table-wrap"><table className="leaderboard-table"><thead><tr><th>RANK</th><th>COMPETITOR</th><th>SCORE</th><th>SOLVED</th><th>RATING</th><th>STREAK</th></tr></thead><tbody>{data.items.map((entry) => <LeaderboardRow key={entry.user_id} entry={entry} highlighted={entry.is_current_user || entry.user_id === currentUserId} />)}</tbody></table></div>}
    <div className="contest-result-line leaderboard-foot"><span>{formatNumber(data.total)} ranked competitor{data.total === 1 ? "" : "s"}</span><span>Updated {formatDate(data.generated_at, { hour: "2-digit", minute: "2-digit" })}</span></div>
    <Pagination page={page} totalPages={data.total_pages} onPage={onPage} />
  </>;
}

function LeaderboardRow({ entry, highlighted }: { entry: LeaderboardEntry; highlighted: boolean }) {
  return <tr className={highlighted ? "current-user-row" : ""}><td><span className={`rank-chip${entry.rank <= 3 ? ` rank-${entry.rank}` : ""}`}>#{formatNumber(entry.rank)}</span>{highlighted && <span className="you-tag">YOU</span>}</td><td><div className="rank-user">{entry.avatar_url ? <img src={entry.avatar_url} alt="" /> : <span className="rank-avatar-fallback">{entry.username.slice(0, 1).toUpperCase()}</span>}<span><strong>{entry.full_name}</strong><small>@{entry.username}{entry.country_code ? ` · ${entry.country_code}` : ""}</small></span></div></td><td className="rank-score">{formatNumber(entry.total_score)}</td><td>{formatNumber(entry.problems_solved)}</td><td>{formatNumber(entry.rating)}</td><td>{formatNumber(entry.current_streak)}d</td></tr>;
}

export function LeaderboardPage() {
  const [params, setParams] = useSearchParams();
  const scopeParam = params.get("scope");
  const scope: LeaderboardScope = ["weekly", "monthly", "contest"].includes(scopeParam ?? "") ? scopeParam as LeaderboardScope : "global";
  const contestId = params.get("contest") ?? "";
  const page = Math.max(1, Number(params.get("page") || 1));
  const { user } = useAuth();
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [contests, setContests] = useState<Awaited<ReturnType<typeof contestApi.list>>["items"]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [contestError, setContestError] = useState("");

  useEffect(() => {
    let active = true;
    void contestApi.list({ page_size: 100, sort_by: "start_time", sort_order: "desc" }).then((response) => { if (active) setContests(response.items); }).catch((cause) => { if (active) setContestError(cause instanceof ApiError ? cause.message : "Could not load contests for selection."); });
    return () => { active = false; };
  }, []);

  const load = useCallback(async () => {
    if (scope === "contest" && !contestId) { setData(null); setLoading(false); setError(""); return; }
    setLoading(true); setError("");
    try {
      const response = scope === "contest" ? await leaderboardApi.forContest(contestId, { page, page_size: PAGE_SIZE }) : await leaderboardApi.get(scope, { page, page_size: PAGE_SIZE });
      setData(response);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not load the leaderboard.");
      setData(null);
    } finally { setLoading(false); }
  }, [contestId, page, scope]);
  useEffect(() => { void load(); }, [load]);

  const selectScope = (nextScope: LeaderboardScope) => {
    const next = new URLSearchParams(params);
    next.set("scope", nextScope);
    next.delete("page");
    if (nextScope !== "contest") next.delete("contest");
    setParams(next);
  };
  const selectContest = (id: string) => {
    const next = new URLSearchParams(params);
    next.set("scope", "contest");
    if (id) next.set("contest", id); else next.delete("contest");
    next.delete("page");
    setParams(next);
  };
  const setPage = (nextPage: number) => { const next = new URLSearchParams(params); if (nextPage > 1) next.set("page", String(nextPage)); else next.delete("page"); setParams(next); };
  const selectedContest = useMemo(() => contests.find((contest) => contest.id === contestId), [contestId, contests]);

  return <div className="page-wrap leaderboard-page">
    <PageHeader eyebrow="ARENA / VERIFIED STANDINGS" title="Leaderboards" description="Standings are computed from trusted judge records. Scores and ranks are read-only here." />
    <div className="leaderboard-toolbar card"><div className="leaderboard-tabs" role="tablist" aria-label="Leaderboard period">{([ ["global", "Global"], ["weekly", "Weekly"], ["monthly", "Monthly"], ["contest", "Contest"] ] as [LeaderboardScope, string][]).map(([value, label]) => <button key={value} role="tab" aria-selected={scope === value} className={`filter-tab${scope === value ? " selected" : ""}`} onClick={() => selectScope(value)}>{label}</button>)}</div>{scope === "contest" && <label className="contest-select">Select contest<select value={contestId} onChange={(event) => selectContest(event.target.value)}><option value="">Choose a contest</option>{contests.map((contest) => <option key={contest.id} value={contest.id}>{contest.title} · {statusLabel(contest.status)}</option>)}</select></label>}</div>
    {contestError && !contests.length ? <ErrorState message={contestError} onRetry={() => { setContestError(""); void contestApi.list({ page_size: 100 }).then((response) => setContests(response.items)).catch((cause) => setContestError(cause instanceof Error ? cause.message : "Could not load contests.")); }} /> : null}
    <section className="card leaderboard-panel"><div className="leaderboard-panel-head"><div><span className="eyebrow">{scope === "contest" ? "CONTEST STANDINGS" : `${scope.toUpperCase()} STANDINGS`}</span><h2>{scope === "contest" ? data?.contest_title ?? selectedContest?.title ?? "Contest leaderboard" : `${statusLabel(scope)} leaderboard`}</h2></div>{data && <span className="data-stamp">AS OF {formatDate(data.generated_at, { timeZone: "UTC", hour: "2-digit", minute: "2-digit" })} UTC</span>}</div>
      {scope === "contest" && !contestId ? <EmptyState icon="▤" title="Choose a contest" description={contestError || "Select a contest to load its standings."} /> : <LeaderboardTable data={data} loading={loading} error={error} page={page} onPage={setPage} retry={() => void load()} currentUserId={user?.id} />}
    </section>
  </div>;
}

export function ContestDetailPage() {
  const { slug = "" } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [contest, setContest] = useState<ContestDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionLoading, setActionLoading] = useState(false);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [standing, setStanding] = useState<LeaderboardResponse | null>(null);
  const [standingLoading, setStandingLoading] = useState(false);
  const [standingError, setStandingError] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { setContest(await contestApi.bySlug(slug)); }
    catch (cause) { setError(cause instanceof ApiError ? cause.message : "Could not load this contest."); }
    finally { setLoading(false); }
  }, [slug]);
  useEffect(() => { void load(); }, [load]);

  const loadStanding = useCallback(async (page = 1) => {
    if (!contest) return;
    setStandingLoading(true); setStandingError("");
    try { setStanding(await leaderboardApi.forContest(contest.id, { page, page_size: PAGE_SIZE })); }
    catch (cause) { setStandingError(cause instanceof ApiError ? cause.message : "Could not load contest standings."); setStanding(null); }
    finally { setStandingLoading(false); }
  }, [contest]);
  useEffect(() => { if (showLeaderboard && contest) void loadStanding(); }, [showLeaderboard, contest, loadStanding]);

  const registrationAction = async (cancel: boolean) => {
    if (!user) { navigate("/login", { state: { from: `/contests/${encodeURIComponent(slug)}` } }); return; }
    if (!contest) return;
    setActionLoading(true); setActionError("");
    try {
      if (cancel) await contestApi.cancelRegistration(contest.id); else await contestApi.register(contest.id);
      await load();
    } catch (cause) { setActionError(cause instanceof ApiError ? cause.message : "Registration could not be updated."); }
    finally { setActionLoading(false); }
  };

  if (loading) return <div className="page-wrap"><LoadingState label="Loading contest details" /></div>;
  if (error || !contest) return <div className="page-wrap"><ErrorState message={error || "Contest not found."} onRetry={() => void load()} /></div>;

  const isRegistered = contest.registration_status === "registered";
  const canCancel = isRegistered && contest.allow_registration_cancel && contest.status === "upcoming";
  const canRegister = contest.can_register && !isRegistered;
  return <div className="page-wrap contest-detail-page">
    <div className="detail-back"><Link className="text-link" to="/contests">← All contests</Link><span className={contestStatusClass(contest.status)}>{statusLabel(contest.status)}</span><ContestCountdown contest={contest} serverTime={contest.server_time} /></div>
    <header className="contest-detail-hero card"><div><span className="eyebrow">{statusLabel(contest.scoring_type)} · {contest.duration_minutes} MINUTES</span><h1>{contest.title}</h1><p>{contest.short_description}</p><div className="contest-detail-actions">{canRegister ? <button className="button button-primary" disabled={actionLoading} onClick={() => void registrationAction(false)}>{actionLoading ? "Registering…" : "Register for contest"}</button> : canCancel ? <button className="button button-secondary" disabled={actionLoading} onClick={() => void registrationAction(true)}>{actionLoading ? "Cancelling…" : "Cancel registration"}</button> : isRegistered ? <span className="registration-confirmed">✓ You are registered</span> : user ? <span className="registration-note">Registration is not currently available.</span> : <button className="button button-primary" onClick={() => registrationAction(false)}>Sign in to register</button>}<button className="button button-secondary" onClick={() => { setShowLeaderboard((value) => !value); if (!showLeaderboard) document.getElementById("contest-standings")?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>{showLeaderboard ? "Hide standings" : contest.status === "ongoing" ? "Live standings" : "View standings"}</button></div>{actionError && <p className="form-alert form-alert-error" role="alert">{actionError}</p>}</div><div className="contest-detail-metrics"><div><small>REGISTERED</small><strong>{formatNumber(contest.participant_count)}{contest.max_participants ? ` / ${formatNumber(contest.max_participants)}` : ""}</strong></div><div><small>PROBLEMS LINKED</small><strong>{formatNumber(contest.problem_ids.length)}</strong></div><div><small>REGISTRATION DEADLINE</small><strong>{utcDate(contest.registration_deadline)} UTC</strong></div></div></header>
    <div className="contest-detail-grid"><section className="card detail-copy"><span className="eyebrow">OVERVIEW</span><h2>About this contest</h2><p>{contest.description}</p><div className="detail-schedule"><div><small>START</small><strong>{utcDate(contest.start_time)} UTC</strong></div><div><small>END</small><strong>{utcDate(contest.end_time)} UTC</strong></div><div><small>SCORING</small><strong>{statusLabel(contest.scoring_type)}</strong></div></div></section><section className="card detail-copy"><span className="eyebrow">CONTEST RULES</span><h2>Before you begin</h2><p className="preserve-lines">{contest.rules}</p></section></div>
    <section className="card linked-problems"><div className="section-heading"><div><span className="eyebrow">PROBLEM SET</span><h2>Linked problems <span className="count-bubble">{contest.problem_ids.length}</span></h2></div><span className="data-note">Problem details are provided by the judge module.</span></div>{contest.problem_ids.length ? <ol className="problem-id-list">{contest.problem_ids.map((id, index) => <li key={id}><span className="problem-order">{String(index + 1).padStart(2, "0")}</span><span>Problem reference</span><code>{id}</code><Link className="text-link" to={`/problems/${encodeURIComponent(id)}`}>Open problem <span aria-hidden="true">→</span></Link></li>)}</ol> : <EmptyState icon="⌘" title="Problem list not published" description="No linked problem references are available for this contest yet." />}</section>
    {showLeaderboard && <section className="card leaderboard-panel contest-standings" id="contest-standings"><div className="leaderboard-panel-head"><div><span className="eyebrow">{contest.status === "ongoing" ? "LIVE CONTEST" : "CONTEST"} STANDINGS</span><h2>{contest.title}</h2></div><span className="data-stamp">Verified results</span></div><LeaderboardTable data={standing} loading={standingLoading} error={standingError} page={standing?.page ?? 1} onPage={(page) => void loadStanding(page)} retry={() => void loadStanding()} currentUserId={user?.id} /></section>}
  </div>;
}
