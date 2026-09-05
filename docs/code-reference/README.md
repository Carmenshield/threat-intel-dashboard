# Code Reference

Per-file documentation of the whole tree. The 50+ generated shadcn/ui primitives under `src/components/ui/` are covered as a group in [utils-hooks.md](./utils-hooks.md#5-design-system-srccomponentsui) rather than file by file.

| Section | Contents |
| --- | --- |
| [components.md](./components.md) | Application components, props, state, behaviour |
| [services.md](./services.md) | Data access and domain state modules |
| [utils-hooks.md](./utils-hooks.md) | Utilities, hooks, types, integrations, config, design system |
| [edge-functions.md](./edge-functions.md) | Deno edge functions, function by function |

## Annotated tree

```text
index.html                        Document shell, title/meta, root div
vite.config.ts                    Vite + SWC React plugin, port 8080, "@" alias
vitest.config.ts                  jsdom env, globals, src/test/setup.ts
playwright.config.ts              E2E config, dev-server base URL
tailwind.config.ts                Theme tokens incl. the cyber-* palette
eslint.config.js                  Flat ESLint config
components.json                   shadcn generator settings
postcss.config.js                 Tailwind/autoprefixer pipeline
tsconfig*.json                    TS project references (lenient strictness)

src/
  main.tsx                        Mounts <App /> into #root, imports index.css
  App.tsx                         QueryClientProvider, TooltipProvider, toasters, router
  index.css                       Tailwind layers + CSS variables/design tokens
  App.css                         Residual template styles
  vite-env.d.ts                   Vite client types
  pages/
    Index.tsx                     Page shell: header, search, watchlist, ticker, dashboard, footer
    NotFound.tsx                  404 page, logs the attempted path
  components/
    Dashboard.tsx                 Grid/card orchestration, feed CRUD, layout persistence, progress
    FeedWidget.tsx                One feed card: freshness, items, settings, delete, retry
    FeedConfigDialog.tsx          Add/edit feed form with validation and delete confirmation
    CardView.tsx                  Merged chronological card grid + lazy og:image
    TickerTape.tsx                Scrolling 24h + watchlist headline band
    Watchlist.tsx                 Keyword tracking widget with counters and minimise
    SearchBar.tsx                 Global search input, dropdown results, empty state
    SkeletonNews.tsx              Pulsing placeholder rows
    SecurityWarning.tsx           Reusable warning/danger alert
    ui/                           shadcn/Radix primitives (generated)
  services/
    rssService.ts                 Edge-function fetch, RSS/Atom parsing, useFeed hook, defaultFeeds
    feedCache.ts                  IndexedDB snapshots, legacy migration, timestamp formatting
    feedConfigStore.ts            Shared feed list via useSyncExternalStore + localStorage
    searchService.ts              In-memory search index and query
    watchlistService.ts           Keyword storage and match computation
    ogImageService.ts             Debounced, batched, cached og:image resolution
  utils/
    security.ts                   URL safety, private-host detection, sanitisation, safe links
    csp.ts                        Recommended CSP and hardening headers
  hooks/
    use-mobile.tsx                Viewport breakpoint hook (shadcn)
    use-toast.ts                  Toast reducer/store (shadcn)
  integrations/supabase/
    client.ts                     Generated client (do not edit)
    previewAuthStorage.ts         Generated preview auth storage (do not edit)
    types.ts                      Generated DB types (no tables)
  types/index.ts                  RssItem, RssFeed, FeedWidgetProps, SearchResult
  test/setup.ts                   jest-dom, fake-indexeddb, storage reset

supabase/
  config.toml                     Generated project binding
  functions/fetch-rss/index.ts    SSRF-hardened feed fetcher with fallbacks
  functions/fetch-og-image/index.ts  Batched og:image resolver

e2e/dashboard.spec.ts             Playwright end-to-end suite with stubbed feeds
docs/                             This documentation set
```

## Cross-file dependency map

```mermaid
graph LR
  Index --> Dashboard
  Index --> SearchBar
  Index --> Watchlist
  Index --> TickerTape
  Dashboard --> FeedWidget
  Dashboard --> CardView
  Dashboard --> FeedConfigDialog
  Dashboard --> feedConfigStore
  FeedWidget --> rssService
  FeedWidget --> searchService
  FeedWidget --> feedCache
  FeedWidget --> security
  CardView --> rssService
  CardView --> ogImageService
  CardView --> searchService
  TickerTape --> rssService
  TickerTape --> feedConfigStore
  TickerTape --> watchlistService
  Watchlist --> watchlistService
  SearchBar --> searchService
  searchService --> watchlistService
  rssService --> feedCache
  rssService --> supabaseClient
  ogImageService --> supabaseClient
  supabaseClient --> fetchRss[fetch-rss]
  supabaseClient --> fetchOg[fetch-og-image]
```
