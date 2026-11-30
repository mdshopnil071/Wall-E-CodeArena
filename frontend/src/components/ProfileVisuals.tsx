import { useState, type CSSProperties } from "react";
import { Link } from "react-router";
import type { CodingStats, UserProfile } from "../types/api";
import { formatDate, formatNumber, initials } from "../lib/format";

export function Avatar({ name, url, size = "large" }: { name: string; url: string | null; size?: "small" | "large" }) {
  const [imageFailed, setImageFailed] = useState(false);
  return (
    <div className={`avatar avatar-${size}`}>
      {url && !imageFailed ? <img src={url} alt={`${name} avatar`} onError={() => setImageFailed(true)} /> : initials(name) || "W"}
    </div>
  );
}

export function ProfileIdentity({ profile, editable = false }: { profile: UserProfile; editable?: boolean }) {
  return (
    <section className="profile-identity card">
      <div className="profile-identity-main">
        <Avatar name={profile.full_name} url={profile.avatar_url} />
        <div className="profile-identity-copy">
          <div className="profile-name-row">
            <h2>{profile.full_name}</h2>
            <span className={`privacy-pill ${profile.is_public ? "public" : "private"}`}>
              <span aria-hidden="true">{profile.is_public ? "◉" : "◌"}</span>{profile.is_public ? "Public profile" : "Private profile"}
            </span>
          </div>
          <p className="profile-username">@{profile.username}</p>
          {profile.headline && <p className="profile-headline">{profile.headline}</p>}
          {profile.bio && <p className="profile-bio">{profile.bio}</p>}
          <div className="profile-meta">
            {profile.location && <span><i aria-hidden="true">⌖</i>{profile.location}</span>}
            <span><i aria-hidden="true">◷</i>Member since {formatDate(profile.member_since, { year: "numeric", month: "short" })}</span>
            {profile.github_url && <a href={profile.github_url} target="_blank" rel="noreferrer">GitHub <span aria-hidden="true">↗</span></a>}
            {profile.website_url && <a href={profile.website_url} target="_blank" rel="noreferrer">Website <span aria-hidden="true">↗</span></a>}
          </div>
        </div>
      </div>
      {editable && <Link className="button button-secondary" to="/profile/edit">Edit profile <span aria-hidden="true">↗</span></Link>}
    </section>
  );
}

export function StatCards({ stats }: { stats: CodingStats }) {
  const solvedTotal = stats.total_problems_solved;
  const difficultyStyle = solvedTotal
    ? {
        "--easy-share": `${(stats.easy_solved / solvedTotal) * 100}%`,
        "--medium-share": `${(stats.medium_solved / solvedTotal) * 100}%`,
        "--hard-share": `${(stats.hard_solved / solvedTotal) * 100}%`,
      } as CSSProperties
    : undefined;

  return (
    <div className="stats-grid">
      <article className="stat-card card">
        <div className="stat-topline"><span>Problems solved</span><span className="stat-icon green">✓</span></div>
        <strong className="stat-value">{formatNumber(solvedTotal)}</strong>
        <div className="difficulty-bar" style={difficultyStyle} aria-label={`Easy ${stats.easy_solved}, medium ${stats.medium_solved}, hard ${stats.hard_solved}`}>
          <span className="easy-segment" /><span className="medium-segment" /><span className="hard-segment" />
        </div>
        <div className="difficulty-legend">
          <span><i className="easy-dot" />Easy {formatNumber(stats.easy_solved)}</span>
          <span><i className="medium-dot" />Medium {formatNumber(stats.medium_solved)}</span>
          <span><i className="hard-dot" />Hard {formatNumber(stats.hard_solved)}</span>
        </div>
      </article>
      <article className="stat-card card">
        <div className="stat-topline"><span>Acceptance rate</span><span className="stat-icon blue">%</span></div>
        <strong className="stat-value">{stats.acceptance_rate.toFixed(1)}<small>%</small></strong>
        <p className="stat-caption">{formatNumber(stats.accepted_submissions)} accepted of {formatNumber(stats.total_submissions)} submissions</p>
        <div className="thin-progress"><span style={{ width: `${Math.min(100, Math.max(0, stats.acceptance_rate))}%` }} /></div>
      </article>
      <article className="stat-card card">
        <div className="stat-topline"><span>Contest rating</span><span className="stat-icon amber">↗</span></div>
        <strong className="stat-value">{formatNumber(stats.rating)}</strong>
        <p className="stat-caption">Peak {formatNumber(stats.peak_rating)}{stats.global_rank !== null ? ` · Rank #${formatNumber(stats.global_rank)}` : " · Rank not available"}</p>
        <p className="stat-footnote">{formatNumber(stats.contests_participated)} contests · {formatNumber(stats.contest_wins)} wins</p>
      </article>
      <article className="stat-card card">
        <div className="stat-topline"><span>Practice streak</span><span className="stat-icon amber">✳</span></div>
        <strong className="stat-value">{formatNumber(stats.current_streak)}<small> days</small></strong>
        <p className="stat-caption">Longest streak: {formatNumber(stats.longest_streak)} days</p>
        <p className="stat-footnote">Keep building your practice habit.</p>
      </article>
    </div>
  );
}

export function ActivityRows({ profile }: { profile: UserProfile }) {
  if (profile.recent_activity.length === 0) {
    return (
      <div className="table-empty">
        <span className="empty-icon small">⌁</span>
        <strong>No verified activity yet</strong>
        <p>Once the judge records submissions for your account, they’ll appear here.</p>
      </div>
    );
  }

  return (
    <div className="activity-list">
      {profile.recent_activity.slice(0, 6).map((activity) => (
        <div className="activity-row" key={activity.id}>
          <span className={`verdict-dot ${activity.verdict === "ACCEPTED" ? "accepted" : "other"}`} />
          <div className="activity-problem">
            <strong>{activity.problem_title || "Problem"}</strong>
            <span>{formatDate(activity.submitted_at, { year: "numeric", month: "short", day: "numeric" })}</span>
          </div>
          <span className={`verdict-label ${activity.verdict === "ACCEPTED" ? "accepted" : "other"}`}>{activity.verdict.replace(/_/g, " ")}</span>
          <span className="activity-language">{activity.language || "—"}</span>
        </div>
      ))}
    </div>
  );
}
