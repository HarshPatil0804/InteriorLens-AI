# Production feasibility — zero-cost strategy (research)

**Status**: RESEARCH, updated 26 December 2026 with the PB-02 closure note. Phase 03G is an approved planning checkpoint only (25 December 2026). Implementation, deployment and architecture changes are not approved. No architecture decision is accepted by this document. This update adds the Firebase Auth alternative assessment (§12, PROPOSED) and conditional Firebase migration risks PB-19 to PB-25. PB-02 (email delivery for arbitrary recipients) was closed by owner approval on 26 December 2026; no authentication migration is initiated. It does not replace Supabase Auth, migrate the database, create a Firebase project or activate any service.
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
| Firebase Auth + Supabase Third-Party Auth | Researched as a PROPOSED alternative (§12). Does not replace Supabase Auth. Base Spark email/social authentication is no-cost; Identity Platform Spark is capped at 3,000 Tier-1 DAU/day; Spark email limits are 1,000 verification emails/day and 150 password reset emails/day; Firebase UID is not a UUID; official Supabase Third-Party Auth needs a `role: authenticated` custom claim and text RLS policies. | VERIFIED / PROPOSED / PENDING |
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
| Firebase Spark daily limits versus Blaze monthly allowances (limits page states 3,000 Tier-1 DAU/day and 2 Tier-2 DAU/day on Spark without a billing instrument; pricing page lists 50K MAU on Spark and no-cost up to 50K MAU on Blaze) | Clarify whether the 50K figure is only the Blaze monthly free allowance and confirm the operative Spark daily limit and surge behavior at PoC time. |
| Firebase secure account provisioning and identity-linking behavior (one-account-per-email, Google auto-linking, email verification before linking) | Default settings and linking behavior were not verified; requirements are in §12.3.1 and must be checked before any Firebase integration. |
| Firebase Auth native custom SMTP support | Not found in reviewed official docs; Admin SDK action links plus own email delivery are documented. Recheck before relying on a no-custom-SMTP conclusion. |
| Firebase same-email account handling and Google auto-linking | One-account-per-email and multiple-account settings were not reviewed in detail; verify before migration. |
| Supabase password hash export and Firebase BCRYPT import compatibility | Official docs show bcrypt in Supabase and BCRYPT import in Firebase; end-to-end export permissions, hash-format compatibility and handling of sensitive hashes are untested. |
| Firebase/Google Auth privacy and data-processing terms for this product | Not reviewed; owner and privacy review required before real user data. |
| Supabase Third-Party Auth key-rotation timing and custom-claim provisioning on initial sign-up | Docs state up to 30 minutes for key rotation and forced token refresh after sign-up claims; not tested. |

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
- PB-02 (Supabase Auth custom SMTP or Send Email hook) was closed by owner approval on 26 December 2026. No authentication migration was started.
- If the owner selects Firebase after separate approval, run a time-boxed Firebase Auth proof of concept using the acceptance criteria in §12.9; no Firebase project, dependency installation, billing account, user migration or Supabase configuration change without that approval.
- Test RLS and official Supabase Third-Party Auth only in a disposable environment if direct browser access is ever proposed.

## 11. Production blocker register

Each blocker maps to a responsible phase and the evidence needed to close it. A blocker closes only when the named evidence is recorded and accepted by the owner. Phase 03G work stays planning only and does not start without separate approval.

Status meanings: **OPEN** means active for the currently accepted Supabase Auth architecture. **CONDITIONAL** means a Firebase migration risk that is active only if the owner selects Firebase Auth. PB-19 to PB-25 are conditional and do not block the accepted Supabase architecture or Phase 03G planning.

| ID | Blocker | Responsible phase | Acceptance evidence required | Status |
| --- | --- | --- | --- | --- |
| PB-01 | Public deployment needs HTTPS, production redirect URLs and cookie policy review | 03G.1, 03G.5; Phase 09 D71 | Approved host records HTTPS, `Secure` cookie behaviour, production Site URL and callback URLs verified on mobile, tablet and laptop | OPEN |
| PB-02 | Arbitrary email recipients need custom SMTP or a Send Email hook | 03G.2, 03G.4; Phase 09 D71 | Closed by owner approval on 26 December 2026: Brevo custom SMTP is configured and the owner reported that all 12 manual live authentication checks passed after the `/auth/confirm` remediation. The closure approval included a textual per-check PASS checklist, but no individual timestamps or supporting artifacts for every check and no separate quotas/terms record; see [Testing strategy](TESTING_STRATEGY.md). | CLOSED |
| PB-03 | Google OAuth is not configured | Phase 03B.2 if approved | Provider configuration, redirect allowlist and a verified test, or an owner-approved recorded exclusion | OPEN |
| PB-04 | Supabase Free pauses after 1 week inactive; Amplify Basic sleeps after 5 minutes and pauses after 7 days or BCU exhaustion | 03G.2, 03G.5; Phase 09 operations | Measured usage against candidate limits, resume procedure tested on disposable data, owner accepts the risk or approves another provider | OPEN |
| PB-05 | Free database backup and restore are untested (Supabase no automatic backups; Amplify Basic no restore; Neon 6-hour window; Oracle no restore) | 03G.4; Phase 09 D72 | Timed manual dump and restore exercise on disposable data, with RPO/RTO and verification steps recorded | OPEN |
| PB-06 | Project lifecycle routes exist (contract 3.0.0); no room upload, room, catalogue, rendering or AI route exists | Phase 03–08 | Contract, isolation and browser tests pass for each approved phase; this research does not close it | OPEN |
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
| PB-19 | A Firebase identity mapping, secure account provisioning or identity linking workflow is not designed: Firebase UID is not a UUID, existing owners are raw Supabase UUIDs, email matching is prohibited, and unknown-subject provisioning or linking could create duplicate or hijacked accounts | 03G.7 only if Firebase is selected | Approved issuer-bound identity map; idempotent provisioning that creates no owner from an unverified or unknown subject; explicit re-authenticated linking only; duplicate-account, orphan-cleanup and cross-project isolation tests; no email-based linking | CONDITIONAL |
| PB-20 | Firebase Spark email limits and delivery are not qualified (1,000 verification emails/day, 150 password reset emails/day, 1,000 address-change emails/day, 5 email-link sign-ins/day; no native custom SMTP found in reviewed docs) | 03G.7 only if Firebase is selected; Phase 09 D71 | Measured email volumes against Spark limits; delivery test to arbitrary recipients, including a free SMTP/provider path or Admin SDK action links; quota and terms review; owner acceptance | CONDITIONAL |
| PB-21 | Firebase Spark daily active user limits (3,000 Tier-1 DAU/day, 2 Tier-2 DAU/day) versus Blaze monthly active user allowances (50,000 Tier-1 MAU, 50 Tier-2 MAU free), plus the Cloud Functions/blocking-function billing boundary, are not evaluated for the target workload | 03G.7 only if Firebase is selected; 03G.5 | Separate Spark daily-limit and Blaze monthly-allowance model; launch-surge model against 3,000 DAU/day; a no-billing path for custom role claims or no reliance on claims; owner approval before any Blaze billing instrument | CONDITIONAL |
| PB-22 | Firebase session, reset and revocation integration is untested in this app (1-hour ID tokens, browser persistence, reset gating, `checkRevoked` network call or session cookies) | 03G.7 only if Firebase is selected | Disposable PoC covering session/refresh/sign-out/reset, revocation choice, two-account isolation and browser/accessibility tests | CONDITIONAL |
| PB-23 | Official Supabase Third-Party Auth constraints are untested for Firebase tokens (`role: authenticated` custom claim, text `sub` RLS, Free third-party MAU quota 50,000, key rotation up to 30 minutes, Supabase Auth cannot be disabled) | 03G.2, 03G.7 only if Firebase is selected | PoC RLS tests on tables and private buckets, unregistered-project token denial, custom-claim provisioning test, or an owner decision to keep direct client access disabled | CONDITIONAL |
| PB-24 | Firebase Auth availability is not guaranteed, Firebase Auth does not remove the Supabase Free pause risk, and coordinated degradation across Firebase, Supabase DB/Storage and FastAPI is untested | 03G.4, 03G.5, 03G.7 only if Firebase is selected | Failure-injection tests for Firebase Auth outage or quota denial, paused Supabase, unavailable Storage, FastAPI outage and offline mode; local draft recovery, public landing page, monitoring and restore runbook | CONDITIONAL |
| PB-25 | Firebase/Google Auth privacy and data-processing terms are not reviewed, and account deletion across Firebase, app records and Storage is untested | 03G.7 only if Firebase is selected | Terms and privacy review; durable, retryable and auditable deletion workflow tested with partial-failure recovery and retention deadlines per PB-13, not an atomic cross-provider transaction | CONDITIONAL |

## 12. Authentication alternative assessment: Firebase Auth with Supabase PostgreSQL and Storage (PROPOSED, 25 December 2026)

**Status: PROPOSED research only.** Firebase Authentication is **not accepted** and is not selected. Supabase Auth remains the approved identity provider under ADR-019 and the verified Phase 03B.1 implementation is unchanged. No Firebase project, dependency, billing account, user migration or Supabase configuration change was made. This section is an assessment for a future owner decision. The proposed decision is in §12.8. PB-19 to PB-25 are conditional Firebase migration risks, active only if Firebase is selected; they do not block the accepted Supabase architecture. PB-02 was closed by owner approval on 26 December 2026 on the current Supabase Auth path; no Firebase work is approved.

### 12.1 Scope and preserved requirements

The assessment compares Supabase Auth with custom SMTP or the Send Email hook against (a) Firebase Authentication on Spark, (b) Firebase Authentication with Identity Platform, and (c) Firebase Auth integrated with Supabase PostgreSQL and Storage through the official Supabase Third-Party Auth feature. The following requirements remain unchanged:

- One-time free visualization using preloaded sample catalogues; Pro subscription at ₹499 per month.
- Private booklet upload and AI catalogue extraction restricted to Pro users; same product accuracy for trial and Pro users.
- Backend-enforced trial and subscription permissions; strict project and user isolation.
- Local-first image processing; deterministic rendering; immutable originals; no unintended room changes.
- Initial target of 1,000–5,000 registered users; ₹0 per month initial infrastructure budget.
- No automatically billable fallback, paid plan, payment method or paid service activation.

### 12.2 Comparison matrix

All facts are VERIFIED from the official pages in §12.11 on 25 December 2026 unless marked otherwise. Provider limits and terms can change.

| Dimension | Supabase Auth (current, ACCEPTED) | Firebase Auth on Spark (base product) | Firebase Auth with Identity Platform | Firebase Auth + Supabase Third-Party Auth |
| --- | --- | --- | --- | --- |
| Free-tier authentication limits | 50,000 MAU; 2 active projects; unlimited API requests on Free | Email, social, anonymous and custom sign-in are no-cost with no payment method; no daily active user cap is documented for base Firebase Auth before the Identity Platform upgrade (official comparison table lists the old limit as "Unlimited"); phone/SMS needs Blaze | Spark daily limits (no billing instrument): 3,000 Tier-1 DAU/day and 2 Tier-2 DAU/day; registered accounts unlimited. Blaze uses monthly allowances instead: 50,000 Tier-1 MAU and 50 Tier-2 MAU free, then paid usage with a billing instrument. The Spark pricing row that lists 50K MAU conflicts with the daily limits page; treat 3,000 DAU/day as the Spark limit until reverified (§9) | Supabase Free includes 50,000 Third-Party MAU quota; over-usage is not billed on Free (notification and grace period under the Fair Use Policy); Pro quota 100,000 then $0.00325 per Third-Party MAU |
| Registered, daily and monthly active users | 50,000 MAU; no DAU cap documented | Registered accounts unlimited; no DAU cap or DAU billing documented for base Spark; 100 new accounts per hour per IP | Spark: 3,000 Tier-1 DAU/day and 2 Tier-2 DAU/day for email, social, anonymous and custom versus SAML/OIDC; daily usage counts unique users who sign in within 24 hours. Blaze: monthly billing on unique active users, with 50,000 Tier-1 MAU and 50 Tier-2 MAU free per account/project per month respectively. Spark daily caps and Blaze monthly allowances are different limit types | Third-Party MAU counts distinct users who sign in or refresh a token in the billing cycle; 5,000 target = 10% of Free quota |
| Email verification | Configurable; email confirmation is enabled in Phase 03B.1 | Built-in emails: 1,000 verification emails/day, 1,000 address-change emails/day; custom domain for templates can be configured with DNS records | Same Spark email limits at Tier 1; Blaze raises limits (100,000 verification, 10,000 address change per day) and requires a billing account | Same as chosen Firebase plan; Supabase Auth email limits do not apply to Firebase emails |
| Password reset | Configurable; built-in sender 2 emails/hour on every plan and restricted to team addresses; custom SMTP or Send Email hook works on Free; custom SMTP raises the dashboard default to 30 emails/hour | Built-in 150 password reset emails/day; 1,500 reset links/day; no native custom SMTP setting found in reviewed docs; Admin SDK can generate action links for delivery through your own SMTP/provider | Same reset limits on Spark; Blaze raises reset emails to 10,000/day; requires billing | Same as chosen Firebase plan; no dependency on Supabase email sending |
| Google OAuth | Configurable in Supabase; currently unconfigured and disabled in the UI | Supported as a social provider on Spark at no cost (Tier 1 if upgraded); needs Google OAuth client and authorized domains | Counts toward the 3,000 Tier-1 DAU/day on Spark; same provider support | Same as chosen Firebase plan |
| Session persistence and token refresh | `@supabase/ssr` cookie session; access token 5–60 minutes; refresh token one-time use; `proxy.ts` refreshes near expiry on navigation (verified) | Web SDK persists locally by default (survives browser close; single host origin); session or in-memory persistence available; ID token lasts 1 hour and refreshes through the SDK while online; 1-hour ID token | Same SDK behavior; server-side session-cookie option exists via Admin SDK (5 minutes to 2 weeks, `HttpOnly` possible, separate issuer), requires a service account | Firebase access token passed to the Supabase client through `accessToken` callback; Supabase does not refresh Firebase sessions |
| Token revocation | Sign-out revokes refresh capability locally; issued access token remains valid until expiry unless a separate check is added (PB-12) | `revokeRefreshTokens`; password reset, user deletion or disable revokes refresh tokens; detecting revoked ID token requires `checkRevoked` with Admin SDK, which adds a network round trip; ID tokens stay stateless until expiry (1 hour) | Same revocation features; audit logging available after upgrade | Supabase validates the Firebase JWT signature/claims; revocation follows Firebase semantics; Supabase does not add per-request revocation unless the app checks |
| Production availability and inactivity | Free projects pause after 7 days of insufficient database activity; manual restore from dashboard (up to 1 year); built-in email sender is best-effort and not for production | No inactivity pause documented for Firebase Auth in the reviewed pages; this is not an availability guarantee. Google operates the service; Spark has no payment method and no paid SLA stated for base Auth; outages, quota limits, suspensions or policy changes can still interrupt sign-in | 99.95% uptime SLA and enterprise support are listed as upgrade features (contract terms not reviewed); Spark has 3,000 DAU/day limit; no inactivity pause documented; no availability guarantee on Spark | Firebase Auth does not depend on the Supabase project's active state for its own operation, but this is not an availability guarantee; Supabase PostgreSQL, Storage, Data API and third-party JWT trust are unavailable while the Supabase project is paused |
| Account deletion and data privacy | Auth admin API deletes users; app data must be deleted separately; built-in email restriction; DPA review pending | Self-service `deleteUser` requires recent sign-in; Admin SDK `deleteUser` needs no password; account deletion 10/s, bulk 1/s (Admin); Firebase retains auth data until customer initiates deletion, then removes live and backup data within 180 days; IP logs kept a few weeks; app data must be deleted separately | Same deletion behavior; `clearData` helpers and delete-user-data extension cover Firestore, Realtime Database and Cloud Storage, not Supabase or this app's database | App must delete Firebase user, Supabase rows/objects and internal identity mapping through a durable, retryable and auditable workflow; independent providers cannot share one atomic cross-provider transaction |
| Commercial use and billing | Free plan is $0; no billing configured; terms review still required | Spark needs no payment method; Blaze requires linking a billing account; Cloud Functions and phone/SMS are Blaze-only; billing beyond no-cost quota is possible on Blaze | Spark needs no payment method for its 3,000 Tier-1 DAU/day and 2 Tier-2 DAU/day limits; Blaze replaces that with monthly allowances (50,000 Tier-1 MAU and 50 Tier-2 MAU free) then charges $0.0055 → $0.0025 per Tier-1 MAU and $0.015 per Tier-2 MAU, plus per SMS; blocking functions run on Cloud Functions/Cloud Run functions, so a billing account is needed in practice | Supabase Free overage is not billed; enabling Pro would cost $25/month and third-party overage; no billing was activated |
| Development and maintenance complexity | Existing implementation and tests pass; adding SMTP or Send Email hook is the smallest change | New SDK, pages, JWT verifier, identity mapping, migration, rollback, admin service account for management; replaces `@supabase/ssr` flow | Adds console upgrade, 3,000 DAU cap behavior, custom-claim provisioning and Cloud Functions/billing boundary | Adds Supabase third-party integration config, `role: authenticated` custom claim for every user, text `sub` RLS policies and 50,000 Third-Party MAU tracking |
| Fit with existing Next.js + FastAPI + local-first app | Good: verified foundation; preserves contracts and 355 CI tests | Moderate: fits email/password, Google OAuth and operational separation from Supabase pause (no availability guarantee); requires identity-map migration because Firebase UID is not a UUID | Poor for zero cost: 3,000 DAU/day and Cloud Functions billing risk; base Auth already covers email/password and Google OAuth | Official support exists, but not needed if FastAPI remains the only data gateway; introduces custom-claim and direct-client-access complexity |

**Spark daily limits versus Blaze monthly allowances.** These are different limit types and must not be mixed. Base Firebase Auth on Spark (before the Identity Platform upgrade) has no documented daily active user cap and no monthly charge. Upgrading to Identity Platform on Spark without a billing instrument imposes daily active user limits: 3,000 Tier-1 DAU/day and 2 Tier-2 DAU/day. Blaze replaces that model with monthly active user allowances: 50,000 Tier-1 MAU and 50 Tier-2 MAU free per month, then paid charges with a linked billing account. The Spark pricing row that lists 50K MAU conflicts with the limits page and stays PENDING REVERIFICATION. Do not describe the Blaze monthly allowance as a Spark entitlement or the Spark daily cap as a monthly quota.

### 12.3 Account and identity mapping findings

- Firebase `sub` is the Firebase user `uid`, not a UUID. Supabase documents that Firebase UIDs are not UUIDs, that `user_id` must be `text`, and that `auth.uid()` fails on Firebase subjects. Official Firebase user administration allows custom UIDs of 1–128 characters or auto-generated random UIDs.
- Current `Project.created_by` and `OwnerContext.user_id` use the canonical lowercase Supabase subject UUID. A provider change must not cast Firebase UIDs to UUID or compare emails to find owners.
- Proposed provider-independent mapping (not implemented): an internal owner table with random UUID primary keys and an `auth_identities` table storing `(provider, issuer, subject, user_id)`. A unique constraint on `(issuer, subject)` resolves each verified token. Existing Supabase UUIDs can remain the internal owner UUIDs during migration, so existing `Project.created_by` rows do not change.
- Email is a mutable contact attribute, never the identity key. A new or unknown `(issuer, subject)` must not link to an existing account because the email string matches. Linking a second provider or a migrated identity needs an explicit signed-in flow with re-authentication (or a verified admin migration), an audit record and duplicate-account tests. One-account-per-email settings and Google auto-linking behavior need PoC verification.
- Password hashes: Supabase stores bcrypt hashes; Firebase officially supports importing `BCRYPT` hashes through `importUsers` and the CLI. Export permissions, hash-format compatibility and handling of sensitive hashes are not tested and stay PENDING; a migration could instead require a re-authentication or reset ceremony. No migration is authorized.

### 12.3.1 Secure account provisioning and identity linking requirements (future Firebase integration)

These requirements apply only if Firebase is ever selected. None are implemented or approved now.

- **Provision from verified tokens only.** Create an internal owner and its identity mapping only after FastAPI validates the Firebase ID token (issuer, audience, signature, expiry, `sub`) and applies the sign-in policy. For email/password accounts, require a verified email where the product requires confirmation. Email, display name and client-supplied fields never prove identity. Reject anonymous or disallowed provider tokens.
- **Idempotent, transactional application provisioning.** Write the internal user UUID and the `(provider, issuer, subject)` mapping in one application database transaction, protected by a unique constraint. Retry concurrent sign-ups safely and return the existing mapping only when it belongs to the same verified subject. If provisioning fails, create no session, owner ID or project access. Reconcile and clean up any Firebase user left without a mapping through an audited job.
- **No implicit owner creation from an unknown subject.** An unknown `(issuer, subject)` gets a new account only through the approved public sign-up flow with rate limits and abuse controls (PB-14). It must never claim an existing owner, including when the email matches. Existing owners stay reachable only through their original Supabase mapping until an explicit migration is approved.
- **Explicit linking only from a signed-in session.** A second provider (for example Google) may be linked only when the user is already signed in to the internal account and re-authenticates or completes a verified step-up flow. Verify both identities, reject linking a subject already mapped to another internal owner, and never auto-link because two providers report the same email. Review Firebase one-account-per-email and Google auto-linking settings before launch; if automatic linking cannot be disabled or bounded, do not enable those providers together.
- **Audit, revoke and recover.** Record who linked or unlinked which provider identity, when, and with what correlation ID, without storing tokens. Force token refresh or re-authentication after sensitive identity changes. Email changes do not change the mapping and need verification. An explicit unlink keeps the internal account usable only while at least one verified identity remains. Admin-assisted migration or linking needs dual control, a documented reason and audit; no admin or client path may merge accounts by email.
- **Rollback safety.** Keep both provider mappings during any pilot. Rollback must not orphan projects or duplicate owners. New Firebase-only accounts created during a pilot need a defined mapping or recreation path before rollback. Deletion must remove mappings and provider identities through the durable workflow in §12.5.

### 12.4 Architecture alternatives

| Option | Description | Assessment |
| --- | --- | --- |
| A. Keep Supabase Auth (baseline) | Preserve Phase 03B.1; custom SMTP configured and PB-02 closed by owner approval on 26 December 2026; later configure Google OAuth and production URLs under separate approval | Lowest risk and effort. Keeps the verified implementation, contracts and 355 CI tests. **Recommended for now.** |
| B. Firebase Auth + FastAPI gateway (PROPOSED) | Firebase Auth replaces the identity provider. Next.js uses the Firebase Web SDK (or Admin session cookies); FastAPI verifies Firebase ID tokens and remains the only gateway to Supabase PostgreSQL and private Storage using server-side credentials and existing owner-scoped authorization. Internal UUID mapping separates owner IDs from Firebase UIDs. Official Supabase Third-Party Auth stays disabled for app data. | Preferred design if a future owner decision approves a Firebase PoC. Avoids custom-claim provisioning and direct client access; keeps FastAPI as the enforcement point. Requires new verifier, mapping migration, session rework and tests. |
| C. Firebase Auth + official Supabase Third-Party Auth (PROPOSED) | Browser sends the Firebase ID token directly to Supabase Data API and Storage. Supabase validates the token; RLS limits rows and private buckets by `auth.jwt()->>'sub'`; every user needs the `role: authenticated` custom claim. | Official first-class integration, but more moving parts: custom claims, text subject policies, third-party MAU quota, key rotation delay, self-host issuer guard, and Supabase Auth cannot be disabled. Only relevant if direct browser-to-Supabase access is later approved; the current architecture forbids direct storage access. |
| D. Firebase Auth with Identity Platform upgrade (PROPOSED) | Upgrade for blocking functions, MFA, audit logging, SAML/OIDC, multi-tenancy and SLA. | Blocking functions and Cloud Functions need Blaze billing in practice; Spark DAU is capped at 3,000/day. Adds paid potential and billing-account risk. Not recommended for the ₹0 target. |

### 12.5 Secure integration design if Firebase is ever approved

**FastAPI token verification.** Keep the existing fail-closed verifier pattern in a new provider module. Firebase's official third-party JWT rules: `alg` must be `RS256`; `kid` must match a key from `https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com`; `exp` must be in the future; `iat` and `auth_time` must be in the past; `aud` must equal the Firebase project ID; `iss` must equal `https://securetoken.google.com/<projectId>`; `sub` must be a non-empty Firebase UID. Reject `none`, HS256, unknown `kid`, wrong project/issuer/audience, expired or future tokens, anonymous sign-in, custom tokens (unless explicitly designed) and oversized tokens. Keep a bounded key cache that honors cache headers, a fixed SSRF-safe key origin, no redirects, shared timeout/size limits and 30 s clock skew. Do not trust email, `firebase.sign_in_provider`, custom claims or client-supplied owner fields for authorization. A pure public-key verifier needs no service-account secret; the Firebase Admin SDK needs a service account, so it should be used only for user management, custom claims, account deletion or `checkRevoked`, with least-privilege credentials kept server-side.

**Session cookies are a separate token type.** If Next.js server-side session cookies are chosen later, Firebase Admin session cookies use issuer `https://session.firebase.google.com/<projectId>`, a different public-key endpoint (`https://www.googleapis.com/identitytoolkit/v3/relyingparty/publicKeys`), a lifetime from 5 minutes to 2 weeks and optional `HttpOnly`, `Secure`, `SameSite` attributes. `verifySessionCookie(..., checkRevoked=True)` adds a network request to Google on every check. Session cookies cannot be used with other Firebase services and require a service account. They must not be confused with ID tokens in the FastAPI verifier or in an `/auth/me` contract.

**Reset and verification flows.** Firebase email action links verify email, reset password and change email through out-of-band codes or a custom action handler. The Phase 03B.1 property that a normal signed-in session cannot open the reset form must be preserved explicitly in any Firebase design; the PKCE recovery-marker mechanism does not transfer unchanged. Google OAuth needs a Google Cloud OAuth client, authorized domains and redirect handling in Next.js; it remains unconfigured.

**Provider-independent identity.** Resolve every authenticated request to an internal owner UUID through the issuer-bound mapping in §12.3 before any project lookup. Unknown or disabled mappings fail with 401 and never auto-provision onto an existing owner. Existing ownership rows keep working. Add `identity_source: trusted-session` only after the verifier accepts the token; never accept client-supplied owner headers, emails or role fields.

**Supabase RLS and private storage.** The primary control remains FastAPI owner-scoped authorization inside transactions. FastAPI should use a least-privilege server-side database role and private Storage bucket access with no browser credentials; signed URLs stay bound to owner, project, asset version and one-hour expiry and must be redeemed through an authorized check. If the official Third-Party Auth integration is ever enabled in addition: add the Firebase project ID under Supabase Authentication → Third-Party Auth; give every user the `role: authenticated` custom claim (hosted Supabase assigns `anon` without it; blocking functions require Identity Platform and Cloud Functions, while Admin SDK custom claims avoid that function path but need a forced token refresh after sign-up); write RLS policies on `auth.jwt()->>'sub'` against text columns, not `auth.uid()`; on self-hosting add a restrictive issuer/audience policy on all public tables and attach the same restriction to Storage buckets and Realtime channels. Hosted Supabase rejects Firebase tokens from unregistered Firebase project IDs before they reach the database; third-party signing keys are checked periodically and rotation can take up to 30 minutes. Supabase Auth cannot be disabled. The Supabase Free Third-Party MAU quota is 50,000; 5,000 registered users fit, and Free over-usage is not billed but can enter a grace period. These claims and quota are unnecessary if FastAPI remains the only data gateway (option B).

**Trial and Pro entitlement.** Enforce entitlements only on the server from the internal owner UUID: one free visualization per user with preloaded sample catalogues, Pro at ₹499/month, and private booklet upload plus AI catalogue extraction for Pro only. Do not store entitlement in Firebase custom claims or authorise from email; payment state must come from verified server-side records or provider webhooks. Same catalogue lookup and deterministic rendering accuracy apply to trial and Pro users. No automatic charge or upgrade path.

**Administrator privileges.** Use a server-side role or allowlist keyed to the internal owner UUID, checked on every request and recorded in audit logs. Do not grant administrator access by email, client-provided claims or an unverified Firebase custom claim. Keep admin operations behind separate authenticated server routes and least-privilege service credentials.

**Account deletion, migration and rollback.** Account deletion across Firebase, the application database, internal identity mappings and Storage is a cross-provider workflow, not an atomic transaction. A single database transaction cannot roll back Firebase or Storage side effects. Use a durable, retryable and auditable workflow: persist the deletion request and per-store task state before any side effect; revoke active sessions and disable sign-in access first; process each store with idempotent retries (disable and remove the internal mapping, delete app rows, purge project Storage objects, delete the Firebase user through the Admin SDK or self-service with recent sign-in); record outcome, correlation ID and safe reason for each step; reconciliation retries incomplete tasks and alerts on repeated failures; never report full deletion until all stores complete. A deleted user's still-unexpired ID token must fail because the mapping is disabled or removed. Migration options are (1) an authenticated migration from an existing Supabase session with password re-authentication that creates or links the Firebase identity, or (2) an admin import of bcrypt hashes into Firebase with an explicit issuer-bound mapping. Both require security and privacy review; neither may match accounts by email. Rollback keeps the Supabase project, Supabase users and both identity mappings intact, uses a server feature flag to switch verifiers and frontend flows, and returns to the last known-good build without changing `Project.created_by`. New Firebase-only accounts created during a pilot need a defined mapping or recreation path before rollback. No rollback or migration is authorized now.

### 12.6 Inactivity and availability behavior

Firebase Auth does not remove the Supabase Free inactivity pause. Pausing is a project-level Supabase behavior after a week of low database activity; Firebase Auth activity does not count as Supabase database activity. A paused Supabase project keeps data and settings and needs a manual dashboard resume (available up to one year). The absence of a documented Firebase Auth inactivity pause is not an availability guarantee. Base Spark has no paid SLA stated, and outages, quota limits, account suspensions, provider policy changes or network failures can interrupt sign-in, token refresh and key retrieval. Plan for failure rather than assuming Firebase Auth will stay online.

| Condition | Still works | Unavailable or degraded | Required application behavior |
| --- | --- | --- | --- |
| Firebase Auth reachable, Supabase paused | If Firebase Auth is reachable: Firebase sign-up, confirmation, sign-in, password reset and token refresh; FastAPI Firebase JWT verification (public keys or cached keys); public pages. Reachability is not guaranteed | Supabase PostgreSQL, Storage, Data API and Third-Party Auth validation; any server route needing project data, catalogue sync, booklet extraction or synced files | Keep the public landing page and auth flows usable when Firebase is reachable; show an explicit "project storage paused" state; disable cloud-dependent actions; preserve local drafts; fail closed with safe errors and correlation IDs. If Firebase is also unavailable, show a neutral temporary error and keep local drafts. Do not send artificial traffic to wake or keep any project alive. Resume is a documented owner action. |
| Supabase Storage unavailable | Auth, public pages, local-first originals and local rendering with cached catalogue assets | Private uploads, downloads, signed URLs, cloud sync and any render input stored remotely | Reject cloud file operations with a clear recoverable error; never fall back to a public bucket or alternate destination; keep local drafts intact; retry only on explicit user action; monitor failures. |
| FastAPI unavailable | Public landing page and Firebase auth pages served by the host; local draft editing in the browser | `/auth/me`, project, upload, catalogue, render and export operations; identity resolution for server requests | Keep auth and landing available; show backend disconnected via `/api/connection`; do not bypass FastAPI authorization by enabling direct browser access to Supabase; queue no unauthenticated writes; keep local drafts and a clear retry path. |
| Internet interrupted | Cached PWA shell, local drafts and local-only work; existing Firebase session remains in local storage | Firebase token refresh and sign-in; Google public-key fetch; Supabase and FastAPI calls; server-side verification of new actions | Enter explicit offline/local-draft mode; allow no server mutation; the existing ID token can expire after one hour and offline verification with cached keys does not extend it; on reconnect refresh the session, reconcile drafts explicitly and require re-authentication if expired. Do not treat cached offline state as server authorization. |

**Landing, monitoring, backup and recovery.** The public landing page and PWA shell should be hosted independently of Supabase and FastAPI and must not require a Supabase session. Monitor auth failures, quota use, Supabase pause state, Storage errors and FastAPI availability with counts and outcomes only; never log tokens, emails, images or paths. Keep manual database dumps, Storage object inventory and a tested restore; export identity mappings before any migration and keep both provider mappings until rollback closes. Zero cost is still a target, not an uptime or capacity guarantee (PB-04, PB-05, PB-09).

### 12.7 Benefits, limitations, security implications and estimated effort

**Benefits of Firebase Auth as an alternative.** Operationally separate from the Supabase project pause (not an availability guarantee; see §12.6); Google-operated email/password and Google OAuth on Spark; built-in verification and reset flows; documented revocation and session-cookie primitives; no payment method on Spark; no SQL/NoSQL rewrite needed if PostgreSQL stays on Supabase; strong official documentation and mature client SDKs.

**Limitations and risks.** Spark email limits are low (150 password resets/day, 1,000 verification emails/day); no native custom SMTP found in reviewed docs; blocking functions and Cloud Functions need Identity Platform and Blaze; the 3,000 Tier-1 DAU/day limit after Identity Platform upgrade on Spark is a launch-spike risk, while Blaze switches to monthly MAU allowances with a billing account; no availability guarantee exists on Spark; Firebase UID is not a UUID and existing owner IDs need an issuer-bound mapping; secure provisioning and linking are not designed; reset/verification gating and SSR cookie sessions must be rebuilt and tested; Firebase requires its own privacy and terms review; Supabase documents still pause if used for PostgreSQL/Storage; Supabase Third-Party Auth needs custom role claims and has key-rotation delay; moving the provider does not close PB-12, PB-13, PB-14, PB-17 or other blockers by itself.

**Security implications.** No email-based account linking or owner matching; follow the secure provisioning and explicit linking requirements in §12.3.1; no trusting Firebase custom claims, `sign_in_provider` or email for authorization; no allowing direct browser data access without RLS and restrictive issuer policies; keep identity mapping issuer-bound to prevent cross-project misattribution; service-account credentials (needed for Admin SDK, session cookies, claims, deletion or revocation checks) need secret management that does not exist yet; the reset screen and callback handling need the same or stronger anti-abuse properties as Phase 03B.1; account deletion must cover every store through a durable, retryable and auditable workflow, not an atomic cross-provider transaction; enumeration protections and rate limits remain required at the app layer (PB-14).

| Effort item (ASSUMPTION, not measured) | Provisional hours |
| --- | ---: |
| Disposable Firebase PoC, Spark verification, official limits and billing-boundary checks | 12–18 |
| Identity mapping schema, migration design, ADR and contract impact review | 14–22 |
| Frontend auth rework (Firebase SDK or session cookies, pages, reset/verification, Google OAuth, responsive/accessibility tests) | 16–24 |
| FastAPI Firebase verifier, configuration, revocation decision, isolation tests | 10–16 |
| Migration and rollback rehearsal on disposable data, deletion workflow, email delivery evaluation | 8–14 |
| CI, Playwright/Vitest/Pytest updates and regression | 8–12 |
| **Total provisional** | **68–106** |

These hours are separate from the approved 225-hour baseline and the approved 03G planning range of 38–50 hours. They are not approved and are not added to either total. PoC work alone should be time-boxed before any migration commitment.

### 12.8 Recommended decision (PROPOSED)

1. **Keep Supabase Auth as the accepted identity provider (ADR-019).** Do not migrate now. Preserve the verified Phase 03B.1 implementation and 355 passing GitHub CI tests.
2. **Priority action (completed): PB-02 on the current Supabase Auth path.** PB-02 was closed by owner approval on 26 December 2026 after custom SMTP configuration and the owner-reported live authentication checks. No authentication migration, Firebase project or dependency work is approved.
3. **Keep Firebase Auth as a documented fallback, marked PROPOSED.** Do not start a migration. A future owner-approved, time-boxed PoC is conditional and may test it only if operational separation from Supabase pause (without any availability guarantee), Google OAuth, revocation or session features become priorities. The PoC must use a disposable project with no billing account and no production data.
4. **If Firebase is ever approved, prefer architecture option B:** Firebase Auth + FastAPI as the only data gateway + provider-independent internal UUID mapping, keeping PostgreSQL and private Storage on Supabase with server-side credentials. Apply the secure provisioning and linking requirements in §12.3.1 and the durable deletion workflow in §12.5. Enable official Supabase Third-Party Auth only if direct client access is separately approved and the §12.5 conditions pass.
5. **Do not select Firebase on current evidence.** The free email limits, Identity Platform/Cloud Functions billing boundary, Spark daily limits versus Blaze monthly allowances, UID migration and session/SSR rework add risk without a proven benefit over Supabase Auth plus custom SMTP or an email hook at the 1,000–5,000 registered user target. PB-19 to PB-25 remain CONDITIONAL and do not block the accepted Supabase architecture.

### 12.9 Future proof-of-concept acceptance criteria (not approved)

1. Disposable Firebase project on Spark only; no payment method, no billing account, no production data, no changes to the existing Supabase project or repository dependencies unless separately approved.
2. Email/password registration, verification, sign-in, sign-out and password reset tested on the disposable setup, including behavior at Spark email limits and with Google OAuth if in scope.
3. FastAPI verifier passes positive and negative tests: RS256 only, exact issuer and audience, `exp`/`iat`/`auth_time`, opaque non-empty `sub`, `kid` rotation, bounded key cache, wrong project, expired, `none`, HS256, anonymous/custom token, oversized token, no token logging.
4. Identity mapping resolves to the internal UUID; secure provisioning follows §12.3.1 (idempotent, transactional, no owner from an unverified or unknown subject, orphan cleanup); explicit signed-in re-authenticated linking only; unknown subject fails 401; two-account and cross-project isolation tests pass; no email-only lookup, auto-link or admin merge path exists.
5. Existing projects keep the same owners; migration and rollback rehearsed on disposable data with both mappings present and no duplicate accounts.
6. Reset/verification gating verified so a normal signed-in session cannot open the reset form; recovery code replay and tampering rejected.
7. Session persistence, refresh, sign-out, revocation choice (`checkRevoked` or documented one-hour expiry risk) and browser isolation tests pass; contract version impact is approved before implementation.
8. If Supabase Third-Party Auth is in scope: RLS and private bucket tests show own-row-only access, unregistered-project token denial, `role: authenticated` provisioning, and no `anon` access; otherwise archive the decision to keep it disabled.
9. Failure injection for Firebase Auth outage or quota denial, Supabase pause, Storage outage, FastAPI outage and offline mode shows fail-closed behavior, preserved local drafts and a working public landing page. The test does not assume Firebase Auth stays reachable.
10. Email delivery, limits, terms and a free SMTP/provider path are verified; account deletion removes Firebase, app and Storage data through a durable, retryable and auditable workflow with partial-failure recovery tests, not an atomic cross-provider transaction.
11. Privacy and data-processing terms for Firebase/Google are owner-reviewed; zero-cost evidence shows no billing instrument and no automatic paid activation.
12. An owner-approved ADR, contract revision and security review are completed before any dependency installation or migration.

### 12.10 Documentation and contract impact if Firebase were ever approved

No change is made now to contracts, application code, Supabase configuration or ADR-019. If a future owner decision approves Firebase, these documents need revision together:

| Document | Required revision |
| --- | --- |
| `docs/ARCHITECTURE_DECISIONS.md` | New ADR superseding or amending ADR-019; ADR-019 stays ACCEPTED until then; ADR-020 records this alternative as PROPOSED |
| `docs/DATA_CONTRACTS.md` | AuthMeResponse §9.3 currently defines `user.id` as the canonical lowercase Supabase subject UUID; it would resolve to an internal owner UUID. The JSON shape can stay the same, but the identity definition and §10 version table need an explicit owner-approved contract revision; Project.createdBy stays `UserId`. No contract edit is made for a PROPOSED alternative. |
| `docs/SECURITY_AND_DATA_ISOLATION.md` | Trusted-session boundary, token verifier, issuer-bound identity mapping, RLS/storage access, revocation, deletion across Firebase and app stores |
| `docs/SYSTEM_ARCHITECTURE.md` | Authentication boundary, Next.js session flow, FastAPI verifier, provider configuration variables |
| `docs/TESTING_STRATEGY.md` | Firebase verifier, identity mapping, session, reset, isolation, failure-mode and PoC acceptance tests |
| `docs/PRODUCT_REQUIREMENTS.md` | Authentication provider decision text (currently resolved for Supabase Auth) |
| `docs/DEVELOPMENT_ROADMAP.md` | Phase 03G.7 auth PoC/checkpoint and re-estimated hours, separately approved |
| `docs/PRODUCTION_FEASIBILITY.md` | This assessment updates from PROPOSED to a decision and blocker register is updated |
| `README.md` | Configuration and quick-start variables after implementation approval only |
| `AGENTS.md` | No change; rules are not modified by this assessment |

### 12.11 Official sources verified on 25 December 2026

| Source | URL | Confirmed facts |
| --- | --- | --- |
| Supabase Firebase Auth (Third-Party Auth) | https://supabase.com/docs/guides/auth/third-party/firebase-auth | Add Firebase project ID in Authentication settings; client passes Firebase ID token through `accessToken`; `sub` is Firebase UID; use text column and `auth.jwt()->>'sub'` (not `auth.uid()`); `role: authenticated` custom claim needed; blocking functions need Identity Platform; hosted Supabase rejects unregistered Firebase project IDs; self-host needs restrictive issuer/audience RLS policies on tables, Storage and Realtime; custom claims can be set by Admin SDK with forced refresh. |
| Supabase Third-Party Auth overview | https://supabase.com/docs/guides/auth/third-party/overview | First-class providers include Firebase Auth; asymmetric JWTs with `kid` and OIDC discovery required; signing keys checked periodically (up to 30 minutes for rotation); Supabase Auth cannot be disabled; $0.00325 per Third-Party MAU above plan quota. |
| Supabase Third-Party MAU usage | https://supabase.com/docs/guides/platform/manage-your-usage/monthly-active-users-third-party | Distinct users who sign in or refresh in a billing cycle; Free quota 50,000; Pro/Team quota 100,000 then $0.00325/MAU; Free over-usage is not billed, with notification and grace period under Fair Use Policy. |
| Supabase Auth rate limits | https://supabase.com/docs/guides/auth/rate-limits | Built-in email provider 2 emails/hour on every plan; per-IP defaults: sign-up/OTP/recovery 30 per 5 minutes, sign-in/refresh 150 per 5 minutes; per-user email cooldown 60 seconds; configurable with custom SMTP. |
| Supabase custom SMTP | https://supabase.com/docs/guides/auth/auth-smtp | Built-in sender sends only to team addresses at 2 messages/hour on every plan and is best-effort; custom SMTP or Send Email hook works on Free; enabling custom SMTP in the dashboard raises the limit to 30 messages/hour; arbitrary recipients need custom SMTP or the hook. |
| Supabase project pausing | https://supabase.com/docs/guides/platform/free-project-pausing | Free projects pause after a 7-day window of insufficient user database activity; paused projects are resumed manually from the dashboard; restore available up to 1 year; paid projects are not auto-paused. |
| Firebase Authentication pricing | https://firebase.google.com/pricing | Spark: no payment method; email/social authentication no-cost; phone Auth billed and Blaze-only; Cloud Functions not available on Spark; with Identity Platform: 50K MAU listed on Spark and no-cost up to 50K MAU on Blaze; Cloud Functions no-cost quota on Blaze; App Hosting requires a billing account. |
| Firebase Authentication overview | https://firebase.google.com/docs/auth | Base product supports email, phone, social and custom auth; optional Identity Platform upgrade adds MFA, blocking functions, SAML/OIDC, multi-tenancy, audit logging and 99.95% SLA; Spark upgrade limits email/social/anonymous/custom to 3,000 DAU/day (old limit: Unlimited) and SAML/OIDC to 2 DAU/day; Blaze includes 50,000 MAU. |
| Firebase Authentication limits | https://firebase.google.com/docs/auth/limits | Instrumentless Spark with Identity Platform: 3,000 Tier-1 DAU/day, 2 Tier-2 DAU/day; registered accounts unlimited; new account creation 100/hour per IP; account deletion 10/s and bulk 1/s; Spark: 1,000 verification emails/day, 1,000 address-change emails/day, 150 password reset emails/day, 5 email-link sign-in emails/day; Blaze limits higher; phone/SMS Blaze-only. |
| Identity Platform pricing | https://cloud.google.com/identity-platform/pricing | Tier 1 (email, phone, anonymous, social): 50,000 MAU free/account/month, then $0.0055, $0.0046, $0.0032, $0.0025 per MAU by volume; Tier 2 (OIDC/SAML): 50 MAU free/project/month then $0.015; phone and MFA SMS billed per message, first 10/day not billed; Cloud Run functions billed separately. |
| Firebase verify ID tokens | https://firebase.google.com/docs/auth/admin/verify-id-tokens | ID token JWT verification rules: RS256, `kid` from `https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com`, `exp` future, `iat`/`auth_time` past, `aud` = Firebase project ID, `iss` = `https://securetoken.google.com/<projectId>`, `sub` = non-empty Firebase UID; Admin SDK `verifyIdToken` does not check revocation; verification requires project ID; Admin SDK verifies client SDK ID tokens, not custom tokens. |
| Firebase manage sessions and revocation | https://firebase.google.com/docs/auth/admin/manage-sessions | ID tokens last 1 hour; refresh tokens are long-lived until user deletion, disable or major account change; `revokeRefreshTokens`; checking ID token revocation with `checkRevoked` requires an extra backend network round trip. |
| Firebase session cookies | https://firebase.google.com/docs/auth/admin/manage-cookies | Admin SDK session cookies: 5 minutes to 2 weeks, custom cookie policy including `HttpOnly`/`Secure`, same claims as ID token, can detect revocation with extra network request, use separate issuer `https://session.firebase.google.com/<projectId>` and key endpoint, cannot be used with other Firebase services, require a service account. |
| Firebase auth state persistence | https://firebase.google.com/docs/auth/web/auth-state-persistence | Web SDK default `local` persistence survives browser close, single host origin; `session` clears when tab/window closes; `none` memory only; default is `local` when browser storage is available. |
| Firebase manage users and deletion | https://firebase.google.com/docs/auth/admin/manage-users | Admin SDK can list, create, update and delete users by UID without a password; delete many users; batch delete does not trigger onDelete handlers; Admin SDK requires a service account. |
| Firebase self-service account deletion | https://firebase.google.com/docs/auth/web/manage-users | Client `deleteUser` requires recent sign-in; re-authentication required; custom email templates; user self-service deletion enabled by default. |
| Firebase generating email action links | https://firebase.google.com/docs/auth/admin/email-action-links | Admin SDK can generate verification and password-reset action links for your own templates and delivery through your own email service/SMTP; useful where Firebase's sender limits or branding do not fit. |
| Firebase custom email domain | https://firebase.google.com/docs/auth/email-custom-domain | Authentication email templates can use a custom domain after adding DNS TXT/CNAME verification records; one SPF record per domain. |
| Firebase user privacy and data retention | https://firebase.google.com/support/privacy | Firebase Authentication keeps logged IP addresses for a few weeks; retains other auth information until the customer initiates deletion of the user, then removes it from live and backup systems within 180 days; Google acts as processor under Data Processing and Security Terms. |
| Firebase blocking functions | https://firebase.google.com/docs/auth/extend-with-blocking-functions | Blocking functions require upgrading to Firebase Authentication with Identity Platform; used to add synchronous checks and custom claims before token issue. |
| Firebase email enumeration protection | https://docs.cloud.google.com/identity-platform/docs/admin/email-enumeration-protection | Projects created on or after 15 September 2023 enable email enumeration protection by default; recommended for all projects; prevents account-existence leaks in sign-in and sign-up errors. |
| Supabase password security | https://supabase.com/docs/guides/auth/password-security | Supabase Auth stores passwords with bcrypt and a random salt in `auth.users.encrypted_password`. |
| Firebase import users | https://firebase.google.com/docs/auth/admin/import-users | Firebase Auth supports importing users with BCRYPT hashed passwords through the Admin SDK/CLI; other listed hash formats also supported. |

## 13. Related documents

- [Product requirements](PRODUCT_REQUIREMENTS.md)
- [System architecture](SYSTEM_ARCHITECTURE.md)
- [Security and data isolation](SECURITY_AND_DATA_ISOLATION.md)
- [Development roadmap](DEVELOPMENT_ROADMAP.md) — Phase 03G (planning approved; implementation not approved)
- [Architecture decisions](ARCHITECTURE_DECISIONS.md)
