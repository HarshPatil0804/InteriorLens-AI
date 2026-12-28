import Image from "next/image";
import Link from "next/link";
import { Header } from "@/components/header";

export default function Home() {
  return (
    <>
      <Header />
      <main id="main" tabIndex={-1} className="landing-main">
        <section className="hero frame" aria-labelledby="hero-title">
          <div className="hero-copy">
            <p className="eyebrow">Interior visualization studio</p>
            <h1 id="hero-title">Rooms, considered in every light.</h1>
            <p className="hero-lede">
              A calm workspace for interior decorators. Organise client projects and briefs now. Catalogue-grounded wall, flooring and lighting previews will join them as each category phase opens.
            </p>
            <div className="hero-actions">
              <Link className="button button-primary" href="/sign-in">Open your workspace</Link>
              <Link className="button button-secondary" href="/sign-up">Create an account</Link>
            </div>
            <dl className="hero-notes">
              <div>
                <dt>Project studio</dt>
                <dd>Create, search, edit, archive and delete projects in one place.</dd>
              </div>
              <div>
                <dt>Private by design</dt>
                <dd>Every project stays scoped to your verified account.</dd>
              </div>
              <div>
                <dt>Honest progress</dt>
                <dd>Each tool is marked available only when it works end to end.</dd>
              </div>
            </dl>
          </div>
          <figure className="hero-visual">
            <Image
              src="/images/hero-living-room.jpg"
              alt="Warm ivory living room with a walnut floor, linen sofa and a quiet forest green accent chair"
              fill
              priority
              sizes="(max-width: 1024px) 100vw, 56vw"
              className="cover-image"
            />
            <figcaption>
              <span>Editorial direction</span>
              Warm ivory · walnut · muted forest
            </figcaption>
          </figure>
        </section>

        <section className="workflow frame" aria-labelledby="workflow-title">
          <div className="section-heading">
            <p className="eyebrow">The studio workflow</p>
            <h2 id="workflow-title">From first brief to finished room.</h2>
            <p>We build in focused phases. Each step appears here only when it is usable, secure and honest about what it does.</p>
          </div>
          <ol className="workflow-grid">
            <li className="workflow-card workflow-card-live">
              <div className="workflow-topline">
                <span className="workflow-index">01</span>
                <span className="workflow-status">Available now</span>
              </div>
              <h3>Projects</h3>
              <p>Create and organise client projects with search, status filters, editing, archiving and soft delete.</p>
              <Link className="text-link" href="/workspace">Open the project studio</Link>
            </li>
            <li className="workflow-card">
              <div className="workflow-topline">
                <span className="workflow-index">02</span>
                <span className="workflow-status">Next phase</span>
              </div>
              <h3>Rooms</h3>
              <p>Room photograph upload and image handling open after the approved image decoding limits are in place.</p>
            </li>
            <li className="workflow-card">
              <div className="workflow-topline">
                <span className="workflow-index">03</span>
                <span className="workflow-status">Planned</span>
              </div>
              <h3>Materials</h3>
              <p>Catalogue-grounded wall colour, flooring and lighting previews arrive with their own category phases.</p>
            </li>
          </ol>
        </section>

        <section className="mood frame" aria-labelledby="mood-title">
          <div className="mood-copy">
            <p className="eyebrow">Visual direction</p>
            <h2 id="mood-title">Warm neutrals, quiet confidence.</h2>
            <p>
              The workspace borrows the calm of an interior design studio: generous space, natural materials and photography that lets the architecture speak. There are no storefronts, carts or invented products here.
            </p>
          </div>
          <div className="mood-grid">
            <figure>
              <Image
                src="/images/room-dining.jpg"
                alt="Dining nook with ivory walls, muted forest green cabinetry and a walnut table"
                fill
                sizes="(max-width: 768px) 100vw, 40vw"
                className="cover-image"
              />
              <figcaption>Forest cabinetry with walnut</figcaption>
            </figure>
            <figure>
              <Image
                src="/images/room-study.jpg"
                alt="Study corner with beige plaster, a walnut desk and a forest green armchair"
                fill
                sizes="(max-width: 768px) 100vw, 30vw"
                className="cover-image"
              />
              <figcaption>Beige plaster and quiet corners</figcaption>
            </figure>
          </div>
        </section>
      </main>
      <footer className="site-footer">
        <div className="frame footer-inner">
          <span>InteriorLens AI · Studio workspace</span>
          <span>Local-first · In development</span>
        </div>
      </footer>
    </>
  );
}
