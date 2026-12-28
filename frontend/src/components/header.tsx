import Link from "next/link";
import { Connection } from "@/components/connection";

export function Header({ showSignIn = true }: { showSignIn?: boolean }) {
  return (
    <header>
      <a className="skip" href="#main">Skip to content</a>
      <div className="frame header-inner">
        <Link className="brand" href="/" aria-label="InteriorLens AI home">
          <span className="brand-mark" aria-hidden="true">IL</span>
          <span className="name">InteriorLens <span className="brand-ai">AI</span></span>
        </Link>
        <div className="header-status">
          <span className="stage">In development</span>
          <Connection />
          {showSignIn ? (
            <Link className="header-link" href="/sign-in">Sign in</Link>
          ) : null}
        </div>
      </div>
    </header>
  );
}
