import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { EmptyState, ErrorState, LoadingState } from "../components/States";
import { PageHeader } from "../components/PageHeader";
import { adminContestApi, ApiError, contestApi } from "../lib/api";
import { formatDate, formatNumber, statusLabel } from "../lib/format";
import type { ContestCreateRequest, ContestDetail, ContestParticipantListResponse, ContestStatus, ContestUpdateRequest } from "../types/api";

const ADMIN_CONTEST_PAGE_SIZE = 10;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function toLocalDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function fromLocalDateTime(value: string): string { return new Date(value).toISOString(); }

function ContestAdminPagination({ page, totalPages, changePage }: { page: number; totalPages: number; changePage: (page: number) => void }) {
  if (totalPages <= 1) return null;
  return <div className="admin-pagination"><button className="button button-secondary button-small" disabled={page <= 1} onClick={() => changePage(page - 1)}>← Previous</button><span>Page <strong>{page}</strong> of {totalPages}</span><button className="button button-secondary button-small" disabled={page >= totalPages} onClick={() => changePage(page + 1)}>Next →</button></div>;
}

function ContestEditor({ initial, onCancel, onSaved }: { initial: ContestDetail | null; onCancel: () => void; onSaved: (contest: ContestDetail) => void }) {
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [allowLate, setAllowLate] = useState(initial?.allow_late_registration ?? false);
  const [form, setForm] = useState({
    title: initial?.title ?? "",
    slug: initial?.slug ?? "",
    short_description: initial?.short_description ?? "",
    description: initial?.description ?? "",
    rules: initial?.rules ?? "",
    scoring_type: (initial?.scoring_type ?? "standard_icpc") as ContestCreateRequest["scoring_type"],
    start_time: initial ? toLocalDateTime(initial.start_time) : "",
    end_time: initial ? toLocalDateTime(initial.end_time) : "",
    registration_deadline: initial ? toLocalDateTime(initial.registration_deadline) : "",
    max_participants: initial?.max_participants?.toString() ?? "",
    allow_registration_cancel: initial?.allow_registration_cancel ?? true,
  });
  const [validation, setValidation] = useState("");
  const setField = (key: keyof typeof form, value: string | boolean) => setForm((current) => ({ ...current, [key]: value }));
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setError(""); setValidation("");
    if (!form.start_time || !form.end_time || !form.registration_deadline) { setValidation("Enter all schedule times."); return; }
    const start = new Date(form.start_time).getTime(); const end = new Date(form.end_time).getTime(); const deadline = new Date(form.registration_deadline).getTime();
    if (!(end > start)) { setValidation("End time must be after start time."); return; }
    if (deadline > end) { setValidation("Registration deadline cannot be after the contest ends."); return; }
    if (!allowLate && deadline > start) { setValidation("Deadline must be on or before start time unless late registration is enabled."); return; }
    if (form.max_participants && (!Number.isInteger(Number(form.max_participants)) || Number(form.max_participants) < 1)) { setValidation("Participant limit must be a positive whole number."); return; }
    setSaving(true);
    const common = {
      title: form.title.trim(), short_description: form.short_description.trim(), description: form.description.trim(), rules: form.rules.trim(),
      scoring_type: form.scoring_type, start_time: fromLocalDateTime(form.start_time), end_time: fromLocalDateTime(form.end_time), registration_deadline: fromLocalDateTime(form.registration_deadline),
      max_participants: form.max_participants ? Number(form.max_participants) : null, allow_late_registration: allowLate, allow_registration_cancel: form.allow_registration_cancel,
    };
    try {
      const saved = initial
        ? await adminContestApi.update(initial.id, { ...common, max_participants: form.max_participants ? Number(form.max_participants) : undefined } as ContestUpdateRequest)
        : await adminContestApi.create({ ...common, slug: form.slug.trim() || undefined, is_published: false });
      onSaved(saved);
    } catch (cause) { setError(cause instanceof ApiError ? cause.message : "Contest could not be saved."); }
    finally { setSaving(false); }
  };

  return <form className="card admin-panel contest-editor" onSubmit={(event) => void submit(event)}>
    <div className="admin-panel-heading"><div><span className="eyebrow">{initial ? "EDIT CONTEST" : "NEW CONTEST"}</span><h2>{initial ? initial.title : "Create a contest draft"}</h2></div><button className="icon-button" type="button" onClick={onCancel} aria-label="Close editor">×</button></div>
    <p className="admin-help-text">New contests are created as drafts. Link at least one problem before publishing. Schedule values are sent to the API as UTC.</p>
    <div className="admin-contest-form-grid">
      <label className="admin-field">Title<input className="text-input" minLength={3} maxLength={200} required value={form.title} onChange={(event) => setField("title", event.target.value)} /></label>
      {!initial && <label className="admin-field">Slug <span>optional</span><input className="text-input" minLength={3} maxLength={160} value={form.slug} onChange={(event) => setField("slug", event.target.value)} /></label>}
      <label className="admin-field admin-field-wide">Short description<input className="text-input" minLength={5} maxLength={500} required value={form.short_description} onChange={(event) => setField("short_description", event.target.value)} /></label>
      <label className="admin-field">Start time<input className="text-input" type="datetime-local" required value={form.start_time} onChange={(event) => setField("start_time", event.target.value)} /></label>
      <label className="admin-field">End time<input className="text-input" type="datetime-local" required value={form.end_time} onChange={(event) => setField("end_time", event.target.value)} /></label>
      <label className="admin-field">Registration deadline<input className="text-input" type="datetime-local" required value={form.registration_deadline} onChange={(event) => setField("registration_deadline", event.target.value)} /></label>
      <label className="admin-field">Participant limit <span>blank means unlimited for new contests</span><input className="text-input" type="number" min="1" max="100000" value={form.max_participants} onChange={(event) => setField("max_participants", event.target.value)} /></label>
      <label className="admin-field">Scoring type<select value={form.scoring_type} onChange={(event) => setField("scoring_type", event.target.value)}><option value="standard_icpc">Standard ICPC</option><option value="ioi_points">IOI points</option><option value="time_bonus">Time bonus</option></select></label>
      <label className="admin-check"><input type="checkbox" checked={allowLate} onChange={(event) => setAllowLate(event.target.checked)} /><span>Allow late registration while contest is active</span></label>
      <label className="admin-check"><input type="checkbox" checked={form.allow_registration_cancel} onChange={(event) => setField("allow_registration_cancel", event.target.checked)} /><span>Allow registration cancellation before start</span></label>
      <label className="admin-field admin-field-wide">Description<textarea className="text-input text-area" minLength={10} maxLength={10000} required value={form.description} onChange={(event) => setField("description", event.target.value)} /></label>
      <label className="admin-field admin-field-wide">Rules<textarea className="text-input text-area" minLength={5} maxLength={10000} required value={form.rules} onChange={(event) => setField("rules", event.target.value)} /></label>
    </div>
    {validation && <div className="form-alert form-alert-error" role="alert">{validation}</div>}{error && <div className="form-alert form-alert-error" role="alert">{error}</div>}
    {initial?.max_participants && !form.max_participants && <p className="admin-help-text">This API does not support clearing an existing participant limit; the saved limit will be preserved.</p>}
    <div className="form-actions"><button className="button button-secondary" type="button" onClick={onCancel}>Close</button><button className="button button-primary" disabled={saving}>{saving ? "Saving…" : initial ? "Save contest" : "Create draft"}</button></div>
  </form>;
}

export function AdminContestsPage() {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get("page") || 1));
  const status = (params.get("status") || "") as ContestStatus | "";
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [list, setList] = useState<Awaited<ReturnType<typeof contestApi.list>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<ContestDetail | null>(null);
  const [selectedLoading, setSelectedLoading] = useState(false);
  const [selectedError, setSelectedError] = useState("");
  const [editing, setEditing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [participants, setParticipants] = useState<ContestParticipantListResponse | null>(null);
  const [participantsLoading, setParticipantsLoading] = useState(false);
  const [participantsError, setParticipantsError] = useState("");
  const [participantsPage, setParticipantsPage] = useState(1);
  const [problemId, setProblemId] = useState("");
  const [problemError, setProblemError] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelOpen, setCancelOpen] = useState(false);

  const loadList = useCallback(async () => { setLoading(true); setError(""); try { setList(await contestApi.list({ page, page_size: ADMIN_CONTEST_PAGE_SIZE, include_drafts: true, status: status || undefined, search: query || undefined, sort_by: "start_time", sort_order: "desc" })); } catch (cause) { setError(cause instanceof ApiError ? cause.message : "Could not load contests."); } finally { setLoading(false); } }, [page, query, status]);
  useEffect(() => { void loadList(); }, [loadList]);
  const loadSelected = useCallback(async (slug: string) => { setSelectedLoading(true); setSelectedError(""); setParticipants(null); setActionError(""); try { const detail = await contestApi.bySlug(slug); setSelected(detail); } catch (cause) { setSelectedError(cause instanceof ApiError ? cause.message : "Could not load contest details."); } finally { setSelectedLoading(false); } }, []);
  const loadParticipants = useCallback(async (contestId: string, nextPage = 1) => { setParticipantsLoading(true); setParticipantsError(""); try { setParticipants(await adminContestApi.participants(contestId, { page: nextPage, page_size: 20 })); setParticipantsPage(nextPage); } catch (cause) { setParticipantsError(cause instanceof ApiError ? cause.message : "Could not load registered participants."); } finally { setParticipantsLoading(false); } }, []);

  const searchSubmit = (event: FormEvent) => { event.preventDefault(); setQuery(search.trim()); const next = new URLSearchParams(params); next.delete("page"); setParams(next); };
  const filterStatus = (value: string) => { const next = new URLSearchParams(params); if (value) next.set("status", value); else next.delete("status"); next.delete("page"); setParams(next); };
  const changePage = (nextPage: number) => { const next = new URLSearchParams(params); if (nextPage > 1) next.set("page", String(nextPage)); else next.delete("page"); setParams(next); };

  const acceptSaved = (contest: ContestDetail) => { setSelected(contest); setEditing(false); setCreating(false); void loadList(); };
  const runAction = async (action: () => Promise<ContestDetail>) => { if (!selected) return; setActionBusy(true); setActionError(""); try { const updated = await action(); setSelected(updated); void loadList(); } catch (cause) { setActionError(cause instanceof ApiError ? cause.message : "The contest action could not be completed."); } finally { setActionBusy(false); } };
  const linkProblem = async (event: FormEvent) => { event.preventDefault(); setProblemError(""); if (!selected) return; if (!UUID_PATTERN.test(problemId.trim())) { setProblemError("Enter a valid problem UUID."); return; } setActionBusy(true); try { await adminContestApi.linkProblem(selected.id, problemId.trim()); setProblemId(""); await loadSelected(selected.slug); } catch (cause) { setProblemError(cause instanceof ApiError ? cause.message : "Problem could not be linked."); } finally { setActionBusy(false); } };
  const unlinkProblem = async (id: string) => { if (!selected || !window.confirm("Remove this problem from the contest?")) return; setActionBusy(true); setProblemError(""); try { await adminContestApi.unlinkProblem(selected.id, id); await loadSelected(selected.slug); } catch (cause) { setProblemError(cause instanceof ApiError ? cause.message : "Problem could not be unlinked."); } finally { setActionBusy(false); } };
  const submitCancel = async (event: FormEvent) => { event.preventDefault(); if (!selected || cancelReason.trim().length < 3) { setActionError("Enter a cancellation reason of at least 3 characters."); return; } setCancelOpen(false); await runAction(() => adminContestApi.cancel(selected.id, { reason: cancelReason.trim() })); setCancelReason(""); };
  const canEdit = selected && ["draft", "upcoming"].includes(selected.status);

  return <section className="admin-section admin-contests-section">
    <PageHeader eyebrow="SCHEDULE / CONTESTS" title="Contest management" description="Create drafts, maintain schedules and linked problem IDs, and review registered participants. Server rules remain authoritative." action={<button className="button button-primary button-small" onClick={() => { setSelected(null); setCreating(true); setEditing(false); }}>+ Create contest</button>} />
    <div className="card admin-filter-bar admin-contest-filters"><form className="admin-search-form" onSubmit={searchSubmit}><label className="admin-search"><span aria-hidden="true">⌕</span><input aria-label="Search contests" placeholder="Search title, slug, or summary" value={search} onChange={(event) => setSearch(event.target.value)} /></label><button className="button button-secondary button-small" type="submit">Search</button></form><label className="admin-select-label">Status<select value={status} onChange={(event) => filterStatus(event.target.value)}><option value="">All statuses</option><option value="draft">Draft</option><option value="upcoming">Upcoming</option><option value="ongoing">Ongoing</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select></label></div>
    {(creating || editing) && <ContestEditor key={creating ? "create" : selected?.id} initial={editing ? selected : null} onCancel={() => { setCreating(false); setEditing(false); }} onSaved={acceptSaved} />}
    <div className="admin-contest-layout"><section className="card admin-table-card admin-contest-list"><div className="admin-table-head"><span>{list ? `${formatNumber(list.total)} contests` : "Contests"}</span><span>Including drafts</span></div>{loading ? <LoadingState label="Loading contests" /> : error ? <ErrorState message={error} onRetry={() => void loadList()} /> : list?.items.length ? <><div className="admin-contest-rows">{list.items.map((contest) => <button type="button" key={contest.id} className={`admin-contest-row${selected?.id === contest.id ? " selected" : ""}`} onClick={() => { setCreating(false); setEditing(false); setCancelOpen(false); void loadSelected(contest.slug); }}><span><strong>{contest.title}</strong><small>{contest.slug}</small></span><span className={`contest-status status-${contest.status}`}>{statusLabel(contest.status)}</span><span className="admin-row-extra">{formatDate(contest.start_time, { month: "short", day: "numeric", year: "numeric" })}</span></button>)}</div><ContestAdminPagination page={list.page} totalPages={list.total_pages} changePage={changePage} /></> : <EmptyState title="No contests found" description="No contest records match the selected filter." />}</section>
      <section className="admin-contest-detail">{selectedLoading ? <LoadingState label="Loading contest details" /> : selectedError ? <ErrorState message={selectedError} onRetry={() => selected && void loadSelected(selected.slug)} /> : selected ? <>
        <div className="card admin-panel selected-contest-panel"><div className="admin-panel-heading"><div><span className="eyebrow">{selected.slug}</span><h2>{selected.title}</h2></div><span className={`contest-status status-${selected.status}`}>{statusLabel(selected.status)}</span></div><p className="admin-help-text">{selected.short_description}</p><div className="admin-contest-facts"><div><small>START</small><strong>{formatDate(selected.start_time, { timeZone: "UTC", year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })} UTC</strong></div><div><small>END</small><strong>{formatDate(selected.end_time, { timeZone: "UTC", year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })} UTC</strong></div><div><small>REGISTRATION</small><strong>{formatNumber(selected.participant_count)}{selected.max_participants ? ` / ${formatNumber(selected.max_participants)}` : ""}</strong></div></div>
          <div className="admin-action-row">{canEdit && <button className="button button-secondary button-small" onClick={() => { setCreating(false); setEditing(true); }}>Edit</button>}{selected.status === "draft" && !selected.is_cancelled && <button className="button button-primary button-small" disabled={actionBusy} onClick={() => void runAction(() => adminContestApi.publish(selected.id))}>Publish</button>}{selected.is_published && selected.status === "upcoming" && <button className="button button-secondary button-small" disabled={actionBusy} onClick={() => void runAction(() => adminContestApi.unpublish(selected.id))}>Unpublish</button>}{["draft", "upcoming"].includes(selected.status) && !selected.is_cancelled && <button className="button button-danger button-small" disabled={actionBusy} onClick={() => setCancelOpen((open) => !open)}>Cancel contest</button>}<Link className="text-link" to={`/contests/${encodeURIComponent(selected.slug)}`}>Open public details ↗</Link></div>
          {actionError && <div className="form-alert form-alert-error" role="alert">{actionError}</div>}{cancelOpen && <form className="cancel-contest-form" onSubmit={(event) => void submitCancel(event)}><label className="admin-field">Cancellation reason<input className="text-input" minLength={3} maxLength={500} required value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} /></label><button className="button button-danger button-small" disabled={actionBusy}>Confirm cancellation</button></form>}
        </div>
        <div className="card admin-panel admin-problems-panel"><div className="admin-panel-heading"><div><span className="eyebrow">PERSON A PROBLEM REFERENCES</span><h2>Linked problems <span className="count-bubble">{selected.problem_ids.length}</span></h2></div></div><p className="admin-help-text">Problem records remain owned by the judge module. Only their UUID association is managed here.</p>{canEdit && <form className="problem-link-form" onSubmit={(event) => void linkProblem(event)}><input className="text-input" aria-label="Problem UUID" placeholder="Problem UUID" value={problemId} onChange={(event) => setProblemId(event.target.value)} /><button className="button button-secondary button-small" disabled={actionBusy}>Link ID</button></form>}{problemError && <div className="form-alert form-alert-error" role="alert">{problemError}</div>}{selected.problem_ids.length ? <ul className="admin-problem-list">{selected.problem_ids.map((id) => <li key={id}><code>{id}</code>{canEdit && <button className="button button-quiet button-small" disabled={actionBusy} onClick={() => void unlinkProblem(id)}>Unlink</button>}</li>)}</ul> : <p className="admin-empty-note">No problem IDs are linked. A draft requires at least one before it can be published.</p>}</div>
        <div className="card admin-panel admin-participants-panel"><div className="admin-panel-heading"><div><span className="eyebrow">REGISTRATION ROSTER</span><h2>Participants</h2></div><button className="button button-secondary button-small" onClick={() => void loadParticipants(selected.id, 1)}>Load participants</button></div>{participantsLoading ? <LoadingState label="Loading registered participants" /> : participantsError ? <ErrorState message={participantsError} onRetry={() => void loadParticipants(selected.id, participantsPage)} /> : participants ? participants.items.length ? <><div className="admin-participant-list">{participants.items.map((person) => <div className="admin-participant-row" key={person.id}><span><strong>{person.full_name}</strong><small>@{person.username}</small></span><span>{formatNumber(person.score)} pts</span><span>{formatNumber(person.problems_solved)} solved</span><span>{formatDate(person.registered_at, { month: "short", day: "numeric", year: "numeric" })}</span></div>)}</div><ContestAdminPagination page={participants.page} totalPages={participants.total_pages} changePage={(next) => void loadParticipants(selected.id, next)} /></> : <EmptyState title="No registered participants" description="The API returned no active registrations for this contest." /> : <p className="admin-empty-note">Load the roster to view registered participants.</p>}</div>
      </> : <EmptyState icon="▤" title="Select a contest" description="Choose a contest from the list to manage its schedule, problem references, and participants." />}</section>
    </div>
  </section>;
}
