"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef } from "react";
import {
  MotionConfig,
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
  type Variants,
} from "motion/react";
import { Header } from "@/components/header";

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];
const VIEWPORT = { once: true, amount: 0.2 } as const;

const heroCopyVariants: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.09, delayChildren: 0.08 } },
};

const riseVariants: Variants = {
  hidden: { opacity: 0, y: 24 },
  show: { opacity: 1, y: 0, transition: { duration: 0.7, ease: EASE } },
};

const heroFigureVariants: Variants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: { duration: 0.45, ease: "easeOut", staggerChildren: 0.12, delayChildren: 0.14 },
  },
};

const heroImageVariants: Variants = {
  hidden: { opacity: 0, scale: 1.085 },
  show: { opacity: 1, scale: 1, transition: { duration: 1.15, ease: EASE } },
};

const captionVariants: Variants = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { duration: 0.65, ease: EASE } },
};

const staggerVariants: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.11 } },
};

const headingVariants: Variants = {
  hidden: { opacity: 0, y: 26 },
  show: { opacity: 1, y: 0, transition: { duration: 0.7, ease: EASE } },
};

const cardVariants: Variants = {
  hidden: { opacity: 0, y: 30, scale: 0.985 },
  show: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.65, ease: EASE } },
};

const moodFigureVariants: Variants = {
  hidden: { opacity: 0, y: 30, scale: 1.015 },
  show: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.85, ease: EASE } },
};

const cardHover = {
  y: -5,
  transition: { type: "spring" as const, stiffness: 320, damping: 26 },
};

const figureHover = {
  y: -4,
  transition: { type: "spring" as const, stiffness: 280, damping: 28 },
};

export function LandingPage() {
  const shouldReduceMotion = useReducedMotion();
  const heroRef = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ["start end", "end start"],
  });
  // Keep the photograph inside its overflow-hidden frame. A small range and
  // a slightly oversized parallax layer prevent exposed edges.
  const parallaxY = useTransform(scrollYProgress, [0, 1], ["-3%", "3%"]);

  return (
    <MotionConfig reducedMotion="user">
      <Header />
      <main id="main" tabIndex={-1} className="landing-main">
        <section ref={heroRef} className="hero frame" aria-labelledby="hero-title">
          <motion.div
            className="hero-copy"
            variants={heroCopyVariants}
            initial="hidden"
            animate="show"
          >
            <motion.p className="eyebrow" variants={riseVariants}>
              Interior visualization studio
            </motion.p>
            <motion.h1 id="hero-title" variants={riseVariants}>
              Rooms, considered in every light.
            </motion.h1>
            <motion.p className="hero-lede" variants={riseVariants}>
              A calm workspace for interior decorators. Organise client projects and briefs now. Catalogue-grounded wall, flooring and lighting previews will join them as each category phase opens.
            </motion.p>
            <motion.div className="hero-actions" variants={riseVariants}>
              <Link className="button button-primary" href="/sign-in">Open your workspace</Link>
              <Link className="button button-secondary" href="/sign-up">Create an account</Link>
            </motion.div>
            <motion.dl className="hero-notes" variants={riseVariants}>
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
            </motion.dl>
          </motion.div>

          <motion.figure
            className="hero-visual"
            variants={heroFigureVariants}
            initial="hidden"
            animate="show"
          >
            <motion.div
              className="hero-parallax"
              style={{ y: shouldReduceMotion ? 0 : parallaxY }}
            >
              <motion.div className="hero-reveal-media" variants={heroImageVariants}>
                <Image
                  src="/images/hero-living-room.jpg"
                  alt="Warm ivory living room with a walnut floor, linen sofa and a quiet forest green accent chair"
                  fill
                  priority
                  sizes="(max-width: 1024px) 100vw, 56vw"
                  className="cover-image"
                />
              </motion.div>
            </motion.div>
            <motion.figcaption variants={captionVariants}>
              <span>Editorial direction</span>
              Warm ivory · walnut · muted forest
            </motion.figcaption>
          </motion.figure>
        </section>

        <motion.section
          className="workflow frame"
          aria-labelledby="workflow-title"
          variants={staggerVariants}
          initial="hidden"
          whileInView="show"
          viewport={VIEWPORT}
        >
          <motion.div className="section-heading" variants={headingVariants}>
            <p className="eyebrow">The studio workflow</p>
            <h2 id="workflow-title">From first brief to finished room.</h2>
            <p>We build in focused phases. Each step appears here only when it is usable, secure and honest about what it does.</p>
          </motion.div>
          <motion.ol className="workflow-grid" variants={staggerVariants}>
            <motion.li
              className="workflow-card workflow-card-live"
              variants={cardVariants}
              whileHover={shouldReduceMotion ? undefined : cardHover}
            >
              <div className="workflow-topline">
                <span className="workflow-index">01</span>
                <span className="workflow-status">Available now</span>
              </div>
              <h3>Projects</h3>
              <p>Create and organise client projects with search, status filters, editing, archiving and soft delete.</p>
              <Link className="text-link" href="/workspace">Open the project studio</Link>
            </motion.li>
            <motion.li
              className="workflow-card"
              variants={cardVariants}
              whileHover={shouldReduceMotion ? undefined : cardHover}
            >
              <div className="workflow-topline">
                <span className="workflow-index">02</span>
                <span className="workflow-status">Next phase</span>
              </div>
              <h3>Rooms</h3>
              <p>Room photograph upload and image handling open after the approved image decoding limits are in place.</p>
            </motion.li>
            <motion.li
              className="workflow-card"
              variants={cardVariants}
              whileHover={shouldReduceMotion ? undefined : cardHover}
            >
              <div className="workflow-topline">
                <span className="workflow-index">03</span>
                <span className="workflow-status">Planned</span>
              </div>
              <h3>Materials</h3>
              <p>Catalogue-grounded wall colour, flooring and lighting previews arrive with their own category phases.</p>
            </motion.li>
          </motion.ol>
        </motion.section>

        <motion.section
          className="mood frame"
          aria-labelledby="mood-title"
          variants={staggerVariants}
          initial="hidden"
          whileInView="show"
          viewport={VIEWPORT}
        >
          <motion.div className="mood-copy" variants={headingVariants}>
            <p className="eyebrow">Visual direction</p>
            <h2 id="mood-title">Warm neutrals, quiet confidence.</h2>
            <p>
              The workspace borrows the calm of an interior design studio: generous space, natural materials and photography that lets the architecture speak. There are no storefronts, carts or invented products here.
            </p>
          </motion.div>
          <motion.div className="mood-grid" variants={staggerVariants}>
            <motion.figure
              variants={moodFigureVariants}
              whileHover={shouldReduceMotion ? undefined : figureHover}
            >
              <Image
                src="/images/room-dining.jpg"
                alt="Dining nook with ivory walls, muted forest green cabinetry and a walnut table"
                fill
                sizes="(max-width: 768px) 100vw, 40vw"
                className="cover-image"
              />
              <figcaption>Forest cabinetry with walnut</figcaption>
            </motion.figure>
            <motion.figure
              variants={moodFigureVariants}
              whileHover={shouldReduceMotion ? undefined : figureHover}
            >
              <Image
                src="/images/room-study.jpg"
                alt="Study corner with beige plaster, a walnut desk and a forest green armchair"
                fill
                sizes="(max-width: 768px) 100vw, 30vw"
                className="cover-image"
              />
              <figcaption>Beige plaster and quiet corners</figcaption>
            </motion.figure>
          </motion.div>
        </motion.section>
      </main>
      <footer className="site-footer">
        <div className="frame footer-inner">
          <span>InteriorLens AI · Studio workspace</span>
          <span>Local-first · In development</span>
        </div>
      </footer>
    </MotionConfig>
  );
}
