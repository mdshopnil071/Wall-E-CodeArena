import { Link } from "react-router";
import { PageHeader } from "../components/PageHeader";
import { ActivityRows, StatCards } from "../components/ProfileVisuals";
import { EmptyState, ErrorState, LoadingState } from "../components/States";
import { useAuth } from "../auth/AuthProvider";
import { useProfileData } from "../hooks/useProfileData";
import { formatDate } from "../lib/format";

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export function DashboardPage() {
  const { user } = useAuth();
  const { profile, isLoading, error, reload } = useProfileData();

  if (isLoading) return <div className="page-wrap"><LoadingState label="Loading your dashboard" /></div>;
  if (error || !profile) return <div className="page-wrap"><ErrorState message={error || "Your profile isn’t available right now."} onRetry={() => void reload()} /></div>;

  const firstName = profile.full_name.trim().split(/\s+/)[0] || user?.username || "there";
  return (
    <div className="page-wrap dashboard-page">
      <PageHeader
        eyebrow="YOUR PRACTICE SPACE"
        title={`${greeting()}, ${firstName}.`}
        description="Your progress, verified from your CodeArena activity. Keep taking the next small step."
        action={<Link className="button button-secondary" to="/profile/edit">Edit profile <span aria-hidden="true">↗</span></Link>}
      />

      <section className="dashboard-banner card">
        <div className="banner-copy">
          <span className="banner-tag"><span className="banner-tag-dot" />LEARNER DASHBOARD</span>
          <h2>Make each attempt<br /><span>count.</span></h2>
          <p>CodeArena records your progress from verified judge results. Your dashboard will grow as you practice.</p>
          <div className="banner-links">
            <Link to="/problems" className="button button-primary">Explore problems <span aria-hidden="true">→</span></Link>
            <Link to="/profile" className="text-link">View your profile <span aria-hidden="true">↗</span></Link>
          </div>
        </div>
        <div className="banner-side" aria-hidden="true">
          <div className="banner-grid" />
          <div className="bracket-art"><span>{"{"}</span><i>solve</i><span>{"}"}</span></div>
          <div className="banner-index">W / 01</div>
        </div>
      </section>

      <section className="dashboard-section">
        <div className="section-heading">
          <div><span className="eyebrow">REAL WORK, REAL SIGNAL</span><h2>Your stats</h2></div>
          <span className="section-source">From your profile record</span>
        </div>
        <StatCards stats={profile.stats} />
        {profile.stats.total_submissions === 0 && (
          <p className="quiet-note">Your stats are at their starting values. Verified submission records will appear here when you practice.</p>
        )}
      </section>

      <div className="dashboard-columns">
        <section className="card content-card">
          <div className="card-heading">
            <div><span className="eyebrow">RECENT SUBMISSIONS</span><h2>Activity</h2></div>
            <span className="heading-mark">⌁</span>
          </div>
          <ActivityRows profile={profile} />
        </section>

        <section className="card content-card">
          <div className="card-heading">
            <div><span className="eyebrow">YOUR JOURNEY</span><h2>At a glance</h2></div>
            <span className="heading-mark">↗</span>
          </div>
          <div className="glance-list">
            <div><span>Achievements unlocked</span><strong>{profile.achievements.length}</strong></div>
            <div><span>Contest registrations</span><strong>{profile.contest_history.length}</strong></div>
            <div><span>Profile visibility</span><strong>{profile.is_public ? "Public" : "Private"}</strong></div>
            <div><span>Member since</span><strong>{formatDate(profile.member_since, { year: "numeric", month: "short" })}</strong></div>
          </div>
          <div className="glance-links">
            <Link to="/my-achievements">View achievements <span aria-hidden="true">→</span></Link>
            <Link to="/my-contests">View contest history <span aria-hidden="true">→</span></Link>
          </div>
        </section>
      </div>

      <section className="card content-card dashboard-contests">
        <div className="card-heading">
          <div><span className="eyebrow">COMPETITION HISTORY</span><h2>Your contests</h2></div>
          <Link className="text-link" to="/my-contests">All contests <span aria-hidden="true">→</span></Link>
        </div>
        {profile.contest_history.length === 0 ? (
          <EmptyState
            icon="▤"
            title="No contest activity yet"
            description="When you register for a contest, its status and verified results will show up here."
            action={<Link className="button button-secondary" to="/contests">Explore contests</Link>}
          />
        ) : (
          <div className="contest-preview-list">
            {profile.contest_history.slice(0, 3).map((contest) => (
              <div className="contest-preview-row" key={contest.contest_id}>
                <span className="contest-symbol">C</span>
                <div className="contest-preview-title"><strong>{contest.title}</strong><span>{formatDate(contest.start_time)}</span></div>
                <span className={`status-chip status-${contest.status}`}>{contest.status}</span>
                <span className="contest-preview-score">{contest.problems_solved} solved</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
