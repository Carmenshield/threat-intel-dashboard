# Testing

Two suites: Vitest for units and components, Playwright for end-to-end flows. E2E stubs the edge-function boundary, so runs are fast and independent of upstream publishers.

## 1. Commands

```bash
npx vitest run          # unit + component
npx vitest              # watch mode
npx playwright test     # end-to-end (npx playwright install once)
```

## 2. Unit / component suite

Environment: `jsdom`, globals enabled, setup file `src/test/setup.ts` (jest-dom matchers, `fake-indexeddb`, storage reset between tests).

| File | Covers | Requirements |
| --- | --- | --- |
| `src/utils/security.test.ts` | `isUrlSafe`, `isPrivateHost`, `validateFeedUrl`, `decodeHtmlEntities`, `sanitizeText`, `createSafeLink` | NFR-1, NFR-2, FR-8.2 |
| `src/services/rssService.test.ts` | RSS and Atom parsing, image extraction, dedupe, sanitisation, error paths | FR-1.3 – FR-1.5 |
| `src/services/feedCache.test.ts` | IndexedDB save/read round-trip, item cap, legacy localStorage migration, timestamp formatting | FR-4.3, FR-4.4, NFR-7 |
| `src/services/searchService.test.ts` | Index dedupe and cap, substring matching, source resolution, watchlist mirroring | FR-5.1, FR-5.2 |
| `src/components/SearchBar.test.tsx` | Query handling, result rendering, empty state, reset | FR-5.3, FR-5.4 |
| `src/components/Watchlist.test.tsx` | Add/remove keywords, persistence, duplicate rejection, counters, minimise state | FR-6.1 – FR-6.6 |
| `src/components/FeedConfigDialog.test.tsx` | Validation of title/URL, save payload, delete confirmation | FR-2.4, FR-2.5 |

## 3. End-to-end suite (`e2e/dashboard.spec.ts`)

Feed responses are generated per host by `stubFeeds`, which intercepts the `fetch-rss` invocation and returns deterministic RSS XML built by `feedXml`/`story`.

| Test | Verifies |
| --- | --- |
| loads every default feed widget with stories | FR-1.1, FR-2.1, FR-4.2 |
| shows LIVE status with a last-updated timestamp | FR-4.4 |
| read more links open in a new tab | FR-8.1 |
| ticker tape shows recent stories from all feeds | FR-7.1 – FR-7.3 |
| search finds stories across sources | FR-5.2, FR-5.3 |
| search shows a clear empty state | FR-5.4 |
| watchlist keyword tracks matches and drives the search bar | FR-6.3, FR-6.7 |
| watchlist can be minimised and restored | FR-6.6 |
| adding a feed places a new widget, blocks duplicates, and persists | FR-2.7, FR-2.8 |
| editing a feed via the settings dialog closes and updates the title | FR-2.4 |
| card view renders a chronological grid and persists the choice | FR-3.1 – FR-3.3 |
| a failing feed shows a retry action and recovers | FR-4.5 |
| unreachable feeds keep showing cached stories | FR-4.3, NFR-9 |
| no console errors during a normal session | NFR-10 |
| search and watchlist keep working in card view after a reload | FR-5.5, FR-6.8 |

## 4. Test hooks in the app

| Hook | Location | Used for |
| --- | --- | --- |
| `data-testid="feed-progress"` | `Dashboard` | In-progress counter |
| `data-testid="feeds-loaded"` | `Dashboard` | Completed state |
| `data-testid="card-view-grid"` | `CardView` | Card grid presence |
| `resetFeedStore()` | `feedConfigStore` | Rehydrating the store between tests |
| `clearSearchIndex()`, `getSearchIndexSize()` | `searchService` | Index assertions |

## 5. Conventions

- Prefer role- and label-based selectors; the few `data-testid` hooks above exist for states with no accessible name.
- Never let a test depend on live upstream feeds — stub at the edge-function boundary.
- Clear `localStorage` and the IndexedDB fake between tests; persistence is global by design.
