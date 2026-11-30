import { NavLink, Outlet } from "react-router";

const links = [
  { to: "/admin", label: "Overview", end: true },
  { to: "/admin/users", label: "Users" },
  { to: "/admin/contests", label: "Contests" },
  { to: "/admin/audit-logs", label: "Audit logs" },
];

export function AdminLayout() {
  return <div className="page-wrap admin-workspace">
    <div className="admin-workspace-heading"><div><span className="eyebrow">PLATFORM OPERATIONS</span><h1>Admin workspace</h1><p>Manage accounts, contests, and review recorded activity.</p></div><span className="admin-access-badge">ADMIN ACCESS</span></div>
    <nav className="admin-subnav" aria-label="Admin sections">{links.map((link) => <NavLink key={link.to} to={link.to} end={link.end} className={({ isActive }) => `admin-subnav-link${isActive ? " active" : ""}`}>{link.label}</NavLink>)}</nav>
    <Outlet />
  </div>;
}
