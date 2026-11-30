import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { useAuth } from "../auth/AuthProvider";
import { ApiError } from "../lib/api";

function destinationFromState(state: unknown): string {
  if (typeof state !== "object" || state === null || !("from" in state)) return "/dashboard";
  const from = state.from;
  if (typeof from === "object" && from !== null && "pathname" in from && typeof from.pathname === "string") {
    const pathname = from.pathname;
    const search = "search" in from && typeof from.search === "string" ? from.search : "";
    return pathname.startsWith("/") && !pathname.startsWith("//") ? `${pathname}${search}` : "/dashboard";
  }
  return "/dashboard";
}

export function LoginPage() {
  const { user, login, isLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (isLoading) return <div className="auth-loading">Checking your session…</div>;
  if (user) return <Navigate to="/dashboard" replace />;

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    if (!identifier.trim() || !password) {
      setError("Enter your username or email and password.");
      return;
    }
    setSubmitting(true);
    try {
      await login({ identifier: identifier.trim(), password });
      navigate(destinationFromState(location.state), { replace: true });
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "We couldn’t sign you in. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-form-wrap">
      <div className="auth-heading">
        <span className="auth-step">WELCOME BACK <b>↗</b></span>
        <h2>Sign in to<br /><span>your arena.</span></h2>
        <p>Pick up where your problem-solving left off.</p>
      </div>
      <form className="auth-form" onSubmit={onSubmit} noValidate>
        <label className="field-label" htmlFor="login-identifier">Username or email</label>
        <input
          id="login-identifier"
          className="text-input"
          autoComplete="username"
          autoCapitalize="none"
          value={identifier}
          onChange={(event) => setIdentifier(event.target.value)}
          placeholder="you@example.com"
          required
        />

        <div className="label-row">
          <label className="field-label" htmlFor="login-password">Password</label>
          <span className="field-note">Keep it private</span>
        </div>
        <input
          id="login-password"
          className="text-input"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder="Your password"
          required
        />

        {error && <div className="form-alert" role="alert">{error}</div>}
        <button className="button button-primary button-wide auth-submit" type="submit" disabled={submitting}>
          {submitting ? <><span className="spinner spinner-button" />Signing in…</> : <>Sign in <span aria-hidden="true">→</span></>}
        </button>
      </form>
      <p className="auth-switch">New to CodeArena? <Link to="/register">Create an account <span>→</span></Link></p>
      <div className="auth-security"><span aria-hidden="true">⌑</span> Your session is protected with a signed access token.</div>
    </div>
  );
}

function validateRegistration(values: {
  fullName: string;
  username: string;
  email: string;
  password: string;
  confirmPassword: string;
}): string | null {
  if (values.fullName.trim().length < 2) return "Add your name (at least 2 characters).";
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{2,29}$/.test(values.username.trim())) {
    return "Username must be 3–30 characters, start with a letter or number, and use only letters, numbers, _ or -.";
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) return "Enter a valid email address.";
  if (values.password.length < 8 || values.password.length > 128) return "Password must be 8–128 characters.";
  if (!/[a-zA-Z]/.test(values.password) || !/[0-9]/.test(values.password)) {
    return "Password needs at least one letter and one number.";
  }
  if (values.password !== values.confirmPassword) return "The passwords don’t match yet.";
  return null;
}

export function RegisterPage() {
  const { user, register, isLoading } = useAuth();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (isLoading) return <div className="auth-loading">Checking your session…</div>;
  if (user) return <Navigate to="/dashboard" replace />;

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validationError = validateRegistration({ fullName, username, email, password, confirmPassword });
    if (validationError) {
      setError(validationError);
      return;
    }
    setError("");
    setSubmitting(true);
    try {
      await register({
        full_name: fullName.trim().replace(/\s+/g, " "),
        username: username.trim().toLowerCase(),
        email: email.trim().toLowerCase(),
        password,
        confirm_password: confirmPassword,
      });
      navigate("/dashboard", { replace: true });
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "We couldn’t create your account. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-form-wrap register-form-wrap">
      <div className="auth-heading">
        <span className="auth-step">START BUILDING <b>02 / 02</b></span>
        <h2>Make room<br />to <span>grow.</span></h2>
        <p>Create your learner account and start with a clean slate.</p>
      </div>
      <form className="auth-form register-form" onSubmit={onSubmit} noValidate>
        <div className="form-grid-two">
          <div>
            <label className="field-label" htmlFor="register-name">Full name</label>
            <input id="register-name" className="text-input" autoComplete="name" maxLength={120} value={fullName} onChange={(event) => setFullName(event.target.value)} placeholder="Your name" required />
          </div>
          <div>
            <label className="field-label" htmlFor="register-username">Username</label>
            <input id="register-username" className="text-input" autoComplete="username" autoCapitalize="none" maxLength={30} value={username} onChange={(event) => setUsername(event.target.value)} placeholder="code_sparrow" required />
          </div>
        </div>
        <label className="field-label" htmlFor="register-email">Email address</label>
        <input id="register-email" className="text-input" type="email" autoComplete="email" autoCapitalize="none" maxLength={255} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" required />
        <div className="form-grid-two">
          <div>
            <label className="field-label" htmlFor="register-password">Password</label>
            <input id="register-password" className="text-input" type="password" autoComplete="new-password" maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="8+ characters" required />
          </div>
          <div>
            <label className="field-label" htmlFor="register-confirm">Confirm password</label>
            <input id="register-confirm" className="text-input" type="password" autoComplete="new-password" maxLength={128} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="Repeat password" required />
          </div>
        </div>
        <p className="password-hint">Use at least 8 characters, with a letter and a number.</p>
        {error && <div className="form-alert" role="alert">{error}</div>}
        <button className="button button-primary button-wide auth-submit" type="submit" disabled={submitting}>
          {submitting ? <><span className="spinner spinner-button" />Creating account…</> : <>Create learner account <span aria-hidden="true">→</span></>}
        </button>
      </form>
      <p className="auth-switch">Already have an account? <Link to="/login">Sign in <span>→</span></Link></p>
    </div>
  );
}
