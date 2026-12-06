<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# CivicLens Phase 4 planning brief

Evolve the existing CivicLens project into a civic issue triage, geospatial clustering, ward routing, SLA accountability, and resolution verification platform.

**The repository inspection and plan received user approval. Local implementation is authorized. Keep live activation subject to the staging and pilot release checks in the architecture plan.**

The stack is Next.js, TypeScript, Supabase PostgreSQL, Supabase Auth and Storage, Leaflet and OpenStreetMap, Recharts, and Gemini as an optional AI provider. Inspect the repository before proposing changes, including the Phase 1 and Phase 2 implementations and the existing admin workflow. Report missing functionality as missing.

## Stage 1 — Understand

1. Inspect the complete repository structure, existing tables and migrations, local tests and GitHub configuration.
2. Review authentication, RLS, report submission, image storage, AI analysis, and duplicate detection.
3. Identify missing functionality, technical debt, and existing behavior that must be preserved.
4. Research real Bengaluru ward boundary sources and document provenance, licensing, and currency.

## Stage 2 — Plan

Design PostGIS duplicate clustering, individual report membership in shared issue clusters, GeoJSON ward assignment, department routing, configurable SLAs, idempotent scheduled escalations, notice drafts, before-and-after resolution verification, public ward scorecards and heatmaps, and an isolated Demo Mode with a controllable clock.

Maintain the following deliverables.

- [Requirements](docs/requirements.md)
- [Architecture](docs/architecture.md)
- [Data sources](docs/data-sources.md)
- [SLA policy](docs/sla-policy.md)
- [Security review](docs/security-review.md)
- This AGENTS.md

Include a proposed schema and migration plan, API and service boundaries, security and RLS strategy, at least 30 planned test cases, a four-week milestone plan, and risks and scope trade-offs. Preserve the working application while planning. Route operationally unverified wards or departments to manual triage. Keep live data and Demo Mode isolated. Treat escalation notices as drafts and avoid implying government integration.

Phase 4.1 staff matching, Phase 4.2 ward routing and corrections, and Phase 4.3 SLA operations are documented in [Architecture](docs/architecture.md) and [SLA policy](docs/sla-policy.md). The current scope ends with Phase 4.3 verification.
