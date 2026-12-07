// Brand logo link: the "N" mark plus the "Nexora AI" wordmark.
import { Link } from "react-router-dom";

interface BrandProps {
  to?: string;
  light?: boolean;
}

// Link to `to` (home by default); `light` renders it for dark backgrounds.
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
