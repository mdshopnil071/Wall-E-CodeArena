import { Link, Navigate, Route, Routes } from "react-router";
import { RequireAdmin, RequireAuth } from "./auth/RouteGuards";
import { ModulePlaceholder } from "./components/ModulePlaceholder";
import { AuthLayout } from "./layouts/AuthLayout";
import { AppLayout } from "./layouts/AppLayout";
import { LoginPage, RegisterPage } from "./pages/AuthPages";
import { DashboardPage } from "./pages/DashboardPage";
import { EditProfilePage, MyProfilePage, PublicProfilePage } from "./pages/ProfilePages";
import { MyAchievementsPage, MyContestsPage } from "./pages/ActivityPages";
import { ContestDetailPage, ContestListPage, LeaderboardPage } from "./pages/ContestPages";
import { useAuth } from "./auth/AuthProvider";
import { AdminLayout } from "./layouts/AdminLayout";
import { AdminAuditLogsPage, AdminDashboardPage, AdminUserDetailPage, AdminUsersPage } from "./pages/AdminPages";
import { AdminContestsPage } from "./pages/AdminContestsPage";

function IndexRedirect() {
  const { user, isLoading } = useAuth();
  if (isLoading) return <div className="route-loading">Opening CodeArena…</div>;
  return <Navigate to={user ? "/dashboard" : "/login"} replace />;
}

function NotFoundPage() {
  return (
    <div className="page-wrap not-found-page">
      <span className="eyebrow">404 · ROUTE NOT FOUND</span>
      <h1>This path has no problem statement.</h1>
      <p>That page isn’t available. Head back to your dashboard and keep going.</p>
      <Link className="button button-primary" to="/dashboard">Go to dashboard <span aria-hidden="true">→</span></Link>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route element={<AuthLayout />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
      </Route>

      <Route path="/" element={<AppLayout />}>
        <Route index element={<IndexRedirect />} />
        <Route path="dashboard" element={<RequireAuth><DashboardPage /></RequireAuth>} />
        <Route path="profile" element={<RequireAuth><MyProfilePage /></RequireAuth>} />
        <Route path="profile/edit" element={<RequireAuth><EditProfilePage /></RequireAuth>} />
        <Route path="profile/:username" element={<PublicProfilePage />} />
        <Route path="my-contests" element={<RequireAuth><MyContestsPage /></RequireAuth>} />
        <Route path="my-achievements" element={<RequireAuth><MyAchievementsPage /></RequireAuth>} />

        {/* Feature slots keep team-owned route groups separate; replace these placeholders when each module is ready. */}
        <Route path="problems/*" element={<ModulePlaceholder title="Problems & judge" description="The coding challenge and judge module will connect here." />} />
        <Route path="mentor/*" element={<ModulePlaceholder title="AI Learning Mentor" description="Learning-first AI guidance will connect here." />} />
        <Route path="contests" element={<ContestListPage />} />
        <Route path="contests/:slug" element={<ContestDetailPage />} />
        <Route path="leaderboard" element={<LeaderboardPage />} />
        <Route path="admin" element={<RequireAdmin><AdminLayout /></RequireAdmin>}>
          <Route index element={<AdminDashboardPage />} />
          <Route path="users" element={<AdminUsersPage />} />
          <Route path="users/:userId" element={<AdminUserDetailPage />} />
          <Route path="contests" element={<AdminContestsPage />} />
          <Route path="audit-logs" element={<AdminAuditLogsPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
