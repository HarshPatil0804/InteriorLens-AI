# InteriorLens AI — Design Direction

**Status:** Phase 03C design foundation with Phase 03C.1 landing motion and Phase 03D room photograph upload and authenticated preview, 29 December 2026
**Scope:** Public landing page, authentication screens and the authenticated project studio.

## 1. Concept

InteriorLens AI should feel like a calm, well-lit interior design studio, not a software dashboard or an online shop. The interface takes visual cues from the warm, photography-led language of premium furniture and interior-design websites. It adapts that language to project management and, later, room material visualisation.

The owner's premium furniture and interior-design website reference is the mood reference for photography, typography and spacing. The design-system structure follows the principles collected in [VoltAgent/awesome-design-md](https://github.com/VoltAgent/awesome-design-md): a small documented set of tokens, clear component rules and consistent content states. All layouts, branding, copy and components here are original to InteriorLens AI.

**What this is not:** no storefront, cart, price badges, product merchandising, promotional carousels or ecommerce calls to action. Projects are the product.

## 2. Brand

- **Name:** InteriorLens AI. In the header, "InteriorLens" is set in the display serif and "AI" appears as a small spaced walnut mark.
- **Monogram:** a simple forest-green circular seal with ivory "IL" initials.
- **Voice:** quiet, precise and practical. Short sentences. Say what works today and what comes later. Never pretend that an unfinished visualisation tool is live.
- **Honest status:** each workflow step shows Available now, Next phase or Planned.

## 3. Colour

| Token | Value | Use |
| --- | --- | --- |
| Warm ivory | `#f8f3ea` | Soft surfaces, inputs, quiet panels |
| Studio paper | `#f5f0e7` | Page background |
| Surface | `#fffdf8` | Panels, header, cards, forms |
| Beige | `#e6d8c4` | Accent surfaces, image fallbacks, decorative strips |
| Sand | `#d6c3aa` | Border and palette tones |
| Walnut | `#5a3825` | Eyebrows, display accents, hover borders |
| Deep walnut | `#784328` | Primary buttons and links |
| Muted forest | `#2f4838` | Brand seal, live states, success surfaces |
| Soft forest | `#e6ece5` | Active pills, success notices |
| Ink | `#2b2622` | Headings and body text |
| Secondary ink | `#5b5249` | Supporting copy, metadata |
| Line | `#dcd2c2` | Dividers and card borders |
| Error | `#982f26` | Errors and destructive actions |

Text pairings in use meet WCAG AA contrast (4.5:1 for normal text). Primary actions use deep walnut on ivory or ivory on deep walnut. Dark photographic overlays use ivory text so hero copy stays readable on every image.

## 4. Typography

- **Display and headings:** `"Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif`. Elegant, readable local serif stack. No external font requests, so the app stays free-first and works offline.
- **Body and controls:** `"Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif`.
- **Scale:** hero `clamp(2.55rem, 5.8vw, 4.6rem)`, section headings `clamp(1.95rem, 3.8vw, 3rem)`, panel headings `clamp(1.5rem, 2.8vw, 1.95rem)`, body 0.95–1.15rem, minimum control text 0.8125–0.875rem.
- **Eyebrows:** uppercase, 0.75rem, wide tracking, walnut.
- **Measure:** body copy stays near 45–56 characters per line.

## 5. Imagery

- Original interior photographs live in `frontend/public/images/`:
  - `hero-living-room.jpg` — landing hero.
  - `room-dining.jpg` — studio workspace banner and visual-direction tile.
  - `room-study.jpg` — authentication side panel and visual-direction tile.
- Images are generated originals for this project. No external stock, brand marks, people or third-party artwork are used.
- Photography is large and architectural. Images carry meaningful alt text when they add context and empty alt text when purely decorative.
- Project cards do not use fake project thumbnails. `thumbnailRef` is reserved and not implemented, so a card shows a small ivory/walnut/forest palette strip instead of pretending to show the client's room.
- Room cards and the selected-room detail panel show only the real uploaded working photograph through the authenticated, cookie-protected preview route. No stock image, gradient placeholder or fake room photograph is shown as uploaded content; loading, unavailable and missing-image states are explicit.

## 6. Layout

- Max content width 76rem with fluid gutters.
- Breakpoints: mobile below 48rem, tablet 48rem and up, laptop 64rem and up.
- Generous vertical rhythm: 1.15–1.5rem inside cards, 2–4rem between page sections.
- Landing: editorial hero (copy plus large photograph), three-step workflow cards, visual-direction tile pair, quiet footer.
- Authentication: centered form panel; a tall interior photograph appears beside it on laptop widths.
- Workspace: photographic project studio banner, inline create panel, search and filter toolbar, responsive project card grid, selected project detail panel, account card with sign out.
- Cards use a 1rem radius; major panels use 1.2–1.35rem radius. Borders are soft and shadows are restrained.

## 7. Components and states

- **Buttons:** primary (deep walnut), secondary (surface with line border), light (on photography), danger (error red). Minimum height 44px. Full-width on narrow layouts where helpful.
- **Forms:** visible labels, short hints, inline error text, `aria-invalid` on failing fields, disabled and busy labels while requests run.
- **Status pills:** lowercase data in uppercase small type. Active/ready is forest; archived/processing/draft is warm amber; failed/deleted is red.
- **Empty states:** explain what is missing and offer one clear next action. Filtered empty states offer Reset filters.
- **Loading states:** quiet shimmer line plus text status, announced politely.
- **Error states:** plain-language message, no stack traces, addresses or provider details. Offer Try again, or Sign in again when the session expired.
- **Success states:** polite live region with short confirmation such as Project created, Changes saved or Project deleted.
- **Rooms:** the detail panel lists rooms from `GetProjectResponse` as responsive cards with the real working-photograph preview (4:3, soft border, selected forest outline and a "View room" control), followed by a larger selected-room detail preview with a quiet "ROOM DETAIL" eyebrow, room name and status pill, then the quiet "Add a room photograph" form below. The form uses the same surface, field, hint, button and error styles: a room-name input, a native file picker styled with a warm ivory selector button, format/size limits copy (JPEG, PNG or WebP, up to 50 MB and 8,000 px; HEIC and animated images unsupported), a primary "Add room" button with an "Uploading photograph…" busy label, visible upload progress, a success notice and plain-language errors. Inputs disable while uploading. The preview component shows a quiet loading state, an honest unavailable/missing-image state, and no fake photograph. A successful upload adds the ready room card, selects it and updates the room count. Session-expired upload errors include a Sign in again link. Sign-out or an account switch clears the loaded previews and selected room from application state.

## 8. Motion

- **Library:** Motion for React (`motion` 15.0.3, MIT, free and local). The landing page imports from `motion/react`. No paid Motion+ features, external animation service or remote assets are used.
- **Hero reveal:** the living-room photograph starts slightly enlarged and fades into its frame; the eyebrow, heading, lede, calls to action and notes rise in a short stagger.
- **Scroll-linked parallax:** the hero photograph sits on a slightly oversized layer inside its overflow-hidden frame and moves ±3% as the hero passes the viewport. The frame, caption and surrounding layout do not move.
- **Scroll-triggered reveals:** the workflow heading, the three category cards (Projects, Rooms, Materials) and the visual-direction copy and photographs reveal once with a small rise and soft scale when they enter the viewport.
- **Hover and navigation:** workflow cards and mood photographs lift by a few pixels with spring easing. Photographs zoom slowly inside their frames. Buttons lift 1px with a soft shadow, header links extend their underline offset, the brand seal tilts slightly, and text links move their arrow.
- **Reduced motion:** `MotionConfig reducedMotion="user"` disables transform and layout animations when the user requests reduced motion. The parallax value is also set to zero in code, and a `prefers-reduced-motion: reduce` CSS rule forces all animated landing elements to full opacity with no transform. Transitions and the loading shimmer collapse to near-zero duration; smooth scrolling becomes auto. Hover transforms remain available for users without that preference.
- **Room previews:** preview images fade in over a warm ivory placeholder and room cards lift 2px on hover with a slight 1.025 image scale; these use restrained CSS transitions only. The `prefers-reduced-motion: reduce` rule disables the lift, scale, shimmer and transitions.
- **Restraint:** no scroll hijacking, pinned sections, autoplaying carousels, parallax on text, continuous loops or layout-shifting motion. Motion only changes opacity and transforms so it does not trigger layout shifts.
- **Layout stability:** below the laptop breakpoint (1024 px), the header uses fixed grid rows for the stage, sign-in link and connection label so a change from “Checking connection…” to the longer unavailable message cannot reflow the header or shift the page, including tablet widths with wider platform fonts.

## 9. Accessibility

- Semantic landmarks: header, main, footer, labelled sections and lists.
- Visible skip link as the first keyboard stop; main receives focus after activation.
- Focus-visible ring is a 3px cool blue that contrasts with warm surfaces.
- Controls meet a 44px minimum target height.
- Live regions announce loading, result counts, save confirmations and errors.
- The selected project heading receives focus when opened or created.
- Status is never shown by colour alone; pills include text.
- Keyboard order follows reading order; the detail panel follows the list and can be closed with a text button.

## 10. Content rules

- Do not claim that rooms, catalogue, rendering, export or AI features exist before they are implemented.
- Do not display tokens, raw provider errors, filesystem paths or internal addresses.
- Keep soft-delete wording accurate: deleting hides the project from the workspace, while stored rows wait for the future retention and purge work under PB-13.
