import Image from "next/image";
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
        <div className="auth-layout">
          <aside className="auth-visual" aria-hidden="true">
            <Image
              src="/images/room-study.jpg"
              alt=""
              fill
              sizes="(max-width: 1024px) 0px, 42vw"
              className="cover-image"
            />
            <div className="auth-visual-copy">
              <p className="auth-visual-mark">InteriorLens AI</p>
              <p className="auth-visual-quote">Rooms, considered in every light.</p>
              <p className="auth-visual-note">Warm neutrals. Walnut. Muted forest.</p>
            </div>
          </aside>
          <section className="auth-panel" aria-labelledby="auth-title">
            <p className="auth-eyebrow">Account</p>
            <h1 id="auth-title">{title}</h1>
            {intro ? <p className="auth-intro">{intro}</p> : null}
            {children}
          </section>
        </div>
      </main>
    </>
  );
}
