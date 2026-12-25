# Production feasibility — zero-cost strategy (research)

**Status**: RESEARCH, updated 25 December 2026. Phase 03G is an approved planning checkpoint only (25 December 2026). Implementation, deployment and architecture changes are not approved. No architecture decision is accepted by this document. This update adds AWS Amplify Gen 3 findings, an alternative-platform comparison and a production blocker register. It does not replace Supabase Auth, migrate the database or activate any service.
**Scope**: research and documentation only. No dependency, model, service or billing change was made.

This document records the owner's zero-cost production requirements, the proposed production architecture, the provider facts verified on 25 December 2026 (including AWS Amplify Gen 3 and alternative platforms), and the points that still need evidence. Nothing here replaces the approved Phase 01 specification, the contracts in [Data contracts](DATA_CONTRACTS.md) or the decisions in [Architecture decisions](ARCHITECTURE_DECISIONS.md). New decisions stay PENDING until the owner approves them with evidence. Production architecture changes need a future ADR approval and empirical verification.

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
| AWS Amplify Gen 3 Basic — monthly plan price | $0 per month for Amplify: up to 25 apps, 2 environments each, 2 backends, 10 branches | Covers the whole account; other AWS services bill separately | VERIFIED |
| AWS Amplify Gen 3 Basic — hosting compute | 5 vCPU-hours and 400 GB-hours memory per month, builds included | Builds and server renders share the pool | VERIFIED |
| AWS Amplify Gen 3 Basic — CDN delivery | 1 million CDN requests and 100 GB data transfer per month | Content delivery pauses for the rest of the cycle on exceed | VERIFIED |
| AWS Amplify Gen 3 Basic — backend compute | 100 BCU-hours per backend per month (not shared); 1 BCU is about 2 GiB memory; maximum 1 BCU | At 0.5 BCU awake, 100 BCU-hours covers about 200 awake hours per month (planning calculation) | VERIFIED / ASSUMPTION |
| AWS Amplify Gen 3 Basic — database storage | 1 GB-month per branch, up to 2 GB-months for the account | A branch at 1 GiB pauses the backend | VERIFIED |
| AWS Amplify Gen 3 Basic — backend sleep and pause | Sleeps after 5 min idle (wakes in seconds); pauses after 7 days inactivity, BCU exhaustion or branch storage limit; manual `aws amplifygen3 backend resume` needed | Not an always-on backend | VERIFIED |
| AWS Amplify Gen 3 Basic — point-in-time restore | None; restore is refused on Basic | Manual dump needed; backups exist but cannot be restored on Basic | VERIFIED |
| AWS Amplify Gen 3 Basic — auth email | Shared sender sends about 100 auth emails per AWS account, Region and UTC day across all backends; custom SMTP sets no daily limit; reserved test domains dropped | Verification and password-reset flows exist; not approved as a replacement for Supabase Auth | VERIFIED |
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
| AWS Amplify Gen 3 hosting | Next.js adapter supports 15.5.15 and later, recommends 16.2 and later and supports `proxy.ts` from 16.2 and later; SSR runs on Node.js 24 (no edge runtime for routes); server compute, builds and middleware share one compute function; 9 Regions including Asia Pacific (Mumbai). Compatibility of this app with the adapter is not tested. | VERIFIED / PENDING |
| Free subdomain | `*.workers.dev` or `*.pages.dev` for the initial beta. Production cookies need `Secure` and correct redirect URLs in Supabase. | PROPOSED |
| PWA installation | Needs a web manifest, icons and a service worker. Service worker must not cache private responses or auth cookies. Not implemented. | FUTURE TASK |

Workers Free CPU limit of 10 ms is the main risk for server-rendered auth pages. Evidence is needed before choosing Workers for the frontend.

### 5.2 Backend

| Item | Evaluation | Label |
| --- | --- | --- |
| Keep FastAPI | Preserve the verified Phase 03A and 03B.1 code, contracts and tests. | ACCEPTED |
| Lightweight cloud API adapter | A proposed thin ASGI entry point for cloud hosts. It must reuse the same authorization, storage and error envelopes. No adapter exists. | PROPOSED |
| Render free hosting | Proposed for development and evaluation only. The Render Free documentation says the Free instance type is not for production. Spin-down delay, ephemeral disk and blocked SMTP ports must be accepted or worked around. | VERIFIED / PROPOSED |
| AWS Amplify Gen 3 compute | Hosting compute runs server-rendered framework output on Node.js 24 and does not host Python FastAPI or OpenCV. No claim is made that the FastAPI backend runs on Amplify. A Python-capable host is still needed. | VERIFIED / PROPOSED |
| No reliance on ephemeral filesystem | Render free loses local files. SQLite and `PrivateStorage` cannot persist there. Production needs a database and, if cloud sync is approved, an object store. | VERIFIED / PROPOSED |
| Python 3.11 runtime | Keep as target. FastAPI cold start and memory fit in 512 MB are not measured. | PENDING |

Python FastAPI, OpenCV, NumPy and Pillow are not claimed to run on Cloudflare Workers. No compatibility or performance evidence exists for that deployment. Keep FastAPI on a Python-capable host or keep it local. Any Worker layer would be a separate TypeScript adapter with its own verification.

### 5.3 Database

| Item | Evaluation | Label |
| --- | --- | --- |
| SQLite for local development | Keep unchanged. | ACCEPTED |
| Supabase PostgreSQL for production | Evaluate the Free plan database: 500 MB and 5 GB egress, paused after one week without activity, no automatic backups on Free. | PROPOSED / PENDING |
| AWS Amplify Gen 3 PostgreSQL | Evaluate serverless PostgreSQL included in Basic: 1 GB-month per branch, 2 GB-months per account, 1 BCU maximum, pause and no-restore limits. SQLAlchemy, Alembic and owner-scoped query compatibility are untested. Changing database provider needs an approved ADR. | VERIFIED / PROPOSED / PENDING |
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
| Cloudflare Workers AI free allowance | 10,000 Neurons per day at no charge across Workers Free and Paid; more needs Workers Paid ($0.011 per 1,000 Neurons); some models need paid billing. Small allowance; non-confidential text only with consent. | VERIFIED |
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
| AWS Amplify Gen 3 auth | Integrated email/password auth in the backend. Shared email sender about 100 auth emails per AWS account, Region and UTC day; custom SMTP removes the daily limit but needs a verified provider. Evaluating it does not replace Supabase Auth; a switch needs an approved ADR, an owner-ID migration plan and privacy review. | VERIFIED / PROPOSED / PENDING |
| Google OAuth | Evaluate later. Needs a Google Cloud OAuth client, Supabase provider setup and redirect allowlisting. | PROPOSED / FUTURE TASK |
| Free transactional SMTP | Evaluate providers such as Resend, Brevo, Postmark, SendGrid or ZeptoMail. Free quotas are not verified. | PENDING REVERIFICATION |
| Registration rate limits | Add limits for public registration. Supabase already limits sign-up requests per IP and per user; app limits add protection. | PROPOSED |
| Cloudflare Turnstile | Evaluate free CAPTCHA protection. Official plans page: free, up to 20 widgets per account, unlimited challenges, up to 10 hostnames per widget. | VERIFIED / PROPOSED |
| Production redirect URLs | Set the production Site URL and callback URL, and keep localhost only for development. | FUTURE TASK |

### 5.9 Production operations

| Item | Evaluation | Label |
| --- | --- | --- |
| Monitoring without confidential payloads | Metric counts and outcomes only. No emails, images, tokens or paths. | ACCEPTED |
| Error reporting | Structured errors with correlation IDs. Free error-reporting quota not verified. | PROPOSED / PENDING |
| Database backup and restore | Manual dumps on Free. A restore must be tested before real users. | FUTURE TASK |
| Rate limiting | Per-user and per-IP limits to protect free quotas. | PROPOSED |
| Resource quotas | Cap sync bytes, catalogue size and AI requests per user. | PROPOSED |
| Deployment rollback | Keep the previous deployment artifact. Render rollback covers two previous deploys; Workers keep recent versions. Amplify Gen 3 keeps the last 50 successful deployments per environment for instant rollback, but rollbacks do not undo database migrations. | VERIFIED / PROPOSED |
| Ancillary AWS billing | Amplify sends runtime and access logs to Amazon CloudWatch Logs, which bills separately above its own free tier. Amazon S3, Amazon Bedrock, Route 53 and other AWS services bill separately from the Amplify plan. | VERIFIED |
| Dependency scanning | Keep lockfile pinning and current scanning steps. | ACCEPTED |
| Privacy controls | Data export and deletion. No external transfer without consent. | ACCEPTED |

## 6. AWS Amplify Gen 3 feasibility (researched 25 December 2026)

Evidence: official AWS Amplify pricing and user-guide pages listed in §8. All figures are for the Basic plan unless stated. Nothing in this section approves AWS use, an AWS account, an architecture change or a replacement for Supabase Auth. The current AWS documentation uses `aws amplifygen3` commands and `amplify.jsonc` for this offering; older Gen 2 commands such as `npm create amplify` do not apply.

### 6.1 Verified Basic plan facts

| Item | Verified value | Label |
| --- | --- | --- |
| Monthly plan price | $0 per month for Amplify; up to 25 apps, 2 environments per app, 2 backends, 10 concurrent backend branches | VERIFIED |
| CDN delivery | 1 million CDN requests and 100 GB data transfer per month; when either is exceeded, Amplify stops serving the site until the next billing cycle or an upgrade | VERIFIED |
| Hosting compute | 5 vCPU-hours and 400 GB-hours memory per month, shared by builds (including preview builds) and server renders | VERIFIED |
| Backend compute | 100 BCU-hours per backend per month (not shared across backends); 1 BCU is about 2 GiB memory with CPU and networking; maximum 1 BCU on Basic; minimum 0.5 BCU while awake | VERIFIED |
| Database storage | 1 GB-month per branch, up to 2 GB-months for the account; a branch at 1 GiB pauses the backend | VERIFIED |
| Included services | Hosting, integrated serverless PostgreSQL, authentication, data API, Amplify managed firewall and AWS Shield Standard (always-on DDoS protection) | VERIFIED |
| Sleep and wake | After 5 minutes without traffic the backend sleeps (0 BCUs); the next request wakes it in seconds | VERIFIED |
| Pause conditions | 7 days without backend use on Basic; monthly BCU-hours exhausted; branch database reaches the storage limit. A paused backend serves no requests; resume with `aws amplifygen3 backend resume` (a few minutes; not automatic) | VERIFIED |
| Point-in-time recovery | None on Basic; continuous backups are kept, but restore fails on Basic. Manual `aws amplifygen3 db dump` works and excludes auth users | VERIFIED |
| Auth emails | Shared no-reply sender sends about 100 auth emails per AWS account, Region and UTC day across all backends; drops reserved test domains (`example.com`, `example.net`, `example.org`, `.test`, `.example`, `.invalid`, `.localhost`); custom SMTP per environment has no backend daily limit | VERIFIED |
| Verification configuration | Email verification, password reset, sign-in link, one-time code, email change and account deletion flows are configurable; `emailVerification` settings decide when verification is required | VERIFIED |
| Next.js SSR | Supported adapter for Next.js 15.5.15 and later; Next.js 16.2 and later recommended; `proxy.ts` needs 16.2 and later; runs on Node.js 24 in 9 Regions including Asia Pacific (Mumbai); SSR, streaming, ISR, middleware (separate compute function), image optimization, redirects, rewrites and custom headers are supported; edge runtime for routes is not supported | VERIFIED |
| Preview and rollback | Preview environment builds each pull request when connected to Git; instant rollback moves an environment URL to a previous successful deployment in about 5–10 seconds without a rebuild; last 50 successful deployments per environment kept; rollbacks do not undo database migrations | VERIFIED |
| Billing scope | Basic never bills Amplify usage (resources pause at the allowance); overages are off by default and unavailable on Basic. Other AWS services (for example S3, Bedrock, CloudWatch Logs, Route 53) bill separately. AWS Free Tier eligibility and plan changes are separate from Amplify Basic | VERIFIED |

### 6.2 Important limitations

- **Capacity ceiling on Basic:** maximum 1 BCU. Planning calculation from verified values (ASSUMPTION): at the 0.5 BCU awake minimum, 100 BCU-hours covers about 200 awake hours per month. A backend kept awake by traffic beyond that is paused until the next cycle or an approved upgrade. No measured capacity exists for 1,000–5,000 registered users, and no proven 5,000-user capacity is claimed.
- **Sleep and pause:** the backend sleeps after 5 minutes idle (cold wake in seconds) and pauses after 7 days inactive or when BCU-hours run out. A paused backend is not resumed by requests.
- **Database:** 1 GiB per branch pauses the backend. No point-in-time restore on Basic. A site rollback does not roll back the database; each schema change needs its own migration plan and backup.
- **Auth email:** about 100 emails per AWS account, Region and day is small for public sign-up and password recovery at 1,000–5,000 users. Production needs custom SMTP with verified free quotas and terms. Amplify Auth is not assumed to replace the verified Supabase Auth foundation (ADR-019).
- **Billing boundary:** Amplify Basic is free for Amplify, but other AWS services and account-level requirements are separate. Do not create an AWS account, add a payment method or activate services without explicit owner approval.
- **FastAPI and OpenCV:** Amplify hosting compute runs supported framework SSR on Node.js 24. Python FastAPI, OpenCV, NumPy and Pillow are not claimed to run there. A Python-capable host is still required unless the architecture changes through a future ADR.
- **No production decision:** this section records research only. It selects nothing, approves nothing and changes no ADR.

### 6.3 Items to verify before any Amplify decision

- Build and runtime compatibility of this Next.js 16.5.3 app (`proxy.ts`, cookies, auth callback and sign-out routes, `next.config.ts` headers, CSP) with the Amplify Next.js adapter in a disposable preview, not production.
- Measured BCU-hours, hosting compute and CDN use for the illustrative workload, plus a real cold-wake measurement.
- AWS account free-tier eligibility, expiry, payment-method requirements and separate service billing (S3, Bedrock, CloudWatch Logs, Route 53, custom SMTP provider).
- AWS Amplify Gen 3 auth privacy and data-processing terms.
- Whether Supabase PostgreSQL or Amplify PostgreSQL fits the Phase 03A schema, Alembic migrations and owner-scoped queries (03G.2).
- A migration path for raw Supabase subject owner identifiers if the auth provider ever changes. This needs an approved ADR and is not approved.

## 7. Alternative trusted platforms (comparison, researched 25 December 2026)

Official documentation for each provider was reviewed on 25 December 2026 (sources in §8). Limits, free allowances and terms are set by providers and can change. Provider reputation is not evidence that this application is secure, that data is private or that capacity is guaranteed. No platform is selected here. Figures are VERIFIED unless marked PENDING REVERIFICATION or ASSUMPTION.

### 7.1 Cloudflare

| Dimension | Finding | Label |
| --- | --- | --- |
| Free allowances | Workers Free: 100,000 requests/day, 10 ms CPU per request, 128 MB memory. Pages Free: 500 builds/month, 1 concurrent build, unlimited static-asset requests. R2 Free: 10 GB-month Standard storage, 1M Class A and 10M Class B operations/month, free egress. Workers AI: 10,000 Neurons/day. Turnstile: free, up to 20 widgets/account | VERIFIED (Pages numeric bandwidth allowance PENDING REVERIFICATION) |
| Billing and overage risk | Workers Paid starts at $5/month per account; R2 charges above free; Workers AI over 10,000 Neurons/day needs Workers Paid ($0.011 per 1,000 Neurons). Do not activate any paid plan or R2 | VERIFIED |
| Authentication and privacy | No application user authentication; Turnstile CAPTCHA is available free; keep Supabase Auth. Cloudflare data-processing terms for private customer photographs were not reviewed | VERIFIED / PENDING REVERIFICATION |
| Database compatibility | No managed PostgreSQL. D1 is SQLite-compatible (5M rows read/day, 100k rows written/day, 5 GB total, 10 databases, 500 MB per database) and does not replace PostgreSQL migrations | VERIFIED |
| Recovery and backup limits | Object storage is not a database backup. D1 backup and point-in-time recovery behaviour was not verified | PENDING REVERIFICATION |
| Existing Next.js compatibility | Cloudflare recommends `vinext` (beta) for Next.js on Workers; compatibility of this app (proxy.ts, server components, cookies, auth routes) is not tested. Pages supports static export only | VERIFIED / PENDING REVERIFICATION |
| Existing FastAPI compatibility | Python FastAPI, OpenCV, NumPy and Pillow are not claimed to run on Workers; a separate Python host (for example Render Free) is needed | PROPOSED / PENDING |
| Maintenance burden | Medium-high: beta adapter, split frontend and backend hosts, several quotas to monitor | ASSUMPTION |
| Fit for 1,000–5,000 registered users | Unproven. The 10 ms CPU limit and daily request ceiling need measurement; no capacity claim | PENDING REVERIFICATION |

### 7.2 Supabase

| Dimension | Finding | Label |
| --- | --- | --- |
| Free allowances | $0; 50,000 MAU; 500 MB database; 5 GB egress and 5 GB cached egress; 1 GB storage; 2 active projects; custom SMTP included; pause after 1 week inactivity; no automatic backups | VERIFIED |
| Billing and overage risk | Free-plan excess is not billed as an overage; Supabase gives notice/grace and can restrict persistent excess under its Fair Use Policy. Spend Cap is a Pro-only feature. No paid plan or billing is configured | VERIFIED |
| Authentication and privacy | Verified Phase 03B.1 Supabase Auth foundation (email/password, JWKS verification). Built-in email sender is team-only at 2 messages/hour on every plan; custom SMTP or an email hook works on Free and allows 30 messages/hour. Supabase DPA makes Supabase a processor; GDPR compliance is shared responsibility. Privacy review for real customer data is still required | VERIFIED / PENDING REVERIFICATION |
| Database compatibility | PostgreSQL, a good match for SQLAlchemy and Alembic after a migration and RLS test (not yet tested) | VERIFIED / PENDING REVERIFICATION |
| Recovery and backup limits | No automatic backups or point-in-time recovery on Free; manual dump required and untested; projects pause after 1 week of inactivity | VERIFIED |
| Existing Next.js compatibility | Supabase does not host the Next.js SSR app; the frontend stays on a separate host | VERIFIED |
| Existing FastAPI compatibility | Supabase does not host the Python FastAPI app; the backend stays on a separate Python-capable host | VERIFIED |
| Maintenance burden | Medium: keep Supabase plus app hosts; manual pause restore and dumps | ASSUMPTION |
| Fit for 1,000–5,000 registered users | Plausible for auth and a small database inside the free allowances, but pause, egress, retention and backup risks need handling. No capacity guarantee | ASSUMPTION / PENDING REVERIFICATION |

### 7.3 AWS Amplify Gen 3

| Dimension | Finding | Label |
| --- | --- | --- |
| Free allowances | Basic $0/month: 1M CDN requests, 100 GB transfer, 5 vCPU-hours and 400 GB-hours compute including builds, 100 BCU-hours per backend, 1 GB-month database per branch and 2 GB-months per account, managed firewall and Shield Standard | VERIFIED |
| Billing and overage risk | Basic never bills Amplify usage; resources pause at the allowance and overage is unavailable. Other AWS services (S3, Bedrock, CloudWatch Logs, Route 53) bill separately; AWS account free-tier eligibility and expiry are separate. Account/payment requirements are PENDING REVERIFICATION | VERIFIED / PENDING REVERIFICATION |
| Authentication and privacy | Integrated auth; shared sender about 100 auth emails per AWS account, Region and day; custom SMTP has no backend daily limit; reserved test domains are dropped. Amplify auth privacy terms were not reviewed. This does not replace Supabase Auth | VERIFIED / PENDING REVERIFICATION |
| Database compatibility | Serverless PostgreSQL included in Basic; SQLAlchemy, Alembic, owner-scoped queries and RLS are untested. 1 GiB per branch pauses the backend | VERIFIED / PENDING REVERIFICATION |
| Recovery and backup limits | Continuous automated backups exist, but restore and point-in-time recovery are not available on Basic; manual dump excludes auth users; a site rollback does not undo migrations | VERIFIED |
| Existing Next.js compatibility | Supported Next.js adapter covers Next.js 16.5.3 and `proxy.ts`; SSR runs on Node.js 24 with 9 Regions including Mumbai; edge runtime for routes is unsupported. Adapter fit for this app is untested | VERIFIED / PENDING REVERIFICATION |
| Existing FastAPI compatibility | Not supported: hosting compute runs Node.js framework SSR; FastAPI still needs a separate Python-capable host | VERIFIED |
| Maintenance burden | Medium-high: AWS account and billing boundary, Amplify configuration, BCU/pause monitoring and a separate FastAPI host | ASSUMPTION |
| Fit for 1,000–5,000 registered users | Unproven: maximum 1 BCU and 100 BCU-hours per backend (about 200 awake hours at 0.5 BCU) are tight; no proven capacity for 5,000 users | VERIFIED / ASSUMPTION |

### 7.4 Microsoft Azure Static Web Apps

| Dimension | Finding | Label |
| --- | --- | --- |
| Free allowances | Free plan: $0; 100 GB bandwidth/month; 250 MB per app; 3 staging environments; 2 custom domains; managed Azure Functions; preconfigured authentication providers only; no SLA | VERIFIED (research review) |
| Billing and overage risk | Standard plan needed for custom auth registrations, custom roles, private endpoints, larger apps and SLA. Bandwidth overage is unavailable on Free; exact behaviour at the cap is PENDING REVERIFICATION | VERIFIED / PENDING REVERIFICATION |
| Authentication and privacy | Preconfigured provider integration only on Free; keep Supabase Auth. Invitation/role limits and privacy terms were not reviewed | VERIFIED / PENDING REVERIFICATION |
| Database compatibility | No database included; requires an external PostgreSQL provider such as Supabase or Neon | VERIFIED |
| Recovery and backup limits | No included database or database backup/restore; staging environments are not backups | VERIFIED |
| Existing Next.js compatibility | Hybrid Next.js SSR is in preview with documented limits; linked APIs are not supported with hybrid Next.js per Microsoft documentation. Full feature fit is PENDING REVERIFICATION | VERIFIED (research review) / PENDING REVERIFICATION |
| Existing FastAPI compatibility | Managed functions are HTTP-triggered with listed Python runtimes, but standalone FastAPI/ASGI deployment is not established | PENDING REVERIFICATION |
| Maintenance burden | Medium: needs a separate database and likely a separate FastAPI host; preview SSR limits add risk | ASSUMPTION |
| Fit for 1,000–5,000 registered users | Not a full-stack fit for the Next.js SSR, FastAPI and PostgreSQL stack. Reference only | ASSUMPTION |

### 7.5 Neon PostgreSQL

| Dimension | Finding | Label |
| --- | --- | --- |
| Free allowances | $0; 100 projects; 10 branches/project; 100 CU-hours/project/month with autoscaling up to 2 CU (about 8 GB RAM); 1 GB storage/project up to 20 GB account; 5 GB public network transfer/project/month; scale to zero after 5 minutes (cannot be disabled); 1 manual snapshot; 1 day monitoring | VERIFIED |
| Billing and overage risk | Exceeding 100 CU-hours or 5 GB transfer suspends compute until the next billing period or an upgrade (HTTP 402; SQLSTATE 53000). Spending notifications are not available on Free. Automatic paid conversion and storage-cap behaviour are PENDING REVERIFICATION | VERIFIED / PENDING REVERIFICATION |
| Authentication and privacy | Database-only service; keep Supabase Auth. Free includes 60,000 Managed Better Auth MAU/project, not evaluated. Privacy and data-processing terms were not reviewed | VERIFIED / PENDING REVERIFICATION |
| Database compatibility | PostgreSQL, a candidate for SQLAlchemy and Alembic after migration and RLS testing (not tested) | VERIFIED / PENDING REVERIFICATION |
| Recovery and backup limits | Instant restore history up to 6 hours, limited to 1 GB of changes per project, plus 1 manual snapshot. No longer-window recovery on Free | VERIFIED |
| Existing Next.js compatibility | Database only; Next.js needs a separate host | VERIFIED |
| Existing FastAPI compatibility | Database only; FastAPI needs a separate Python-capable host | VERIFIED |
| Maintenance burden | Low for the database itself, but adds another provider and quota to monitor | ASSUMPTION |
| Fit for 1,000–5,000 registered users | Plausible for a small beta database if storage, egress and compute stay inside Free. 6-hour recovery and 5 GB egress are limiting; no capacity measurement | ASSUMPTION / PENDING REVERIFICATION |

### 7.6 Google Firebase

| Dimension | Finding | Label |
| --- | --- | --- |
| Free allowances | Spark: Firestore 1 GiB stored, 50,000 reads/day, 20,000 writes/day, 20,000 deletes/day, 10 GiB outbound/month; Authentication with Identity Platform 3,000 daily active users (tier 2: 2 daily active users), registered accounts unlimited; email verification 1,000/day, password reset 150/day, email link sign-in 5/day; Hosting 10 GB storage and 10 GB/month transfer | VERIFIED (research review) |
| Billing and overage risk | Firebase App Hosting (Next.js) requires the Blaze pay-as-you-go plan; Cloud Storage for Firebase and Firestore backups/PITR also require billing. Spark limits stop or block the service. Blaze overage details are PENDING REVERIFICATION | VERIFIED / PENDING REVERIFICATION |
| Authentication and privacy | Firebase Authentication only; Spark caps daily active users, not registered accounts. Not the verified Supabase Auth foundation; switching needs an ADR. Privacy terms were not reviewed | VERIFIED / PENDING REVERIFICATION |
| Database compatibility | Firestore is NoSQL, not PostgreSQL. It does not support the Phase 03A SQLAlchemy schema or Alembic migrations without a rewrite | VERIFIED |
| Recovery and backup limits | Firestore backups and point-in-time recovery are not free and require billing; Spark has no managed backup/restore for this stack | VERIFIED (research review) |
| Existing Next.js compatibility | Hosting serves static sites; Firebase App Hosting for Next.js requires Blaze, so zero cost is not assured | VERIFIED |
| Existing FastAPI compatibility | Python Cloud Functions are not verified for hosting an ASGI FastAPI app; a separate Python host is needed | PENDING REVERIFICATION |
| Maintenance burden | High: NoSQL and auth rewrites, plus Blaze billing boundaries | ASSUMPTION |
| Fit for 1,000–5,000 registered users | Poor fit for the existing PostgreSQL and FastAPI stack; Spark has no SQL database | ASSUMPTION |

### 7.7 Oracle Cloud Infrastructure (Always Free)

| Dimension | Finding | Label |
| --- | --- | --- |
| Free allowances | Always Free Autonomous AI Database: 20 GB storage each, maximum 2 per tenancy, 30 simultaneous sessions, about 3–6 simultaneous HTTP users; plus up to 2 AMD VM.Standard.E2.1.Micro instances and Ampere A1 allowance (1,500 OCPU-hours and 9,000 GB-hours/month, about 2 OCPUs/12 GB total) | VERIFIED (research review) |
| Billing and overage risk | Always Free Autonomous Database is not billed until changed to a paid instance; upgrading the account does not charge Always Free resources, but usage beyond free limits can be charged. Overages and idle-reclamation criteria are PENDING REVERIFICATION | VERIFIED (research review) / PENDING REVERIFICATION |
| Authentication and privacy | No managed application authentication; self-managed on VMs. Privacy terms were not reviewed | VERIFIED / PENDING REVERIFICATION |
| Database compatibility | Oracle Database (19c or 26ai), not PostgreSQL. No SQLAlchemy/Alembic compatibility with the PostgreSQL plan without a rewrite; 30-session limit | VERIFIED |
| Recovery and backup limits | Always Free Autonomous Database has no long-term or manual backups to object storage and no restore; auto-stopped after 7 days inactive; stopped or inactive for 90 cumulative days may be permanently deleted | VERIFIED |
| Existing Next.js compatibility | Self-managed VMs only; maintenance, TLS, patching and backups are the owner's work; idle compute can be reclaimed | VERIFIED (research review) / ASSUMPTION |
| Existing FastAPI compatibility | Self-managed VMs could run FastAPI but carry full server operations; no managed platform support | ASSUMPTION |
| Maintenance burden | Very high: operating system patches, TLS, backups, network security and database administration | ASSUMPTION |
| Fit for 1,000–5,000 registered users | Not suitable for a low-maintenance zero-cost public beta with PostgreSQL and auth requirements. Reference only | ASSUMPTION |

### 7.8 Comparison summary

| Platform | Role evaluated | Main free limit that can stop service | Billing risk | Recovery limit | Next.js | FastAPI | Maintenance | Planning status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Cloudflare | Frontend host; optional storage, AI, CAPTCHA | Workers 100k requests/day and 10 ms CPU; Workers AI 10k Neurons/day | R2, Workers Paid and AI beyond free need paid plans | D1 backup unverified | `vinext` beta, untested | Not supported | Medium-high | Evaluate hosting in 03G.1 |
| Supabase | Auth; optional PostgreSQL and storage | 500 MB DB, 1-week idle pause, 5 GB egress | Free excess not billed; Pro-only spend cap; no billing configured | No automatic backups or PITR on Free | Separate host needed | Separate host needed | Medium | Keep auth; evaluate PostgreSQL in 03G.2 |
| AWS Amplify Gen 3 | Frontend hosting; optional PostgreSQL and auth | 100 BCU-hours/backend, 1 BCU max, 1 GiB/branch, 5 vCPU-hours, 1M requests/100 GB, 5-minute sleep, 7-day pause | Basic never bills Amplify; other AWS services bill separately; overage unavailable | No restore on Basic; dump excludes auth users | Supported adapter covers Next 16.5.3; untested | Not supported (Node 24 SSR only) | Medium-high | Evaluate hosting in 03G.1; PostgreSQL in 03G.2 |
| Azure Static Web Apps | Static or hybrid frontend; functions | Free bandwidth and app size; hybrid Next.js preview limits | Standard needed for custom auth, SLA, more storage | No included database | Hybrid preview with limits | Not established | Medium | Not a full-stack fit; reference |
| Neon PostgreSQL | PostgreSQL only | 1 GB/project, 100 CU-hours/project, 5 GB egress; 5-minute scale to zero | Compute suspends on exhaust; upgrade to resume sooner | 6-hour instant restore, 1 manual snapshot | Separate host needed | Separate host needed | Low (DB only) | Evaluate PostgreSQL in 03G.2 |
| Firebase Spark | Hosting, auth and NoSQL | 1 GiB Firestore; 3,000 daily active users; App Hosting and Cloud Storage need Blaze | Blaze required for App Hosting, storage and PITR | Backups require billing | App Hosting needs Blaze | Not verified | High (NoSQL rewrite) | Not compatible with PostgreSQL stack; reference |
| Oracle OCI Always Free | VMs and Autonomous Database | 20 GB ADB, 30 sessions, 1,500 OCPU-hours; 7-day auto-stop | Upgrade/overage possible; paid needed for backups | No backup or restore on Always Free; 90-day deletion risk | Self-managed VMs | Self-managed VMs | Very high | Not suitable; reference |

The planning status column is a note only. No platform is selected. Final selection is 03G.6 and requires owner approval and an ADR.

## 8. Verified provider documentation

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
| AWS Amplify pricing | https://aws.amazon.com/amplify/pricing/ | Basic: $0/month; 25 apps, 2 environments each, 2 backends, 10 branches; 5 vCPU-hours and 400 GB-hours compute including builds; 100 BCU-hours per backend; 1 GB database storage per backend (1 GB-month per branch, 2 GB-months per account); 1M CDN requests; 100 GB data transfer; AWS WAF and AWS Shield Standard; 1 BCU maximum on Basic; 1 BCU is about 2 GiB memory; 0.5 BCU minimum while awake; 5-minute idle sleep; pauses at allowance on Basic; Basic never billed for Amplify; overages off and unavailable on Basic; S3, Bedrock and other AWS services bill separately; content delivery stops at the allowance on exceed; WAF-blocked and DDoS traffic do not count against the allowance. |
| AWS Amplify pricing and spend limits | https://docs.aws.amazon.com/amplify/latest/userguide/pricing.html | Basic: 1 GB-month per branch and up to 2 GB-months per account; backend pauses on 7 days inactivity, exhausted BCU-hours or branch reaching 1 GiB; a backend compute pause stays until manual resume; database storage is metered even when paused; allowances reset each billing cycle; CloudWatch Logs billed separately; up to 10 Basic plans per AWS organization. |
| AWS Amplify capacity | https://docs.aws.amazon.com/amplify/latest/userguide/backend-capacity.html | Serverless PostgreSQL; maximum capacity 1 BCU on Basic, 4 on Pro, 16 on Pro Plus; sleeps after 5 minutes (not a pause); pauses on 7 days inactivity, exhausted BCU-hours on the free plan or branch storage limit; a paused backend keeps data, serves no requests and a request does not resume it; `aws amplifygen3 backend resume`; resume refused while over the storage limit or while free BCU-hours are used. |
| AWS Amplify auth emails | https://docs.aws.amazon.com/amplify/latest/userguide/backend-auth-email.html | Shared sender sends about 100 auth emails per AWS account, Region and UTC day across all backends; verification, password reset, sign-in link, one-time code, email change and account deletion emails; shared sender drops reserved testing domains (`example.com`, `example.net`, `example.org`, `.test`, `.example`, `.invalid`, `.localhost`); custom SMTP per environment, no daily limit on your own server; custom templates used only with custom SMTP; SMTP credentials stored as backend secrets. |
| AWS Amplify backups | https://docs.aws.amazon.com/amplify/latest/userguide/backend-backups.html | Continuous automated backups per branch; production restore window configurable 1–7 days on Pro and up to 14 days on Pro Plus; Basic restore fails with "The Amplify Basic plan does not include point-in-time restore."; a restore creates a new backend branch; manual `aws amplifygen3 db dump` excludes users' accounts; deleting the app or removing the backend deletes databases and backups. |
| AWS Amplify SSR supported features | https://docs.aws.amazon.com/amplify/latest/userguide/ssr-supported-features.html | Next.js supported from 15.5.15; Next.js 16.2 and later recommended; `proxy.ts` needs Next.js 16.2 and later; middleware runs in a separate compute function; SSR, streaming, SSG, ISR, on-demand revalidation, image optimization, redirects, rewrites, headers and i18n are supported; edge runtime for routes is not supported; all server-side code runs on Node.js 24; supported Regions include Asia Pacific (Mumbai); authorization must not rely only on middleware. |
| AWS Amplify instant rollback | https://docs.aws.amazon.com/amplify/latest/userguide/instant-rollback.html | Instant rollback moves an environment URL to the previous successful deployment without a rebuild in about 5–10 seconds; retains the last 50 successful deployments per environment; rollbacks do not undo database migrations; re-promoting can skip newer deployments; CloudTrail records rollbacks. |
| AWS Amplify pull request previews | https://docs.aws.amazon.com/amplify/latest/userguide/pr-previews.html and https://docs.aws.amazon.com/amplify/latest/userguide/getting-started-next.html | Preview environment builds each pull request when connected to Git, with a preview URL and GitHub checks/comment; a new commit repeats the build; production tracks main and preview tracks other branches. |
| Cloudflare Workers AI pricing | https://developers.cloudflare.com/workers-ai/platform/pricing/ | Free allocation 10,000 Neurons per day across Workers Free and Paid; more needs Workers Paid at $0.011 per 1,000 Neurons; some models require a paid billing method; limits reset daily at 00:00 UTC and operations fail above limits. |
| Cloudflare Pages, D1 and Turnstile | https://developers.cloudflare.com/pages/platform/limits/ and https://developers.cloudflare.com/d1/platform/pricing/ and https://developers.cloudflare.com/turnstile/plans/ | Pages Free: 500 builds/month, 1 concurrent build; static-asset requests free (numeric bandwidth allowance not stated on the reviewed pages); Pages Function requests count against Workers quotas; D1 Free: 5M rows read/day, 100k rows written/day, 5 GB total storage, 10 databases, 500 MB maximum per database; Turnstile free with up to 20 widgets per account. Research review; recheck before use. |
| Azure Static Web Apps plans | https://learn.microsoft.com/en-us/azure/static-web-apps/plans | Free plan: personal projects; 3 staging environments per app; 250 MB per app; 2 custom domains; managed Azure Functions; preconfigured authentication providers only; no SLA. Standard adds custom auth registrations, custom roles, 10 staging environments, 5 custom domains, 500 MB per app, private endpoints and SLA. Dedicated plan retired 31 October 2025. |
| Azure Static Web Apps quotas and Next.js | https://learn.microsoft.com/en-us/azure/static-web-apps/quotas and https://learn.microsoft.com/en-us/azure/static-web-apps/nextjs | Research review: Free plan 100 GB bandwidth/month with overage unavailable; hybrid Next.js SSR in preview with documented limits; managed functions HTTP-trigger only with listed Python runtimes; standalone FastAPI ASGI support not established. Recheck before use. |
| Neon plans | https://neon.tech/docs/introduction/plans | Free: $0; 100 projects; 10 branches/project; 100 CU-hours/project/month; autoscale up to 2 CU (about 8 GB RAM); 1 GB storage/project up to 20 GB account; 5 GB public network transfer/project/month; scale to zero after 5 minutes (cannot be disabled); 6-hour instant restore limited to 1 GB of changes; 1 manual snapshot; 1 day monitoring; no spending notifications; exceeding CU-hours or transfer suspends compute until the next cycle or an upgrade; Free transfer excess returns HTTP 402; 60,000 Managed Better Auth MAU/project included (not evaluated). |
| Firebase Authentication limits | https://firebase.google.com/docs/auth/limits | Spark plan with Identity Platform: 3,000 daily active users (tier 1), 2 daily active users (tier 2); registered accounts unlimited; email verification 1,000/day; password reset 150/day; email link sign-in 5/day; new accounts limited to 100/hour per IP; limits apply per customer and can change without notice. |
| Firebase Firestore, Hosting and App Hosting | https://firebase.google.com/docs/firestore/pricing and https://firebase.google.com/docs/hosting/usage-quotas-pricing | Research review: Firestore Spark 1 GiB stored, 50,000 reads/day, 20,000 writes/day, 20,000 deletes/day, 10 GiB outbound/month; Firestore is NoSQL; Hosting Spark 10 GB storage and 10 GB/month transfer; Firebase App Hosting (Next.js) requires Blaze; Cloud Storage for Firebase requires Blaze. Recheck before use. |
| Oracle Autonomous Database Always Free | https://docs.oracle.com/en/cloud/paas/autonomous-database/serverless/adbsb/autonomous-always-free.html | Always Free Autonomous AI Database: 20 GB storage each; maximum 2 per tenancy; 30 simultaneous sessions; HTTP interface supports about 3–6 simultaneous users; no long-term or manual backups to OCI object storage and no restore; auto-stopped after 7 days inactive; stopped or inactive 90 cumulative days may be permanently deleted; not billed until updated to a paid instance; cannot be provisioned as a private endpoint or in a VCN; home-region only. |
| Oracle Always Free compute | https://docs.oracle.com/en-us/iaas/Content/FreeTier/resourceref.htm | Research review: up to 2 AMD VM.Standard.E2.1.Micro instances and Ampere A1 allowance of 1,500 OCPU-hours and 9,000 GB-hours/month (about 2 OCPUs/12 GB total); idle Always Free compute may be reclaimed under stated utilization criteria; upgrading the account does not charge Always Free resources, but usage beyond free limits can be charged. Recheck before use. |

## 9. Pending reverification

| Claim | Reason |
| --- | --- |
| Free-tier rate limits for each Gemini model | The rate-limits page reads limits dynamically in AI Studio. |
| Groq free-tier numeric limits | Public page shows Developer plan base limits. |
| Free SMTP provider quotas and terms | Provider names appear on the Supabase page; free quotas were not checked. |
| IndexedDB storage limits and eviction behavior on mobile browsers | Not checked in this review. |
| OpenRouter and Groq data-use terms for private data | Not checked in this review. |
| FastAPI memory and cold-start fit on Render Free (0.1 CPU, 512 MB) | Not measured. |
| `vinext` compatibility with this app's proxy, cookies and routes | Not run. |
| Supabase PostgreSQL migration and RLS behavior for the Phase 03A schema | Not tested. |
| AWS Amplify Gen 3 adapter fit with this app (Next.js 16.5.3, `proxy.ts`, cookies, auth routes, `next.config.ts` headers) | Not built or deployed. |
| AWS account eligibility, free-tier expiry, payment-method requirements and separate AWS service billing | Not checked; no AWS account configured. |
| Amplify Gen 3 auth privacy and data-processing terms | Not reviewed. |
| Amplify Basic measured BCU, compute and CDN capacity for the illustrative workload | Not measured; about 200 awake hours at 0.5 BCU is a planning calculation only. |
| Azure SWA behaviour at the Free bandwidth cap, hybrid Next.js linked API limits, FastAPI ASGI on managed Functions | Not verified beyond the research notes. |
| Neon Free storage-cap behaviour and privacy terms | Not verified. |
| Firebase Blaze billing details and Python ASGI support in Cloud Functions | Not verified. |
| Oracle upgraded-account overage and idle-reclamation criteria | Not verified. |
| Cloudflare Pages numeric Free bandwidth allowance | Not stated on the reviewed pages. |
| Data-processing terms for private customer photographs on Cloudflare, Azure, Firebase and Oracle | Not reviewed. |

## 10. Future implementation tasks (not approved)

- Run `vinext check` and record compatibility results for the current frontend.
- Prototype a PostgreSQL migration of the Phase 03A schema with owner-scoped queries and RLS policies.
- Benchmark candidate browser models on a phone, tablet and laptop with WebGPU and WASM.
- Prototype IndexedDB storage, local catalogue cache, import/export and storage-loss recovery.
- Add a quota tracker and a free-model allowlist behind a provider-independent interface.
- Add catalogue PDF extraction, OCR and human verification workflow.
- Configure a free SMTP provider, Turnstile and production redirect URLs.
- Define backup, restore, rollback, rate-limit and monitoring procedures.
- Build this frontend in a disposable Amplify Gen 3 preview (no production services) and record adapter, `proxy.ts`, cookie and auth-route results.
- Measure BCU-hours, hosting compute, CDN requests and cold-wake time for an agreed test workload.
- Prototype the Phase 03A schema on Supabase PostgreSQL, Neon and Amplify PostgreSQL with Alembic, owner-scoped queries and RLS; record backup and restore steps and limits.
- Verify free SMTP quotas and terms for Supabase or Amplify auth before public sign-up; keep custom SMTP disabled until approved.
- Review privacy and data-processing terms for each candidate provider before any customer photograph or personal data is stored.

## 11. Production blocker register

Each blocker maps to a responsible phase and the evidence needed to close it. A blocker closes only when the named evidence is recorded and accepted by the owner. Phase 03G work stays planning only and does not start without separate approval.

| ID | Blocker | Responsible phase | Acceptance evidence required | Status |
| --- | --- | --- | --- | --- |
| PB-01 | Public deployment needs HTTPS, production redirect URLs and cookie policy review | 03G.1, 03G.5; Phase 09 D71 | Approved host records HTTPS, `Secure` cookie behaviour, production Site URL and callback URLs verified on mobile, tablet and laptop | OPEN |
| PB-02 | Arbitrary email recipients need custom SMTP or a Send Email hook | 03G.2, 03G.4; Phase 09 D71 | Delivery test to a non-team address via an approved provider, with quotas, terms and failure behaviour recorded | OPEN |
| PB-03 | Google OAuth is not configured | Phase 03B.2 if approved | Provider configuration, redirect allowlist and a verified test, or an owner-approved recorded exclusion | OPEN |
| PB-04 | Supabase Free pauses after 1 week inactive; Amplify Basic sleeps after 5 minutes and pauses after 7 days or BCU exhaustion | 03G.2, 03G.5; Phase 09 operations | Measured usage against candidate limits, resume procedure tested on disposable data, owner accepts the risk or approves another provider | OPEN |
| PB-05 | Free database backup and restore are untested (Supabase no automatic backups; Amplify Basic no restore; Neon 6-hour window; Oracle no restore) | 03G.4; Phase 09 D72 | Timed manual dump and restore exercise on disposable data, with RPO/RTO and verification steps recorded | OPEN |
| PB-06 | No project, room, upload, catalogue, rendering or AI route exists | Phase 03–08 | Contract, isolation and browser tests pass for each approved phase; this research does not close it | OPEN |
| PB-07 | Browser inference performance, model licences and quality are unverified | 03G.3; Phase 04–06, 08 D62–63, 09 D70 | Device benchmark dossier (phone, tablet, laptop; WebGPU and WASM fallback), licence audit and G5/G8 quality gates; no production gate has passed | OPEN |
| PB-08 | Workers Free 10 ms CPU and 128 MB, Render Free 512 MB and 0.1 CPU, and FastAPI on non-Python hosts are unmeasured or unsupported | 03G.1, 03G.5 | Measured cold start, memory and CPU on the approved host, or a separate Python host selected with recorded evidence | OPEN |
| PB-09 | Zero cost is not guaranteed; free limits, terms and prices can change | 03G.5; Phase 09 operations | Dated source recheck before launch, quota alerts, fail-closed tests at quota exhaustion, billing left detached, owner accepts residual risk | OPEN |
| PB-10 | Gemini unpaid quota cannot take customer photographs or personal data | 03G.5; future AI orchestration | Free-model allowlist, no external image transfer by default, explicit consent gate, terms date recorded and rechecked | OPEN |
| PB-11 | OpenRouter and Groq data-use terms are not verified for private data | 03G.5 | Official terms recorded and privacy review accepted before any real data; providers stay disabled until then | OPEN |
| PB-12 | Access-token revocation before expiry is not implemented | Phase 03B.2 if approved; Phase 08 security | Approved revocation design and test, or documented owner acceptance of the one-hour token lifetime risk | OPEN |
| PB-13 | Data retention, encryption and deletion controls are not implemented | Phase 03 or 03B.2 if approved; Phase 09 D72 | Approved retention, encryption and deletion design with isolation and deletion tests | OPEN |
| PB-14 | Public registration, rate limits and per-user quotas are not implemented | 03G.5; Phase 08 | Abuse simulation and quota-exhaustion tests show fail-closed limits without weakening existing assertions | OPEN |
| PB-15 | Amplify Basic shared sender limit is about 100 auth emails per AWS account, Region and day and drops reserved test domains | 03G.2; Phase 09 D71 | Usage estimate against 100/day, custom SMTP delivery test, and an ADR before any replacement of Supabase Auth | OPEN |
| PB-16 | AWS account eligibility, Free Tier expiry, payment-method requirements and separate AWS service billing are not evaluated | 03G.5, 03G.6 | Current AWS terms checked, ancillary services bounded or disabled, owner approval for any AWS account or payment requirement | OPEN |
| PB-17 | Owner identifiers are raw Supabase subject UUIDs and are not issuer-bound | 03G.2; future auth change | Approved issuer-namespace migration plan and test before any auth provider change; no provider change is approved | OPEN |
| PB-18 | Candidate hosting and database adapters are untested for this app (Amplify Next.js, Cloudflare `vinext`, PostgreSQL migration and RLS on Supabase, Neon and Amplify) | 03G.1, 03G.2 | Disposable-environment build, migration and isolation tests with recorded outputs; no production activation | OPEN |

## 12. Related documents

- [Product requirements](PRODUCT_REQUIREMENTS.md)
- [System architecture](SYSTEM_ARCHITECTURE.md)
- [Security and data isolation](SECURITY_AND_DATA_ISOLATION.md)
- [Development roadmap](DEVELOPMENT_ROADMAP.md) — Phase 03G (planning approved; implementation not approved)
- [Architecture decisions](ARCHITECTURE_DECISIONS.md)
