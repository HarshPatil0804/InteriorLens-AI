import { Connection } from "@/components/connection";

export function Header() {
  return (
    <header>
      <a className="skip" href="#main">Skip to content</a>
      <div className="frame flex items-center justify-between gap-3">
        <span className="name">InteriorLens AI</span>
        <div className="header-status">
          <span className="stage">In development</span>
          <Connection />
        </div>
      </div>
    </header>
  );
}
