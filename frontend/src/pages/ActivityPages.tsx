import { Link } from "react-router";
import { PageHeader } from "../components/PageHeader";
import { EmptyState, ErrorState, LoadingState } from "../components/States";
import { useProfileData } from "../hooks/useProfileData";
import { formatDate, formatNumber, statusLabel } from "../lib/format";

export function MyContestsPage() {
  const { profile, isLoading, error, reload } = useProfileData();
  if (isLoading) return <div className="page-wrap"><LoadingState label="Loading your contest history" /></div>;
  if (error || !profile) return <div className="page-wrap"><ErrorState message={error || "Your profile isn’t available right now."} onRetry={() => void reload()} /></div>;

  return (
    <div className="page-wrap activity-page">
      <PageHeader eyebrow="YOUR COMPETITION RECORD" title="My contests" description="Your registered contests and score records from the platform." action={<Link className="button button-secondary" to="/contests">Explore contests <span aria-hidden="true">→</span></Link>} />
      <section className="card history-card">
        <div className="history-summary"><div><span className="eyebrow">REGISTRATIONS</span><strong>{formatNumber(profile.contest_history.length)}</strong></div><span className="summary-note">Based on your profile records</span></div>
        {profile.contest_history.length === 0 ? (
          <EmptyState icon="▤" title="No contests to show yet" description="When you register for a contest, it will appear here with its current status and any recorded results." action={<Link to="/contests" className="button button-primary">Browse contests</Link>} />
        ) : (
          <div className="contest-history-list">
            {profile.contest_history.map((contest) => (
              <article className="contest-history-row" key={contest.contest_id}>
                <div className="contest-date-block"><strong>{formatDate(contest.start_time, { day: "2-digit" })}</strong><span>{formatDate(contest.start_time, { month: "short", year: "numeric" })}</span></div>
                <div className="contest-history-main">
                  <div className="contest-title-row"><h2>{contest.title}</h2><span className={`status-chip status-${contest.status}`}>{statusLabel(contest.status)}</span></div>
                  <p>Registered {formatDate(contest.registered_at)} <span>·</span> {statusLabel(contest.registration_status)}</p>
                </div>
                <div className="contest-result-metrics">
                  <div><span>Solved</span><strong>{formatNumber(contest.problems_solved)}</strong></div>
                  <div><span>Score</span><strong>{formatNumber(contest.score)}</strong></div>
                  <div><span>Rank</span><strong>{contest.final_rank ? `#${formatNumber(contest.final_rank)}` : "—"}</strong></div>
                </div>
              </article>
            ))}
          </div>
        )}
        <p className="data-note">Contest results are populated from trusted judge records. No result is shown until the backend records it.</p>
      </section>
    </div>
  );
}

export function MyAchievementsPage() {
  const { profile, isLoading, error, reload } = useProfileData();
  if (isLoading) return <div className="page-wrap"><LoadingState label="Loading your achievements" /></div>;
  if (error || !profile) return <div className="page-wrap"><ErrorState message={error || "Your profile isn’t available right now."} onRetry={() => void reload()} /></div>;

  const points = profile.achievements.reduce((total, achievement) => total + achievement.points, 0);
  return (
    <div className="page-wrap activity-page">
      <PageHeader eyebrow="MILESTONES & MOMENTUM" title="My achievements" description="Milestones you’ve unlocked through recorded platform activity." />
      <section className="card history-card">
        <div className="history-summary"><div><span className="eyebrow">UNLOCKED</span><strong>{formatNumber(profile.achievements.length)}</strong></div><div><span className="eyebrow">POINTS EARNED</span><strong>{formatNumber(points)}</strong></div><span className="summary-note">From achievement records on your profile</span></div>
        {profile.achievements.length === 0 ? (
          <EmptyState icon="✳" title="Your first achievement is waiting" description="Keep learning and practicing. Earned achievements will appear here when the platform records them." action={<Link className="button button-secondary" to="/dashboard">Back to dashboard</Link>} />
        ) : (
          <div className="achievement-grid">
            {profile.achievements.map((achievement) => (
              <article className="achievement-card" key={achievement.id}>
                <div className="achievement-art"><span aria-hidden="true">✳</span></div>
                <div className="achievement-category">{statusLabel(achievement.category)}</div>
                <h2>{achievement.title}</h2>
                <p>{achievement.description}</p>
                <div className="achievement-card-foot"><span>+{formatNumber(achievement.points)} points</span><span>{achievement.unlocked_at ? `Unlocked ${formatDate(achievement.unlocked_at)}` : "Unlocked"}</span></div>
              </article>
            ))}
          </div>
        )}
        <p className="data-note">Only unlocked achievements returned by your profile service are displayed here.</p>
      </section>
    </div>
  );
}
