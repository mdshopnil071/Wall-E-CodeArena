import { Link } from "react-router";

export function ModulePlaceholder({ title, description }: { title: string; description: string }) {
  return (
    <div className="page-wrap">
      <div className="module-placeholder">
        <div className="placeholder-symbol" aria-hidden="true">&lt;/&gt;</div>
        <div className="eyebrow">MODULE SLOT</div>
        <h1>{title}</h1>
        <p>{description}</p>
        <Link className="button button-secondary" to="/dashboard">Back to dashboard</Link>
      </div>
    </div>
  );
}
