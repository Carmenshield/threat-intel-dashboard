# Cyber Threat Intelligence Dashboard — Documentation

A single-page React application that aggregates cybersecurity RSS/Atom feeds into a resizable widget desktop, with card view, global search, a keyword watchlist, a scrolling ticker tape, and offline-tolerant caching. All feed fetching happens server-side in edge functions.

## Reading guide

| Document | Read it when you need |
| --- | --- |
| [architecture.md](./architecture.md) | The big picture: layers, diagrams, data flow, caching, refresh cadence |
| [requirements.md](./requirements.md) | The full functional / non-functional specification with traceability |
| [api.md](./api.md) | Edge function HTTP contracts and the internal client service API |
| [data-model.md](./data-model.md) | Types, `localStorage` keys, IndexedDB schema |
| [security.md](./security.md) | Threat model, SSRF/XSS controls, CSP, link safety |
| [code-reference/](./code-reference/README.md) | Per-file, per-function reference for the whole tree |
| [testing.md](./testing.md) | Unit and E2E coverage map, how to run suites |
| [operations.md](./operations.md) | Dev setup, environment, deployment, troubleshooting |

## Quick facts

- **Stack:** React 18, TypeScript, Vite 5, Tailwind CSS 3, shadcn/ui (Radix), TanStack Query v5, react-grid-layout, date-fns, lucide-react.
- **Backend:** Lovable Cloud (Supabase) edge functions — `fetch-rss`, `fetch-og-image`. No database tables, no auth requirement.
- **Persistence:** browser only — `localStorage` for preferences/feeds/watchlist, IndexedDB for feed snapshots.
- **Routes:** `/` (dashboard) and `*` (not found).
- **Tests:** Vitest (unit/component) + Playwright (E2E, feed traffic stubbed).

## Related root documents

- [`../README.md`](../README.md) — project bootstrap notes.
- [`../SECURITY.md`](../SECURITY.md) — security posture summary; [security.md](./security.md) is the detailed version.
