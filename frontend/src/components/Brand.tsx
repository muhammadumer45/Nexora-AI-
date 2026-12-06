import { Link } from "react-router-dom";

interface BrandProps {
  to?: string;
  light?: boolean;
}

export function Brand({ to = "/", light }: BrandProps) {
  return (
    <Link to={to} className={`brand${light ? " brand-light" : ""}`}>
      <span className="brand-mark">N</span>
      <span className="brand-text">
        Nexora <span>AI</span>
      </span>
    </Link>
  );
}
