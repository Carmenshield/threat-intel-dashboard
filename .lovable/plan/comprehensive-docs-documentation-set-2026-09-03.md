# Comprehensive `/docs` Documentation Set

Create a documentation suite under `/docs` covering architecture, diagrams, requirements, backend API, and a per-file/per-function code reference. Documentation only — no application code changes.

## Structure

```text
docs/
  README.md                 index + reading guide
  architecture.md           system overview, layers, data flow, diagrams
  requirements.md           functional + non-functional requirements spec
  api.md                    edge function API contracts + client service API
  data-model.md             types, localStorage keys, IndexedDB schema
  security.md               threat model, SSRF/XSS controls, CSP
  code-reference/
    README.md               annotated code tree
    components.md           every component: props, state, behavior
    services.md             every service: exported functions, params, returns
    utils-hooks.md          utils, hooks, types, integrations
    edge-functions.md       fetch-rss, fetch-og-image internals
  testing.md                unit (Vitest) + E2E (Playwright) coverage map
  operations.md             local dev, env vars, deploy, troubleshooting
```

## Content per document

- **architecture.md** — layered view (UI widgets/card view → feed config store → React Query services → edge functions → upstream feeds), rendering modes, caching strategy, refresh cadence. Mermaid diagrams: component hierarchy, feed fetch sequence (direct → raw proxy → mirror fallback), state/persistence flow, ticker/watchlist data flow.
- **requirements.md** — numbered FR/NFR items derived from implemented behavior: feed widgets (add/edit/delete, drag, resize, persisted layout), card view toggle, skeleton loading, search, watchlist with counters and ticker integration, ticker tape, stale-cache display with last-updated timestamp, 15-minute auto refresh, security constraints, accessibility and performance targets. Each traced to the implementing file.
- **api.md** — `fetch-rss` and `fetch-og-image`: method, request body, response shapes (including `upstreamUnavailable`), status codes, timeouts, fallback chain, error semantics; plus the client-facing service functions and hooks used as internal APIs.
- **data-model.md** — `RssItem`, `RssFeed`, `FeedConfig`, watchlist entries; `localStorage` keys (`dashboard-layouts`, `dashboard-view-mode`, `dashboard-user-feeds`, watchlist) and IndexedDB feed-cache store shape.
- **code-reference/** — walk every non-shadcn file under `src/`, `supabase/functions/`, `e2e/` and document purpose, exports, each function/method with parameters, return values, side effects, and callers. shadcn `src/components/ui/*` covered as a single grouped section rather than file-by-file.
- **testing.md** — map each existing test file to the requirements it verifies, plus commands to run suites.
- **operations.md** — install/dev/test/build commands, env vars, edge function deployment, common failure modes (upstream 403/timeout, empty cache).

## Notes

- Diagrams in Mermaid with ASCII fallbacks where useful.
- Documentation is generated from reading the actual source, so descriptions match current behavior; no speculative or aspirational features.
- Existing root `README.md` and `SECURITY.md` stay in place; `docs/README.md` links to them.
