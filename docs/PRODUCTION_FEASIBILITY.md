# Production feasibility — zero-cost strategy (research)

**Status**: RESEARCH, 25 December 2026. Phase 03G is an approved planning checkpoint only (25 December 2026). Implementation, deployment and architecture changes are not approved. No architecture decision is accepted by this document.
**Scope**: documentation only. No dependency, model, service or billing change was made.

This document records the owner's zero-cost production requirements, the proposed production architecture, the provider facts verified on 25 December 2026, and the points that still need evidence. Nothing here replaces the approved Phase 01 specification, the contracts in [Data contracts](DATA_CONTRACTS.md) or the decisions in [Architecture decisions](ARCHITECTURE_DECISIONS.md). New decisions stay PENDING until the owner approves them with evidence. Production architecture changes need a future ADR approval and empirical verification.

## 1. Evidence labels used in this document

| Label | Meaning |
| --- | --- |
| **ACCEPTED** | Owner requirement recorded in this task. |
| **PROPOSED** | Suggested architecture or decision. Needs evidence and owner approval. |
| **VERIFIED** | Read from the official provider page on 25 December 2026. The URL is given. |
| **ASSUMPTION** | Not measured and not verified. Planning only. |
| **PENDING REVERIFICATION** | The official page could not be read or does not state the value. Recheck before relying on it. |
| **FUTURE TASK** | Work that a later approved phase must do. |

## 2. Accepted product requirements

These requirements come from the owner and preserve the original InteriorLens AI concept. They are not replaced by generic generative image editing.

### 2.1 Owner requirements (ACCEPTED)

- Initial infrastructure budget: ₹0 per month.
- Initial target: 1,000–5,000 registered users.
- Responsive access on mobile, tablet and laptop.
- Public web deployment.
- Installable Progressive Web App (PWA).
- Deterministic visualization.
- Strict project and customer data isolation.
- No automatic paid service usage.

### 2.2 Original product requirements preserved (ACCEPTED)

1. Select the product or capture the room, in either order.
2. Identify products through exact catalogue IDs.
3. Individual wall colour assignments.
4. Automatic floor-region identification.
5. Exact catalogue texture mapping.
6. Placement points only for lights and hanging items.
7. Controlled illumination and shadow effects.
8. No unintended modifications to the room.
9. Future combined-category visualization.
10. User-specific and project-specific data isolation.

Background inference, browser rendering or cloud upload must not break these principles. In particular, original room photographs stay immutable, pixels outside authorized masks stay unchanged, and no product is invented.

## 3. Zero-cost constraints (ACCEPTED)

- Do not activate a paid plan.
- Do not activate a card or a billing subscription.
- Do not allow automatic upgrades.
- Do not promise unlimited availability.
- Do not send artificial traffic to bypass provider sleep or pause limits.
- Degrade gracefully when a free quota is exhausted.
- Do not submit private customer images to external AI providers by default.
- Do not auto-activate a service that can charge money beyond a free allocation, such as Cloudflare R2.
- Treat zero cost as a target, not a guarantee. Free allocations, terms and prices are set by providers, can change, and are not guaranteed capacity, uptime or production availability.
- Do not treat a free allocation as a service-level agreement or a capacity guarantee.
- Do not send customer photographs, personal data or other confidential content to a provider's unpaid service.
- Do not attach a payment method or billing account to a provider unless the owner explicitly approves it.

## 4. Illustrative workload and cost model

These numbers are planning assumptions (ASSUMPTION), not benchmarks or measured capacity. The comparison shows whether the illustrative workload fits verified free allowances. It does not guarantee capacity, uptime or continued free availability.

| Measure | Value |
| --- | --- |
| Registered users | 5,000 |
| Daily active users | 20 % |
| Daily active user count | 1,000 |
| Visualizations per active user | 4 |
| Daily visualizations | 4,000 |
| Cloud requests per active user | 20 |
| Daily cloud requests | 20,000 |

### 4.1 Free-tier capacity comparison

| Provider and limit | Verified value (25 Dec 2026) | Illustrative workload share | Label |
| --- | --- | --- | --- |
| Supabase Free — monthly active users | 50,000 | 5,000 = 10 % | VERIFIED |
| Supabase Free — database size | 500 MB | Data volume not yet estimated | VERIFIED |
| Supabase Free — file storage | 1 GB | Not used if storage stays local-first | VERIFIED |
| Supabase Free — egress / cached egress | 5 GB / 5 GB included | Not yet estimated | VERIFIED |
| Supabase Free — project pause | Paused after 1 week without activity | Risk for a beta with quiet weeks | VERIFIED |
| Supabase Free — active projects | 2 | One production, one development | VERIFIED |
| Supabase Free — automatic backups | Not included | Manual dump needed | VERIFIED |
| Cloudflare Workers Free — requests | 100,000 per day (resets 00:00 UTC, then Error 1027) | 20,000 = 20 % | VERIFIED |
| Cloudflare Workers Free — CPU per request | 10 ms | Docs note auth and SSR work often takes 10–20 ms | VERIFIED |
| Cloudflare Workers Free — memory | 128 MB per isolate | Not measured | VERIFIED |
| Cloudflare R2 Free — storage | 10 GB-month, Standard class only | 0 if local-first; grows if sync is enabled | VERIFIED |
| Cloudflare R2 Free — operations | 1M Class A and 10M Class B per month | Not measured | VERIFIED |
| Cloudflare R2 — beyond free | Storage $0.0185/GB-month from 1 Jan 2027, operations per million, egress free; billing rounds up | Possible charge. Do not auto-activate. | VERIFIED |
| Render Free — instance hours | 750 per workspace per month | One always-on service needs about 720 h | VERIFIED |
| Render Free — idle behavior | Spins down after 15 min without inbound traffic; about 1 min to start | Slower first request | VERIFIED |
| Render Free — filesystem | Ephemeral; local files lost on redeploy, restart or spin-down | No SQLite or uploads on the free instance | VERIFIED |
| Render Free — resources | 0.1 CPU / 512 MB RAM | FastAPI fit not measured | VERIFIED |
| Render Free — Free Postgres | Expires 30 days after creation; no backups | Not a production database | VERIFIED |
| Render Free — outbound SMTP ports | Ports 25, 465 and 587 blocked | FastAPI on Render cannot send SMTP mail | VERIFIED |
| OpenRouter free model variants | 20 requests/min; 50 requests/day with fewer than 10 credits purchased all time; 1,000/day with 10 or more | Quota is too small for 4,000 visualizations/day | VERIFIED |
| Groq free tier | Limits are per organization in RPM, RPD, TPM and TPD; 429 with `retry-after`. The public table shows base limits for the Developer paid plan. | Exact free values PENDING REVERIFICATION | VERIFIED / PENDING REVERIFICATION |
| Gemini API free tier | A free usage tier exists ("unpaid quota"); limits are per project in RPM, TPM and RPD; the rate-limits page says the free tier has no spend-based rate limit, which does not mean zero charges if billing is attached; model availability and limits vary | Exact free per-model values PENDING REVERIFICATION | VERIFIED / PENDING REVERIFICATION |
| Gemini API unpaid-service terms | Unpaid Services include unpaid quota in Gemini API. Google uses submitted content and responses to provide, improve and develop Google products and machine learning technologies. Human reviewers may read, annotate and process API input and output. The terms state: "Do not submit sensitive, confidential, or personal information to the Unpaid Services." API clients available to users in the EEA, Switzerland or the UK must use Paid Services only. | Customer photographs and personal data must not go to the Gemini unpaid quota. | VERIFIED (25 Dec 2026) |

Theoretical headroom is not measured capacity. The 20,000 daily cloud requests fit the Workers daily request allowance, but Workers CPU time and Supabase egress need measurement before any claim of capacity. Free allowances are not guaranteed capacity, availability or production readiness. Providers can change limits, terms or prices. Zero cost holds only while usage stays inside the current free allocation and the owner keeps billing disabled.

## 5. Proposed architecture evaluation

### 5.1 Frontend

| Item | Evaluation | Label |
| --- | --- | --- |
| Existing Next.js 16.5.3 app | Keep as the only frontend. Mobile, tablet and laptop layouts remain a requirement. | ACCEPTED / PROPOSED |
| Cloudflare Workers compatibility | Cloudflare recommends `vinext` (beta) for Next.js on Workers. The OpenNext adapter remains for existing OpenNext apps. Run `npx vinext check` before any migration. Compatibility of `proxy.ts`, server components, cookies and the auth routes is not verified. | PROPOSED / PENDING |
| Cloudflare Pages | Suitable for static exports only. The current app uses server routes, proxy and cookie refresh, so a static export would lose server-side session refresh. | PROPOSED / PENDING |
| Free subdomain | `*.workers.dev` or `*.pages.dev` for the initial beta. Production cookies need `Secure` and correct redirect URLs in Supabase. | PROPOSED |
| PWA installation | Needs a web manifest, icons and a service worker. Service worker must not cache private responses or auth cookies. Not implemented. | FUTURE TASK |

Workers Free CPU limit of 10 ms is the main risk for server-rendered auth pages. Evidence is needed before choosing Workers for the frontend.

### 5.2 Backend

| Item | Evaluation | Label |
| --- | --- | --- |
| Keep FastAPI | Preserve the verified Phase 03A and 03B.1 code, contracts and tests. | ACCEPTED |
| Lightweight cloud API adapter | A proposed thin ASGI entry point for cloud hosts. It must reuse the same authorization, storage and error envelopes. No adapter exists. | PROPOSED |
| Render free hosting | Proposed for development and evaluation only. The Render Free documentation says the Free instance type is not for production. Spin-down delay, ephemeral disk and blocked SMTP ports must be accepted or worked around. | VERIFIED / PROPOSED |
| No reliance on ephemeral filesystem | Render free loses local files. SQLite and `PrivateStorage` cannot persist there. Production needs a database and, if cloud sync is approved, an object store. | VERIFIED / PROPOSED |
| Python 3.11 runtime | Keep as target. FastAPI cold start and memory fit in 512 MB are not measured. | PENDING |

Python FastAPI, OpenCV, NumPy and Pillow are not claimed to run on Cloudflare Workers. No compatibility or performance evidence exists for that deployment. Keep FastAPI on a Python-capable host or keep it local. Any Worker layer would be a separate TypeScript adapter with its own verification.

### 5.3 Database

| Item | Evaluation | Label |
| --- | --- | --- |
| SQLite for local development | Keep unchanged. | ACCEPTED |
| Supabase PostgreSQL for production | Evaluate the Free plan database: 500 MB and 5 GB egress, paused after one week without activity, no automatic backups on Free. | PROPOSED / PENDING |
| Row Level Security (RLS) | Proposed as a second defence layer. Backend owner-scoped queries stay the primary control. Needs a separate database role from the auth service. | PROPOSED |
| Owner-scoped authorization | Preserve every existing owner check. The verified Supabase subject UUID stays the owner identifier. | ACCEPTED |
| Versioned migrations | Keep Alembic. Confirm migrations on PostgreSQL, then add a PostgreSQL migration run. | FUTURE TASK |
| Backup and restore | Free Supabase has no automatic backups. Requires a manual owner-run dump and a tested restore. | FUTURE TASK |

Using Supabase database and storage with this app would need the owner to revisit the Phase 03B.1 rule that no Supabase database is used. That change requires an approved architecture decision.

### 5.4 Computer vision

| Item | Evaluation | Label |
| --- | --- | --- |
| Browser-based ONNX Runtime Web | `onnxruntime-web` runs models in the browser with WASM (CPU), WebGPU, WebGL or WebNN execution. WASM supports all ONNX operators; WebGPU and WebGL support a subset. Keeps images on the device and works offline. | VERIFIED / PROPOSED |
| WebGPU when supported | Use when the browser supports it. | PROPOSED |
| WebAssembly CPU fallback | Required fallback path. Performance on phones is not measured. | PROPOSED / PENDING |
| Canvas or qualified WebGL rendering | Rendering stays deterministic. GPU differences must not change output pixels; qualified path must be tested with golden files. | PROPOSED |
| OpenCV.js | Only where it adds needed image operations. Adds download size. | PROPOSED / PENDING |
| Lightweight model qualification | Models must be small enough for phone memory. No model is selected or downloaded in this phase. | FUTURE TASK |
| Manual mask correction fallback | Required when confidence is below threshold, as in the current specification. | ACCEPTED |
| Model licences, checkpoints, training data, browser support, quality | Must be verified separately. No candidate is approved, and no browser inference path has passed any production quality gate. | FUTURE TASK |

### 5.5 Storage

| Item | Evaluation | Label |
| --- | --- | --- |
| Local-first originals | Keep original room photographs on the user's device. Immutable, never edited in place. | PROPOSED |
| IndexedDB evaluation | Planned store for originals and project data in the browser. Size and eviction behavior differ by browser and are not verified. | PROPOSED / PENDING |
| Local catalogue caching | Cache approved catalogue assets locally. Cached assets stay versioned and read-only. | PROPOSED |
| Optional quota-limited cloud sync | Off by default. Needs explicit user action and a hard quota. | PROPOSED |
| Import / export | Project package import and export supports moving between devices. | FUTURE TASK |
| User-controlled deletion | Deletion removes local and synced copies. | ACCEPTED |
| Recovery from browser storage loss | Prompt users to export, and show a clear message when storage is cleared or evicted. | FUTURE TASK |
| Supabase Storage | 1 GB free, 50 MB max upload, Basic CDN on Free. Optional. | VERIFIED / PROPOSED |
| Cloudflare R2 | 10 GB-month free Standard storage, free egress, charges beyond free. Optional only; never activated automatically. | VERIFIED / PROPOSED |

### 5.6 AI orchestration

| Item | Evaluation | Label |
| --- | --- | --- |
| Providers evaluated | Gemini, Groq, OpenRouter, Cloudflare Workers AI, and other qualified free providers. | PROPOSED |
| Cloudflare Workers AI free allowance | Official limits not checked in this review. | PENDING REVERIFICATION |
| Free-model allowlist | Only listed free models may be called. Paid model IDs are rejected. | PROPOSED |
| Provider-independent interface | One internal interface. Routing by capability. | PROPOSED |
| Quota tracking and bounded retries | Track per-provider usage; retry a small fixed number of times; stop on quota errors. | PROPOSED |
| Structured response validation | Validate every response against strict schema; reject on failure. | ACCEPTED |
| No automatic paid fallback | Never switch to a paid model or paid plan automatically. | ACCEPTED |
| Backend-only credentials | Provider keys stay on the backend and out of the repository. | ACCEPTED |
| No private customer images to external providers by default | Local-first processing. External transfer needs explicit consent, as in the security specification. | ACCEPTED |
| Free-tier data-use terms | Gemini terms are VERIFIED (25 Dec 2026): Google uses content submitted to Unpaid Services to improve and develop its products and machine learning technologies; human reviewers may read, annotate and process API input and output; the terms say not to submit sensitive, confidential or personal information to Unpaid Services; and API clients available to users in the EEA, Switzerland or the UK must use Paid Services only. OpenRouter and Groq terms still need review before real data. | VERIFIED / PENDING REVERIFICATION |
| Gemini unpaid quota for this product | No customer photograph, room image or personal data goes to the Gemini unpaid quota. Gemini stays optional and disabled by default, and is limited to non-confidential text with explicit user action and consent. | ACCEPTED / PROPOSED |

AI text services do not replace deterministic rendering. Category selection and product identity stay rule-based and catalogue-grounded.

### 5.7 Booklet and catalogue management

| Item | Evaluation | Label |
| --- | --- | --- |
| Digital PDF catalogue upload | Accept digital PDF catalogues from approved brands. | PROPOSED |
| Scanned physical booklet support | Accept scanned booklets as images or PDF. | PROPOSED |
| PDF extraction and OCR | Extract text layer; OCR only when no text layer exists. OCR accuracy is PENDING. | PROPOSED / PENDING |
| Product ID extraction and category classification | Extract product IDs, then classify into approved categories. | PROPOSED |
| Original product asset preservation | Keep original page images and extracted assets unchanged, with hashes. | PROPOSED |
| Human verification | A person confirms extracted IDs, categories and assets before catalogue use. | PROPOSED |
| Identity | Product identity is brand, product ID and asset version. | ACCEPTED |
| Licensing and redistribution controls | Catalogue use requires verified rights. Redistribution rules are recorded per brand. | ACCEPTED |

### 5.8 Authentication

| Item | Evaluation | Label |
| --- | --- | --- |
| Supabase Auth | Keep the verified Phase 03B.1 foundation. | ACCEPTED |
| Google OAuth | Evaluate later. Needs a Google Cloud OAuth client, Supabase provider setup and redirect allowlisting. | PROPOSED / FUTURE TASK |
| Free transactional SMTP | Evaluate providers such as Resend, Brevo, Postmark, SendGrid or ZeptoMail. Free quotas are not verified. | PENDING REVERIFICATION |
| Registration rate limits | Add limits for public registration. Supabase already limits sign-up requests per IP and per user; app limits add protection. | PROPOSED |
| Cloudflare Turnstile | Evaluate free CAPTCHA protection. Free quota not verified. | PENDING REVERIFICATION |
| Production redirect URLs | Set the production Site URL and callback URL, and keep localhost only for development. | FUTURE TASK |

### 5.9 Production operations

| Item | Evaluation | Label |
| --- | --- | --- |
| Monitoring without confidential payloads | Metric counts and outcomes only. No emails, images, tokens or paths. | ACCEPTED |
| Error reporting | Structured errors with correlation IDs. Free error-reporting quota not verified. | PROPOSED / PENDING |
| Database backup and restore | Manual dumps on Free. A restore must be tested before real users. | FUTURE TASK |
| Rate limiting | Per-user and per-IP limits to protect free quotas. | PROPOSED |
| Resource quotas | Cap sync bytes, catalogue size and AI requests per user. | PROPOSED |
| Deployment rollback | Keep the previous deployment artifact. Render rollback covers two previous deploys; Workers keep recent versions. | VERIFIED / PROPOSED |
| Dependency scanning | Keep lockfile pinning and current scanning steps. | ACCEPTED |
| Privacy controls | Data export and deletion. No external transfer without consent. | ACCEPTED |

## 6. Verified provider documentation

All pages were read on 25 December 2026.

| Source | URL | Confirmed facts |
| --- | --- | --- |
| Supabase pricing | https://supabase.com/pricing | Free: $0; 50,000 MAU; 500 MB database; 5 GB egress and 5 GB cached egress; 1 GB storage; 2 active projects; paused after 1 week inactivity; unlimited API requests; custom SMTP included; no automatic backups on Free. |
| Supabase custom SMTP | https://supabase.com/docs/guides/auth/auth-smtp | Built-in sender accepts only organization team addresses and sends 2 messages per hour on every plan; custom SMTP or the Send Email hook works on Free; enabling custom SMTP in the dashboard raises the limit to 30 messages per hour; CAPTCHA protection is recommended against sign-up abuse. |
| Cloudflare Workers limits | https://developers.cloudflare.com/workers/platform/limits/ | Free: 100,000 requests/day; 10 ms CPU per request; 128 MB memory; 50 subrequests; 6 simultaneous connections; 64 vars; 64 MiB worker; static assets 20,000 files at 25 MiB each; Error 1027 above the daily limit; route fail-open or fail-closed option. |
| Cloudflare R2 pricing | https://developers.cloudflare.com/r2/pricing/ | Free tier: 10 GB-month Standard storage, 1M Class A operations, 10M Class B operations, free egress; free tier applies to Standard only; beyond-free rates and unit rounding; Standard storage price becomes $0.0185/GB-month on 1 Jan 2027. |
| Cloudflare Next.js guide | https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/ | Cloudflare recommends `vinext` (beta) for Next.js on Workers; OpenNext adapter for existing OpenNext apps; static Next.js on Pages only for static export; compatibility check with `npx vinext check`. |
| Render free tier | https://render.com/docs/free | Free web service: spins down after 15 min without inbound traffic, about 1 min to spin up; ephemeral filesystem; 750 instance hours per workspace per month; 0.1 CPU / 512 MB RAM; outbound ports 25, 465, 587 blocked; Free Postgres expires after 30 days and has no backups; docs say not for production. |
| ONNX Runtime Web | https://onnxruntime.ai/docs/tutorials/web/ | `onnxruntime-web` runs in-browser with `webgpu`, `webgl`, `webnn` or WASM (CPU); WASM supports all ONNX operators; GPU options support a subset; keeps data on device; works offline; model must fit the device. |
| Groq rate limits | https://console.groq.com/docs/rate-limits | Limits measured in RPM, RPD, TPM and TPD; applied per organization; 429 with `retry-after`; the published table shows base limits for the Developer plan; exact limits are shown in each account. |
| OpenRouter limits | https://openrouter.ai/docs/api_reference/limits | `:free` models: 20 requests/min and 50 requests/day with fewer than 10 credits purchased all time; 1,000 requests/day with 10 or more credits; 402 and 429 errors; daily quota visible in `GET /api/v1/key`. |
| Gemini API rate limits | https://ai.google.dev/gemini-api/docs/rate-limits | Free usage tier exists; limits per project in RPM, TPM and RPD, reset at midnight Pacific; page says the free tier has no spend-based rate limit (not a guarantee of zero charges if billing is attached); limits vary by model. |
| Gemini API additional terms | https://ai.google.dev/gemini-api/docs/terms (effective 23 March 2026; the older `/gemini-api/terms` address showed the AI Studio documentation index on 25 December 2026) | Unpaid Services include unpaid quota in Gemini API; Google uses submitted content and responses to improve and develop its products and machine learning technologies; human reviewers may read, annotate and process input and output; do not submit sensitive, confidential or personal information to Unpaid Services; API clients available to users in the EEA, Switzerland or the UK must use Paid Services only; Gemini API is a Paid Service only through a Cloud project with an active billing account. |

## 7. Pending reverification

| Claim | Reason |
| --- | --- |
| Free-tier rate limits for each Gemini model | The rate-limits page reads limits dynamically in AI Studio. |
| Groq free-tier numeric limits | Public page shows Developer plan base limits. |
| Cloudflare Workers AI free allocation | Not checked in this review. |
| Cloudflare Turnstile free quota | Not checked in this review. |
| Free SMTP provider quotas and terms | Provider names appear on the Supabase page; free quotas were not checked. |
| IndexedDB storage limits and eviction behavior on mobile browsers | Not checked in this review. |
| OpenRouter and Groq data-use terms for private data | Not checked in this review. |
| FastAPI memory and cold-start fit on Render Free (0.1 CPU, 512 MB) | Not measured. |
| `vinext` compatibility with this app's proxy, cookies and routes | Not run. |
| Supabase PostgreSQL migration and RLS behavior for the Phase 03A schema | Not tested. |

## 8. Future implementation tasks (not approved)

- Run `vinext check` and record compatibility results for the current frontend.
- Prototype a PostgreSQL migration of the Phase 03A schema with owner-scoped queries and RLS policies.
- Benchmark candidate browser models on a phone, tablet and laptop with WebGPU and WASM.
- Prototype IndexedDB storage, local catalogue cache, import/export and storage-loss recovery.
- Add a quota tracker and a free-model allowlist behind a provider-independent interface.
- Add catalogue PDF extraction, OCR and human verification workflow.
- Configure a free SMTP provider, Turnstile and production redirect URLs.
- Define backup, restore, rollback, rate-limit and monitoring procedures.

## 9. Open production blockers

- Public deployment requires HTTPS, production redirect URLs and cookie policy review.
- Custom SMTP or a Send Email hook is required for arbitrary email recipients.
- Google OAuth setup is not done.
- Free Supabase pauses after 1 week without database activity; a beta needs a manual restore step.
- Free tier has no automatic backups; backup and restore are manual and untested.
- No project, room, upload, catalogue, rendering or AI route exists.
- Browser inference performance, model licences and quality are unverified.
- Workers Free CPU limit, Render Free memory fit and any Python FastAPI or OpenCV behaviour on Workers are unmeasured or unsupported by evidence.
- Zero cost is not guaranteed: free limits, terms and prices can change.
- Gemini unpaid quota cannot take customer photographs or personal data; external AI stays optional, disabled by default and limited to non-confidential text with consent.
- Free-tier terms for OpenRouter, Groq and the remaining providers are not verified for private data.
- Access-token revocation before expiry is not implemented.
- Data retention, encryption and deletion controls are not implemented.

## 10. Related documents

- [Product requirements](PRODUCT_REQUIREMENTS.md)
- [System architecture](SYSTEM_ARCHITECTURE.md)
- [Security and data isolation](SECURITY_AND_DATA_ISOLATION.md)
- [Development roadmap](DEVELOPMENT_ROADMAP.md) — Phase 03G (planning approved; implementation not approved)
- [Architecture decisions](ARCHITECTURE_DECISIONS.md)
