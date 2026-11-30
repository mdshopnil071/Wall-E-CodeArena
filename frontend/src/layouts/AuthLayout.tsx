import { Outlet, NavLink } from "react-router";

export function AuthLayout() {
  return (
    <main className="auth-layout">
      <section className="auth-story">
        <NavLink to="/login" className="brand auth-brand">
          <span className="brand-mark" aria-hidden="true"><span>W</span></span>
          <span className="brand-copy"><strong>WALL-E</strong><small>CODEARENA</small></span>
        </NavLink>
        <div className="auth-story-content">
          <div className="eyebrow"><span className="eyebrow-dot" /> A better way to grow</div>
          <h1>Code. Compete.<br /><span>Become better.</span></h1>
          <p>Build strong problem-solving habits with real practice, thoughtful feedback, and a community that keeps you moving.</p>
          <div className="story-points">
            <div><span className="story-check">✓</span><span>Progress that reflects your real work</span></div>
            <div><span className="story-check">✓</span><span>Fair contests with clear rules</span></div>
            <div><span className="story-check">✓</span><span>AI guidance that helps you think</span></div>
          </div>
        </div>
        <div className="auth-story-foot"><span className="mono">BUILD YOUR NEXT BREAKTHROUGH</span><span>01 / 03</span></div>
      </section>
      <section className="auth-panel">
        <div className="auth-panel-top"><span>YOUR CODING JOURNEY</span><span className="live-status"><i /> SECURE SIGN IN</span></div>
        <div className="auth-panel-inner"><Outlet /></div>
        <p className="auth-panel-foot">By continuing, you agree to use CodeArena fairly and respectfully.</p>
      </section>
    </main>
  );
}
