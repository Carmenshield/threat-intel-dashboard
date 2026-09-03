# Requirements Specification

Requirements describe the system **as implemented**. Each item traces to the file(s) that satisfy it.

## 1. Scope and actors

Single actor: an unauthenticated **analyst** using a desktop browser. The system is a read-only news aggregation desktop; there is no multi-user state, no server-side persistence, and no account.

## 2. Functional requirements

### FR-1 Feed aggregation

| ID | Requirement | Implementation |
| --- | --- | --- |
| FR-1.1 | Ship six built-in feeds: Bleeping Computer, Krebs on Security, The Hacker News, CISA Advisories, Dark Reading, Qualys Threat Protection. | `src/services/rssService.ts` (`defaultFeeds`) |
| FR-1.2 | Fetch every feed server-side; the browser never calls a publisher directly. | `src/services/rssService.ts`, `supabase/functions/fetch-rss/index.ts` |
| FR-1.3 | Parse both RSS (`<item>`) and Atom (`<entry>`) documents into one item shape. | `fetchRssFeed` |
| FR-1.4 | Extract title, link, publication date, creator, snippet, source host, and an optional image per item. | `fetchRssFeed`, `extractImage`, `extractAtomLink` |
| FR-1.5 | Drop duplicate stories within a feed, keeping the first occurrence (identity = `link::title`). | `fetchRssFeed` |
| FR-1.6 | Cap each feed widget at 10 rendered items (`limit` prop) and each cached snapshot at 100 items. | `Dashboard.tsx`, `feedCache.ts` (`MAX_ITEMS`) |

### FR-2 Widget desktop

| ID | Requirement | Implementation |
| --- | --- | --- |
| FR-2.1 | Present each feed as a card widget in a responsive grid with breakpoints lg/md/sm/xs/xxs. | `Dashboard.tsx` |
| FR-2.2 | Widgets are draggable by an explicit grip handle and resizable, with minimum sizes enforced. | `Dashboard.tsx`, `FeedWidget.tsx` |
| FR-2.3 | Persist widget positions and sizes per breakpoint across reloads. | `dashboard-layouts` in `localStorage` |
| FR-2.4 | A settings icon per widget opens a dialog to edit feed URL, title and description. | `FeedWidget.tsx`, `FeedConfigDialog.tsx` |
| FR-2.5 | A trash icon per widget deletes it; deletion from the config dialog requires explicit confirmation. | `FeedWidget.tsx`, `FeedConfigDialog.tsx` (AlertDialog) |
| FR-2.6 | Deleting a widget renumbers remaining layout entries so no gap or key collision remains. | `Dashboard.handleDeleteFeed` |
| FR-2.7 | "Add New Feed" requires a title and a valid URL, rejects duplicates (normalised URL compare), and places the widget in the first free grid slot rather than the bottom-left. | `Dashboard.handleAddFeed`, `findNextSlot`, `normalizeFeedUrl` |
| FR-2.8 | Persist user-added feeds; built-in feeds are not persisted and reappear from code. | `feedConfigStore.ts` (`dashboard-user-feeds`) |

### FR-3 Card view

| ID | Requirement | Implementation |
| --- | --- | --- |
| FR-3.1 | A toggle in the header switches between feed view and card view, with a hover tooltip describing the target mode. | `Dashboard.tsx` |
| FR-3.2 | Persist the selected view mode. | `dashboard-view-mode` in `localStorage` |
| FR-3.3 | Card view merges all feeds into one grid, deduplicated and sorted newest first. | `CardView.allItems` |
| FR-3.4 | Cards show source initial + name, title, relative age, and a snippet when no image exists. | `NewsCard` |
| FR-3.5 | For items with no inline image, look up an og:image lazily once the card approaches the viewport; fall back to text on lookup or load failure. | `CardView`, `ogImageService.ts`, `fetch-og-image` |
| FR-3.6 | Card view reports load progress so the header counter is accurate in both modes. | `CardView.onProgress`, `Dashboard.handleCardProgress` |

### FR-4 Loading, staleness and recovery

| ID | Requirement | Implementation |
| --- | --- | --- |
| FR-4.1 | Show skeleton placeholders while a feed loads — inside widgets and as placeholder cards. | `SkeletonNews.tsx`, `FeedWidget.tsx`, `CardView.tsx` |
| FR-4.2 | Show a header progress indicator `Loading feeds: n/total`, then `All feeds loaded (total)`. | `Dashboard.tsx` |
| FR-4.3 | Cache the last successful snapshot per feed and display it when the live fetch is pending or failing. | `feedCache.ts`, `useFeed` |
| FR-4.4 | Label freshness as `LIVE` or `STALE CACHE` with both an exact and a relative last-updated timestamp. | `FeedWidget.tsx`, `formatExactLastUpdated`, `formatLastUpdated` |
| FR-4.5 | Offer a manual retry on stale and on hard-error states. | `FeedWidget.tsx`, `useFeed.refetch` |
| FR-4.6 | Toast a non-blocking failure notice naming the feed. | `useFeed` query `meta.onError` |
| FR-4.7 | Auto refresh every feed every 15 minutes, including while the tab is in the background. | `useFeed` (`refetchInterval`, `refetchIntervalInBackground`) |

### FR-5 Search

| ID | Requirement | Implementation |
| --- | --- | --- |
| FR-5.1 | Index every item rendered in either view into an in-memory index, deduplicated, capped at 5000 entries. | `searchService.addToSearchIndex` |
| FR-5.2 | Search titles and snippets case-insensitively across all sources. | `searchService.searchItems` |
| FR-5.3 | Results show title, source, date and snippet, and open the story in a new tab. | `SearchBar.tsx` |
| FR-5.4 | Provide a clear empty state for no matches and a reset control. | `SearchBar.tsx` |
| FR-5.5 | Search remains functional in card view and after a reload. | `CardView` indexing (verified by E2E) |

### FR-6 Watchlist

| ID | Requirement | Implementation |
| --- | --- | --- |
| FR-6.1 | Add keywords through a popover; keywords are lower-cased and trimmed, duplicates rejected with a toast. | `Watchlist.tsx` |
| FR-6.2 | Persist keywords across sessions. | `watchlist` in `localStorage` |
| FR-6.3 | Show a per-keyword badge with the number of indexed stories matching it. | `Watchlist.tsx`, `getWatchlistMatches` |
| FR-6.4 | Recompute counts every 30 seconds and once the ticker reports first full load. | `Watchlist` interval + `updateCounts` ref exposed to `Index` |
| FR-6.5 | Remove individual keywords. | `Watchlist.tsx` |
| FR-6.6 | Minimise/restore the widget, persisting the collapsed state. | `watchlist-minimized` in `localStorage` |
| FR-6.7 | Clicking a keyword populates and runs the global search. | `Index.handleWatchlistKeywordClick` |
| FR-6.8 | All watchlist matches appear in the ticker tape regardless of age, labelled `(Watchlist)`. | `TickerTape.tsx`, `getAllWatchlistMatches` |

### FR-7 Ticker tape

| ID | Requirement | Implementation |
| --- | --- | --- |
| FR-7.1 | Scroll black text on a yellow band across the full width. | `TickerTape.tsx` |
| FR-7.2 | Include every story published in the last 24 hours from all feeds, plus watchlist matches, deduplicated. | `TickerTape.tsx` (`date-fns` `subHours`/`isAfter`) |
| FR-7.3 | Render only after all feeds finish their initial load, to avoid layout shift. | `TickerTape.tsx` |
| FR-7.4 | Pause the animation on hover; each entry links to the story in a new tab. | `TickerTape.tsx` |
| FR-7.5 | Notify the page once the first full load completes. | `onLoadComplete` |

### FR-8 Links

| ID | Requirement | Implementation |
| --- | --- | --- |
| FR-8.1 | Every story link opens in a new tab with `rel="noopener noreferrer"`. | `FeedWidget.tsx`, `CardView.tsx`, `TickerTape.tsx`, `SearchBar.tsx` |
| FR-8.2 | Unsafe links are neutralised to `#` and rendered as plain text instead of anchors. | `createSafeLink`, `isUrlSafe` |

### FR-9 Routing

| ID | Requirement | Implementation |
| --- | --- | --- |
| FR-9.1 | `/` renders the dashboard. | `App.tsx`, `pages/Index.tsx` |
| FR-9.2 | Unknown paths render a not-found page and log the attempted route. | `pages/NotFound.tsx` |

## 3. Non-functional requirements

| ID | Requirement | How it is met |
| --- | --- | --- |
| NFR-1 Security — SSRF | Server-side fetching rejects non-HTTP(S) schemes, loopback/`.local`/`.internal` hosts, and literal private, link-local, CGNAT, multicast and unknown-IPv6 addresses; redirects are followed manually (max 5) and each hop revalidated. | `supabase/functions/fetch-rss/index.ts`, `fetch-og-image/index.ts` |
| NFR-2 Security — XSS | Feed text is stripped of tags, `javascript:` and event handlers, then entity-decoded and re-stripped; nothing is rendered via `innerHTML`. | `src/utils/security.ts` |
| NFR-3 Security — input limits | Feed URL length capped at 2048 chars; og:image batch capped; only string payloads accepted. | edge functions |
| NFR-4 Security — headers | Recommended CSP and hardening headers are defined centrally for the hosting layer. | `src/utils/csp.ts`, [security.md](./security.md) |
| NFR-5 Resilience | Fallback proxies run concurrently under strict timeouts (4.5s direct, 5.5s fallback) so total runtime stays inside the edge deadline; exhausted upstreams return 200 + `upstreamUnavailable`. | `fetch-rss` |
| NFR-6 Performance | Images lazy-loaded with `IntersectionObserver` and `loading="lazy"`; og:image requests debounced 200ms and batched 10 at a time with a 7-day cache; search index bounded at 5000 items; snapshots bounded at 100 items/feed. | `CardView.tsx`, `ogImageService.ts`, `searchService.ts`, `feedCache.ts` |
| NFR-7 Storage robustness | IndexedDB is used for snapshots (localStorage quota was insufficient); all storage reads are wrapped in try/catch and degrade to empty state. | `feedCache.ts`, `feedConfigStore.ts`, `watchlistService.ts`, `ogImageService.ts` |
| NFR-8 Accessibility | Interactive controls carry `title`/`aria-label`, dialogs are Radix-based with focus management, the view toggle exposes a tooltip, and E2E selectors rely on roles. | components, `e2e/dashboard.spec.ts` |
| NFR-9 Offline tolerance | With a populated cache the dashboard renders content with no working network, clearly marked stale. | `useFeed`, `feedCache.ts` |
| NFR-10 Console hygiene | A normal session produces no console errors (asserted in E2E, ignoring favicon/tagger noise). | `e2e/dashboard.spec.ts` |
| NFR-11 Determinism in tests | E2E stubs the edge-function boundary so runs are fast and independent of upstream availability. | `e2e/dashboard.spec.ts` |

## 4. Constraints and explicit non-goals

- No authentication, no server-side user data, no database tables.
- No cross-device sync: clearing browser storage resets feeds, layout, watchlist and cache.
- Search is substring matching over an in-memory index built from loaded feeds — not a hosted search service, and not a full historical archive.
- Only HTTP/HTTPS feed URLs are supported; authenticated or paywalled feeds are out of scope.
