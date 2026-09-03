# Architecture

## 1. System overview

The application is a fully client-rendered SPA. It owns no server state: every piece of user state lives in the browser, and the only server-side components are two stateless edge functions that fetch remote content on the client's behalf (avoiding CORS and hiding the client from upstream publishers).

```text
┌──────────────────────────────── Browser ────────────────────────────────┐
│  Presentation                                                            │
│   Index page → SearchBar · Watchlist · TickerTape · Dashboard            │
│   Dashboard  → FeedWidget grid (react-grid-layout)  |  CardView grid     │
│                                                                          │
│  State / domain                                                          │
│   feedConfigStore (useSyncExternalStore)  searchService  watchlistService │
│                                                                          │
│  Data access                                                             │
│   rssService (TanStack Query)   ogImageService   feedCache (IndexedDB)   │
└───────────────────────────────┬──────────────────────────────────────────┘
                                │ supabase.functions.invoke
┌───────────────────────────────▼──────────────────────────────────────────┐
│  Lovable Cloud edge functions (Deno)                                     │
│   fetch-rss ── direct fetch → raw text proxies → JSON mirror             │
│   fetch-og-image ── batch HTML fetch → og:image / twitter:image extract  │
└───────────────────────────────┬──────────────────────────────────────────┘
                                │ HTTPS
                    Upstream publishers (Bleeping Computer, CISA, …)
```

## 2. Layers

| Layer | Files | Responsibility |
| --- | --- | --- |
| Shell / routing | `src/main.tsx`, `src/App.tsx`, `src/pages/*` | Mount React, providers (QueryClient, Tooltip, toasters), routes |
| Presentation | `src/components/*` (excluding `ui/`) | Widgets, card grid, ticker, watchlist, search, dialogs, skeletons |
| Design system | `src/components/ui/*`, `src/index.css`, `tailwind.config.ts` | shadcn/Radix primitives and the `cyber-*` token palette |
| Domain state | `src/services/feedConfigStore.ts`, `searchService.ts`, `watchlistService.ts` | Feed list, in-memory search index, watchlist keywords/matches |
| Data access | `src/services/rssService.ts`, `feedCache.ts`, `ogImageService.ts` | Fetch, parse, cache, and image enrichment |
| Security | `src/utils/security.ts`, `src/utils/csp.ts` | URL validation, text sanitisation, safe links, header recommendations |
| Backend | `supabase/functions/*` | SSRF-hardened server-side fetching with fallbacks |

## 3. Component hierarchy

```mermaid
graph TD
  Main[main.tsx] --> App[App.tsx providers + router]
  App --> Index[pages/Index]
  App --> NF[pages/NotFound]
  Index --> SB[SearchBar]
  Index --> WL[Watchlist]
  Index --> TT[TickerTape]
  Index --> DB[Dashboard]
  TT --> TTL[FeedLoader per feed]
  DB --> RGL[ResponsiveGridLayout]
  RGL --> FW[FeedWidget per feed]
  FW --> FCD[FeedConfigDialog]
  FW --> SK[SkeletonNews]
  DB --> CV[CardView]
  CV --> CVL[FeedLoader per feed]
  CV --> NC[NewsCard]
```

Both `TickerTape` and `CardView` render one invisible `FeedLoader` child per feed instead of calling `useFeed` in a loop. This keeps React hook order stable when feeds are added or removed at runtime.

## 4. Feed fetch sequence

```mermaid
sequenceDiagram
  participant W as FeedWidget / CardView
  participant Q as useFeed (TanStack Query)
  participant C as feedCache (IndexedDB)
  participant E as fetch-rss edge function
  participant P as Publisher / proxies

  W->>Q: useFeed(url, title)
  Q->>C: readFeedCache(url)
  C-->>Q: last snapshot (or null)
  Q->>E: POST { url }
  E->>P: direct fetch, 4.5s, redirect:manual
  alt direct OK
    P-->>E: XML
    E-->>Q: { content }
  else direct timeout / non-2xx
    E->>P: raw proxies + rss2json mirror (concurrent, 5.5s)
    alt any succeeds
      E-->>Q: { content, viaProxy | viaMirror }
    else all fail
      E-->>Q: 200 { error, upstreamUnavailable: true }
    end
  end
  Q->>Q: DOMParser → RssItem[] (RSS or Atom), dedupe, sanitize
  Q->>C: saveFeedCache(url, items)
  Q-->>W: items + lastUpdated + isStale + fetchFailed
```

Key decision: exhausted upstreams return **HTTP 200** with `upstreamUnavailable: true`, not 504. The Supabase JS SDK converts non-2xx responses into a thrown runtime error, which previously produced a blank screen; a 200 lets the client fall back to its cached snapshot quietly.

## 5. Caching and staleness

- On mount, `useFeed` runs two queries: a cache query (`rssFeedSnapshot`, `staleTime: Infinity`) and the live query (`rssFeed`).
- Live success → items stored in IndexedDB (max 100 per feed) with `fetchedAt`.
- Live pending/failed but cache present → items served from cache, `isStale: true`, plus `fetchFailed` when the live request errored. The widget shows `STALE CACHE`, the exact and relative last-updated time, and a retry button.
- Live failed with no cache → error state with a retry button.
- Legacy `localStorage` snapshots under the `feed-cache:` prefix are migrated into IndexedDB once, guarded by the `feed-cache-indexeddb-migrated` flag.

## 6. Refresh cadence

| Concern | Interval |
| --- | --- |
| Feed considered fresh (`staleTime`) | 5 minutes |
| Background auto refresh (`refetchInterval`, also in background tabs) | 15 minutes |
| Retry on failure | 1 retry, 2s delay |
| Watchlist counter recompute | 30 seconds, plus once after the ticker's first full load |
| og:image cache TTL | 7 days |

## 7. State and persistence flow

```mermaid
graph LR
  UI[Dashboard / Watchlist / view toggle] -->|setFeeds, setLayouts| LS[(localStorage)]
  LS -->|hydrate on load| UI
  Store[feedConfigStore] -->|subscribe| DB2[Dashboard]
  Store -->|subscribe| TT[TickerTape]
  UI -->|addToSearchIndex| SI[searchService in-memory index]
  SI -->|updateWatchlistSearchIndex| WLS[watchlistService]
  WLS --> WLUI[Watchlist counters]
  WLS --> TT
  RS[rssService] --> IDB[(IndexedDB feed-snapshots)]
  IDB --> RS
```

`feedConfigStore` is the single source of truth for the feed list. It merges built-in `defaultFeeds` with user-added feeds read from `localStorage`, and publishes changes through `useSyncExternalStore` so the Dashboard and TickerTape never drift apart.

## 8. Search and watchlist data flow

1. Every rendered feed (widget view *and* card view) pushes its parsed items into `searchService.addToSearchIndex`, deduplicated on `link::title` and capped at 5000 items.
2. `addToSearchIndex` mirrors the index into `watchlistService` via `updateWatchlistSearchIndex`.
3. `SearchBar` queries the index with a case-insensitive substring match on title and snippet.
4. `Watchlist` counts matches per keyword; clicking a keyword pushes it into the shared `searchQuery` state on the Index page, which drives the search bar.
5. `TickerTape` shows all stories from the last 24 hours plus **all** watchlist matches regardless of age, labelled `(Watchlist)`.

## 9. Rendering modes

| Mode | Layout | Loading feedback | Progress source |
| --- | --- | --- | --- |
| Feed view (default) | `ResponsiveGridLayout`, draggable via `.cursor-move` handle, resizable, breakpoints lg/md/sm/xs/xxs | `SkeletonNews` inside each widget | Per-widget `onLoadingChange` |
| Card view | Responsive CSS grid, 1→5 columns, newest first across all feeds | 10 skeleton cards until first items arrive | `CardView.onProgress` |

The choice persists in `localStorage` under `dashboard-view-mode`. Card images are lazy: an `IntersectionObserver` (300px root margin) marks a card visible, then `useOgImage` requests an og:image only for items that had no inline image.
