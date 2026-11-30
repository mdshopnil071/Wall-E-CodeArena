import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router";
import { PageHeader } from "../components/PageHeader";
import { ActivityRows, ProfileIdentity, StatCards } from "../components/ProfileVisuals";
import { EmptyState, ErrorState, LoadingState } from "../components/States";
import { useProfileData } from "../hooks/useProfileData";
import { ApiError, authApi, profileApi } from "../lib/api";
import { formatDate } from "../lib/format";
import type { ProfileUpdateRequest } from "../types/api";

export function MyProfilePage() {
  const { profile, isLoading, error, reload } = useProfileData();
  const [shareMessage, setShareMessage] = useState("");
  const [passwords, setPasswords] = useState({ current: "", next: "", confirm: "" });
  const [passwordError, setPasswordError] = useState("");
  const [passwordSuccess, setPasswordSuccess] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);

  const shareProfile = async () => {
    if (!profile) return;
    const link = `${window.location.origin}/profile/${encodeURIComponent(profile.username)}`;
    try {
      await navigator.clipboard.writeText(link);
      setShareMessage("Profile link copied.");
    } catch {
      setShareMessage(link);
    }
  };

  const changePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPasswordError("");
    setPasswordSuccess("");
    if (passwords.next.length < 8 || !/[A-Za-z]/.test(passwords.next) || !/\d/.test(passwords.next)) {
      setPasswordError("Use at least 8 characters, including a letter and a number.");
      return;
    }
    if (passwords.next !== passwords.confirm) {
      setPasswordError("The new password and confirmation do not match.");
      return;
    }
    if (passwords.current === passwords.next) {
      setPasswordError("Choose a new password that differs from your current password.");
      return;
    }
    setChangingPassword(true);
    try {
      const result = await authApi.changePassword({ current_password: passwords.current, new_password: passwords.next, confirm_new_password: passwords.confirm });
      setPasswordSuccess(result.message || "Your password was changed.");
      setPasswords({ current: "", next: "", confirm: "" });
    } catch (cause) {
      setPasswordError(cause instanceof ApiError ? cause.message : "Could not change your password. Please try again.");
    } finally {
      setChangingPassword(false);
    }
  };

  if (isLoading) return <div className="page-wrap"><LoadingState label="Loading your profile" /></div>;
  if (error || !profile) return <div className="page-wrap"><ErrorState message={error || "Your profile isn’t available right now."} onRetry={() => void reload()} /></div>;

  return (
    <div className="page-wrap profile-page">
      <PageHeader eyebrow="YOUR DEVELOPER PROFILE" title="Your profile" description="A clear view of your public details and verified CodeArena progress." />
      <ProfileIdentity profile={profile} editable />
      <div className="profile-toolbar">
        <span className="profile-toolbar-note">{profile.email ? `Signed in as ${profile.email}` : "Your email is private."}</span>
        <button className="button button-quiet button-small" onClick={() => void shareProfile()}>Share profile <span aria-hidden="true">↗</span></button>
      </div>
      {shareMessage && <p className="inline-note" role="status">{shareMessage}</p>}

      <section className="card content-card password-settings">
        <div className="card-heading"><div><span className="eyebrow">ACCOUNT SECURITY</span><h2>Change password</h2></div></div>
        <p className="password-settings-note">Choose a password with at least 8 characters, including a letter and a number.</p>
        <form className="password-change-form" onSubmit={(event) => void changePassword(event)}>
          <div className="form-field"><label htmlFor="password-current">Current password</label><input className="text-input" id="password-current" type="password" autoComplete="current-password" value={passwords.current} onChange={(event) => setPasswords((value) => ({ ...value, current: event.target.value }))} required /></div>
          <div className="form-field"><label htmlFor="password-new">New password</label><input className="text-input" id="password-new" type="password" autoComplete="new-password" value={passwords.next} onChange={(event) => setPasswords((value) => ({ ...value, next: event.target.value }))} minLength={8} required /></div>
          <div className="form-field"><label htmlFor="password-confirm">Confirm new password</label><input className="text-input" id="password-confirm" type="password" autoComplete="new-password" value={passwords.confirm} onChange={(event) => setPasswords((value) => ({ ...value, confirm: event.target.value }))} minLength={8} required /></div>
          {passwordError && <div className="form-alert" role="alert">{passwordError}</div>}
          {passwordSuccess && <div className="success-alert" role="status">{passwordSuccess}</div>}
          <div className="form-actions"><button className="button button-primary" type="submit" disabled={changingPassword || !passwords.current || !passwords.next || !passwords.confirm}>{changingPassword ? "Updating…" : "Update password"}</button></div>
        </form>
      </section>

      <section className="dashboard-section">
        <div className="section-heading"><div><span className="eyebrow">VERIFIED ACTIVITY</span><h2>Progress summary</h2></div></div>
        <StatCards stats={profile.stats} />
      </section>

      <div className="dashboard-columns profile-details-grid">
        <section className="card content-card">
          <div className="card-heading"><div><span className="eyebrow">SUBMISSION HISTORY</span><h2>Recent activity</h2></div></div>
          <ActivityRows profile={profile} />
        </section>
        <section className="card content-card">
          <div className="card-heading"><div><span className="eyebrow">MILESTONES</span><h2>Achievements</h2></div><Link className="text-link" to="/my-achievements">View all <span aria-hidden="true">→</span></Link></div>
          {profile.achievements.length === 0 ? (
            <EmptyState icon="✳" title="Your first milestone is ahead" description="Achievements appear here when a real platform milestone is recorded." />
          ) : (
            <div className="achievement-mini-list">
              {profile.achievements.slice(0, 4).map((item) => (
                <div className="achievement-mini" key={item.id}><span className="achievement-icon">✳</span><span><strong>{item.title}</strong><small>{item.description}</small></span></div>
              ))}
            </div>
          )}
        </section>
      </div>
      <p className="data-note">{profile.stats.integration_note}</p>
    </div>
  );
}

interface EditableProfile {
  full_name: string;
  avatar_url: string;
  headline: string;
  bio: string;
  location: string;
  country_code: string;
  github_url: string;
  website_url: string;
  is_public: boolean;
}

const blankProfile: EditableProfile = {
  full_name: "",
  avatar_url: "",
  headline: "",
  bio: "",
  location: "",
  country_code: "",
  github_url: "",
  website_url: "",
  is_public: true,
};

export function EditProfilePage() {
  const { profile, isLoading, error, reload } = useProfileData();
  const [form, setForm] = useState<EditableProfile>(blankProfile);
  const [formError, setFormError] = useState("");
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setForm({
      full_name: profile.full_name,
      avatar_url: profile.avatar_url ?? "",
      headline: profile.headline ?? "",
      bio: profile.bio ?? "",
      location: profile.location ?? "",
      country_code: profile.country_code ?? "",
      github_url: profile.github_url ?? "",
      website_url: profile.website_url ?? "",
      is_public: profile.is_public,
    });
  }, [profile]);

  const setField = <K extends keyof EditableProfile>(field: K, value: EditableProfile[K]) => {
    setForm((current) => ({ ...current, [field]: value }));
    setSaved(false);
  };

  if (isLoading) return <div className="page-wrap"><LoadingState label="Loading profile settings" /></div>;
  if (error || !profile) return <div className="page-wrap"><ErrorState message={error || "Your profile isn’t available right now."} onRetry={() => void reload()} /></div>;

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError("");
    setSaved(false);
    if (form.full_name.trim().length < 2) {
      setFormError("Your name must be at least 2 characters.");
      return;
    }
    const cleanOptional = (value: string) => value.trim() || null;
    const payload: ProfileUpdateRequest = {
      full_name: form.full_name.trim().replace(/\s+/g, " "),
      avatar_url: cleanOptional(form.avatar_url),
      headline: cleanOptional(form.headline),
      bio: cleanOptional(form.bio),
      location: cleanOptional(form.location),
      country_code: cleanOptional(form.country_code),
      github_url: cleanOptional(form.github_url),
      website_url: cleanOptional(form.website_url),
      is_public: form.is_public,
    };
    setSaving(true);
    try {
      await profileApi.update(payload);
      setSaved(true);
      await reload();
    } catch (cause) {
      setFormError(cause instanceof ApiError ? cause.message : "Could not save your profile. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="page-wrap edit-profile-page">
      <PageHeader eyebrow="PROFILE SETTINGS" title="Edit your profile" description="Choose what other CodeArena members can see. Your stats are managed by verified platform activity." action={<Link to="/profile" className="button button-quiet">← Back to profile</Link>} />
      <form className="card edit-profile-form" onSubmit={(event) => void onSubmit(event)}>
        <section className="form-section">
          <div className="form-section-heading"><span className="form-section-number">01</span><div><h2>Profile details</h2><p>Make it easy for people to recognize you.</p></div></div>
          <div className="form-fields">
            <div className="form-field"><label htmlFor="profile-full-name">Display name</label><input className="text-input" id="profile-full-name" maxLength={120} value={form.full_name} onChange={(event) => setField("full_name", event.target.value)} required /></div>
            <div className="form-field"><label htmlFor="profile-headline">Headline <span>Optional</span></label><input className="text-input" id="profile-headline" maxLength={160} value={form.headline} onChange={(event) => setField("headline", event.target.value)} placeholder="What are you learning or building?" /></div>
            <div className="form-field full-width"><label htmlFor="profile-bio">About you <span>Optional</span></label><textarea className="text-input text-area" id="profile-bio" maxLength={1000} rows={4} value={form.bio} onChange={(event) => setField("bio", event.target.value)} placeholder="Share a little about your coding journey." /><small className="character-count">{form.bio.length}/1000</small></div>
            <div className="form-field"><label htmlFor="profile-avatar">Avatar URL <span>Optional</span></label><input className="text-input" id="profile-avatar" type="url" maxLength={500} value={form.avatar_url} onChange={(event) => setField("avatar_url", event.target.value)} placeholder="https://…" /></div>
            <div className="form-field"><label htmlFor="profile-location">Location <span>Optional</span></label><input className="text-input" id="profile-location" maxLength={120} value={form.location} onChange={(event) => setField("location", event.target.value)} placeholder="City or region" /></div>
            <div className="form-field"><label htmlFor="profile-country">Country code <span>Optional</span></label><input className="text-input" id="profile-country" maxLength={8} value={form.country_code} onChange={(event) => setField("country_code", event.target.value)} placeholder="US" /></div>
          </div>
        </section>

        <section className="form-section">
          <div className="form-section-heading"><span className="form-section-number">02</span><div><h2>Links</h2><p>Share your work elsewhere on the web.</p></div></div>
          <div className="form-fields">
            <div className="form-field"><label htmlFor="profile-github">GitHub URL <span>Optional</span></label><input className="text-input" id="profile-github" type="url" maxLength={255} value={form.github_url} onChange={(event) => setField("github_url", event.target.value)} placeholder="https://github.com/you" /></div>
            <div className="form-field"><label htmlFor="profile-website">Website URL <span>Optional</span></label><input className="text-input" id="profile-website" type="url" maxLength={255} value={form.website_url} onChange={(event) => setField("website_url", event.target.value)} placeholder="https://your-site.dev" /></div>
          </div>
        </section>

        <section className="form-section visibility-section">
          <div className="form-section-heading"><span className="form-section-number">03</span><div><h2>Visibility</h2><p>Your email address is never shown on a public profile.</p></div></div>
          <label className="visibility-toggle">
            <input type="checkbox" checked={form.is_public} onChange={(event) => setField("is_public", event.target.checked)} />
            <span className="toggle-track"><i /></span>
            <span><strong>Show my profile publicly</strong><small>{form.is_public ? "Other people can view your profile and verified progress." : "Only you can view your full profile."}</small></span>
          </label>
        </section>

        {formError && <div className="form-alert" role="alert">{formError}</div>}
        {saved && <div className="success-alert" role="status">Your profile was saved.</div>}
        <div className="form-actions"><Link className="button button-quiet" to="/profile">Cancel</Link><button className="button button-primary" type="submit" disabled={saving}>{saving ? "Saving…" : "Save changes"}</button></div>
      </form>
    </div>
  );
}

export function PublicProfilePage() {
  const { username = "" } = useParams();
  const { profile, isLoading, error, reload } = useProfileData(username);

  if (isLoading) return <div className="page-wrap"><LoadingState label="Loading public profile" /></div>;
  if (error || !profile) {
    return (
      <div className="page-wrap">
        <PageHeader eyebrow="COMMUNITY PROFILE" title="Profile unavailable" />
        <ErrorState message={error || "This profile could not be found."} onRetry={() => void reload()} />
      </div>
    );
  }

  return (
    <div className="page-wrap profile-page public-profile-page">
      <PageHeader eyebrow="COMMUNITY PROFILE" title="Developer profile" description="A public view of this member’s verified CodeArena progress." />
      <ProfileIdentity profile={profile} />
      <section className="dashboard-section"><div className="section-heading"><div><span className="eyebrow">VERIFIED ACTIVITY</span><h2>Progress summary</h2></div></div><StatCards stats={profile.stats} /></section>
      <div className="dashboard-columns profile-details-grid">
        <section className="card content-card"><div className="card-heading"><div><span className="eyebrow">SUBMISSION HISTORY</span><h2>Recent activity</h2></div></div><ActivityRows profile={profile} /></section>
        <section className="card content-card"><div className="card-heading"><div><span className="eyebrow">MILESTONES</span><h2>Achievements</h2></div></div>
          {profile.achievements.length === 0 ? <EmptyState icon="✳" title="No achievements unlocked yet" description="Achievements will appear here when this learner reaches a platform milestone." /> : <div className="achievement-mini-list">{profile.achievements.map((item) => <div className="achievement-mini" key={item.id}><span className="achievement-icon">✳</span><span><strong>{item.title}</strong><small>{item.description}</small></span></div>)}</div>}
        </section>
      </div>
      <p className="data-note">Member since {formatDate(profile.member_since)}. {profile.stats.integration_note}</p>
    </div>
  );
}
