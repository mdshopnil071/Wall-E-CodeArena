import { NavLink, Outlet, useNavigate } from "react-router";
import { useAuth } from "../auth/AuthProvider";

const primaryLinks = [
  { to: "/dashboard", label: "Dashboard", icon: "⌂" },
  { to: "/profile", label: "Profile", icon: "◉" },
  { to: "/my-contests", label: "My contests", icon: "▤" },
  { to: "/my-achievements", label: "Achievements", icon: "✳" },
];

const moduleLinks = [
  { to: "/problems", label: "Problems", placeholder: true },
  { to: "/mentor", label: "AI mentor", placeholder: true },
  { to: "/contests", label: "Contests", placeholder: false },
  { to: "/leaderboard", label: "Leaderboard", placeholder: false },
];

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const signOut = () => {
    logout();
    navigate("/login", { replace: true });
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <NavLink to="/dashboard" className="brand" aria-label="WALL-E CodeArena home">
            <span className="brand-mark" aria-hidden="true"><span>W</span></span>
            <span className="brand-copy"><strong>WALL-E</strong><small>CODEARENA</small></span>
          </NavLink>

          <nav className="primary-nav" aria-label="Main navigation">
            {primaryLinks.map((link) => (
              <NavLink key={link.to} to={link.to} className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
                <span className="nav-icon" aria-hidden="true">{link.icon}</span>{link.label}
              </NavLink>
            ))}
          </nav>

          <div className="topbar-right">
            <div className="user-identity">
              <div className="avatar avatar-small">
                {user?.avatar_url ? <img src={user.avatar_url} alt="" /> : initials(user?.full_name ?? "User")}
              </div>
              <span className="user-handle">{user ? `@${user.username}` : "Guest"}</span>
            </div>
            {user ? (
              <button className="icon-button signout-button" onClick={signOut} title="Sign out" aria-label="Sign out">
                <span aria-hidden="true">↗</span>
              </button>
            ) : (
              <NavLink className="button button-small button-primary" to="/login">Sign in</NavLink>
            )}
          </div>
        </div>
        <nav className="module-nav" aria-label="Platform modules">
          <div className="module-nav-inner">
            <span className="module-nav-label">EXPLORE</span>
            {moduleLinks.map((link) => (
              <NavLink key={link.to} to={link.to} className={({ isActive }) => `module-link${isActive ? " active" : ""}`}>
                {link.label}{link.placeholder && <span className="soon-dot" aria-hidden="true" />}
              </NavLink>
            ))}
            {user?.role === "admin" && <NavLink to="/admin" className="module-link admin-link">Admin tools</NavLink>}
          </div>
        </nav>
      </header>

      <main className="main-content"><Outlet /></main>
      <footer className="app-footer">
        <span>WALL-E CodeArena</span>
        <span className="footer-motto">Practice with purpose <i>·</i> compete with fairness</span>
      </footer>
    </div>
  );
}
