import type { ReactNode } from "react";
import { Header } from "@/components/header";

export function AuthShell({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: string;
  children: ReactNode;
}) {
  return (
    <>
      <Header />
      <main id="main" tabIndex={-1} className="auth-main">
        <section className="auth-panel" aria-labelledby="auth-title">
          <p className="auth-eyebrow">Account</p>
          <h1 id="auth-title">{title}</h1>
          {intro ? <p className="auth-intro">{intro}</p> : null}
          {children}
        </section>
      </main>
    </>
  );
}
