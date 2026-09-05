# Components Reference

All paths are relative to `src/`. Generated shadcn primitives are covered in [utils-hooks.md](./utils-hooks.md#5-design-system-srccomponentsui).

---

## `main.tsx`

Entry point. `createRoot(document.getElementById("root")!).render(<App />)` and imports `index.css`. No exports.

## `App.tsx`

**Default export:** `App` — provider and routing shell.

Composition: `QueryClientProvider` (module-level `new QueryClient()`) → `TooltipProvider` → `Toaster` (Radix toasts) + `Sonner` → `BrowserRouter` with routes `/` → `Index` and `*` → `NotFound`.

## `pages/Index.tsx`

**Default export:** `Index`.

| Member | Type | Purpose |
| --- | --- | --- |
| `searchQuery` | `useState<string>` | Shared query lifted so the watchlist can drive the search bar |
| `watchlistRef` | `useRef<{ updateCounts: () => void }>` | Imperative handle into `Watchlist` |
| `handleWatchlistKeywordClick(keyword)` | fn | Sets `searchQuery`, which triggers a search in `SearchBar` |
| `handleTickerTapeLoadComplete()` | fn | Calls `watchlistRef.current?.updateCounts()` once all feeds finish loading, so counters reflect the full index |

Layout: header (title, subtitle, `SearchBar`) → `Watchlist` → `TickerTape` → `main` with `Dashboard` → footer with the current year.

## `pages/NotFound.tsx`

**Default export:** `NotFound`. Logs `console.error("404 Error: …", location.pathname)` in an effect keyed on the path, then renders a 404 message with a link home.

---

## `components/Dashboard.tsx`

**Exports:** named `Dashboard`, default `Dashboard`. Props: `{ className?: string }`.

Orchestrates the two rendering modes, feed CRUD, layout persistence and load progress.

### State

| Name | Source | Notes |
| --- | --- | --- |
| `feeds` | `useFeedConfigs()` | Shared store; `setFeeds` is `persistFeeds` from the store |
| `feedLoadingStates` | `useState<Record<number, boolean>>` | Per-widget loading flags (feed view) |
| `cardLoadedCount` | `useState<number>` | Progress reported by card view |
| `addFeedOpen` | `useState<boolean>` | Add-feed dialog visibility |
| `viewMode` | `useState<"feed" \| "card">` | Initialised from `dashboard-view-mode` |
| `layouts` | `useState` | Initialised from `dashboard-layouts`, else built-in lg/md/sm defaults for six widgets |

### Effects

1. Persist `viewMode` to `localStorage`.
2. Persist `layouts` to `localStorage` on every change.
3. Prune `feedLoadingStates` entries whose index is beyond `feeds.length`, so removing a feed cannot freeze the progress counter.

### Functions

| Function | Signature | Behaviour |
| --- | --- | --- |
| `handleCardProgress` | `useCallback((loaded: number) => void)` | Stores card-view progress; memoised so `CardView` does not re-render in a loop |
| `handleFeedConfigChange` | `(index, { feedUrl, title, description }) => void` | Replaces title/url/description at `index`, persists, toasts success |
| `handleDeleteFeed` | `(index) => void` | Removes the feed, drops `feed-<index>` from every breakpoint layout, and renumbers higher indices down by one; toasts "Feed removed" |
| `handleAddFeed` | `({ feedUrl, title, description }) => boolean` | Rejects duplicates via `normalizeFeedUrl` (returns `false`, error toast); otherwise appends with `isUserAdded: true`, computes a free slot per breakpoint, closes the dialog, returns `true` |
| `findNextSlot` | `(items, cols, w, h) => { x, y }` | Marks occupied cells, scans row-major for the first `w×h` gap, falls back to a new row |
| `handleLayoutChange` | `(currentLayout, allLayouts) => void` | Stores all breakpoint layouts (react-grid-layout callback) |

### Derived values

`totalCount = feeds.length`; `loadedCount` is `cardLoadedCount` in card mode, otherwise the number of widgets whose loading flag is `false`; `isAnyLoading = loadedCount < totalCount`.

### Render

Header row: progress text (`data-testid="feed-progress"`) or completion text (`data-testid="feeds-loaded"`); right side holds the tooltip-wrapped view `Toggle` and the "Add New Feed" `Dialog` + `FeedConfigDialog` (keyed on open state to reset the form). Body renders `CardView` or a `ResponsiveGridLayout` (breakpoints lg 1200 / md 996 / sm 768 / xs 480 / xxs 0; cols 12/9/12/6/3; `rowHeight` 250; margin 16; `draggableHandle=".cursor-move"`) with one `FeedWidget` per feed at `limit={10}`.

---

## `components/FeedWidget.tsx`

**Exports:** named `FeedWidget`, default `FeedWidget`. Props: `FeedWidgetProps`.

| Member | Purpose |
| --- | --- |
| `configOpen` | Settings dialog visibility |
| `feed = useFeed(feedUrl, title, description)` | All feed data and freshness metadata |
| `loadingChangeRef` | Holds the latest `onLoadingChange` so the notify effect depends only on `feed.loading` (prevents an update loop) |
| effect 1 | Keeps the ref current |
| effect 2 | Notifies the parent when `feed.loading` changes |
| effect 3 | Pushes `feed.items` into the search index |
| `formatDate(dateString?)` | `Intl.DateTimeFormat("en-US", { month, day, hour, minute })`, falls back to the raw string |

Render states, in order of precedence:

1. Freshness bar (when `lastUpdated` exists): `LIVE` (emerald) or `STALE CACHE` (yellow), exact timestamp, relative timestamp.
2. Stale banner (when `isStale`): "Feed unreachable" or "Refreshing feed" plus a retry button.
3. `feed.loading` → `SkeletonNews count={limit}`.
4. `feed.error` → error message plus a retry button.
5. Empty items → "No items available".
6. Otherwise the first `limit` items: each passes through `createSafeLink` and `sanitizeText`; safe items render as `target="_blank" rel="noopener noreferrer"` anchors with an external-link icon, date, creator and two-line snippet; unsafe items render as plain text.

Header controls: grip handle (`cursor-move`, the grid's drag handle), title, truncated description, settings button opening `FeedConfigDialog`, and a trash button when `onDelete` is provided.

---

## `components/FeedConfigDialog.tsx`

**Default export:** `FeedConfigDialog`.

Props: `feedUrl`, `title`, `description?`, `onSave(config) => boolean | void`, `onClose?`, `onDelete?`.

| Member | Purpose |
| --- | --- |
| `newFeedUrl`, `newTitle`, `newDescription` | Controlled form fields seeded from props |
| `confirmOpen` | Delete-confirmation `AlertDialog` state |
| `isNewFeed` | `true` when both `feedUrl` and `title` are empty — switches the heading between "Add New RSS Feed" and "Configure RSS Feed" |
| `handleSave()` | Trims inputs; requires URL and title; runs `validateFeedUrl`; sanitises title/description and rejects a title that sanitises to empty; calls `onSave` and aborts silently when it returns `false` (duplicate); otherwise toasts and calls `onClose` |

Delete flow: the trash button opens an `AlertDialog`; confirming calls `onDelete` and closes the dialog. Errors are surfaced as sonner toasts, never inline HTML.

---

## `components/CardView.tsx`

**Exports:** named `CardView`, default `CardView`. Props: `{ feeds: { title, url, description? }[]; onProgress?(loaded, total) }`.

### `FeedLoader` (internal)

Renders `null`. Calls `useFeed`, tags each item with `feedTitle`, pushes tagged items into the search index, and reports `(url, items, loading)` upward. One instance per feed keeps hook order stable across feed add/remove.

### `timeAgo(dateString?)` (internal)

`"Nm ago"` under an hour (minimum 1), `"Nh ago"` under a day, otherwise `"MMM d"`. Empty string for missing/invalid dates.

### `NewsCard` (internal)

| Member | Purpose |
| --- | --- |
| `ref` + `visible` | `IntersectionObserver` with `rootMargin: "300px"` flips `visible` once and disconnects |
| `needsLookup` | `true` when the item has no inline image |
| `ogImage` | `useOgImage(item.link, visible && needsLookup)` — lookup only for visible, image-less cards |
| `imageFailed` | Set by `onError`, permanently falls back to the text layout |
| `safeLink` | `createSafeLink(item.link, item.title)` |
| `initial` | First letter of feed title/source for the avatar bubble |

Card body: avatar + source, three-line title, relative age, snippet when no image; image (when available) is `loading="lazy"`, `referrerPolicy="no-referrer"`, fixed height, cover fit. Safe links wrap the whole card in a new-tab anchor.

### `CardView`

| Member | Purpose |
| --- | --- |
| `store` | `Record<url, { items, loading }>` |
| `handleItems` | `useCallback` that skips no-op updates by comparing loading flag, item count, and each item's `link`/`imageUrl` |
| `allItems` | `useMemo`: flatten → dedupe on `link::title` → sort by `pubDate` descending (invalid dates treated as 0) |
| `isLoading` / `loadedCount` | Derived per feed from `store` |
| progress effect | Calls `onProgress(loadedCount, feeds.length)` |

Render: invisible loaders, then either 10 skeleton cards (loading with nothing yet) or the responsive grid (`data-testid="card-view-grid"`, 1→5 columns).

---

## `components/TickerTape.tsx`

**Default export:** `TickerTape`. Props: `{ onLoadComplete?: () => void }`.

| Member | Purpose |
| --- | --- |
| `FeedLoader` (internal) | One per feed; reports `{ items, loading, title }` per URL |
| `TickerEntry` (internal type) | `{ title, source, link, pubDate? }` |
| `feeds` | `useFeedConfigs()` |
| `store` | Per-URL feed state |
| `handleUpdate` | Memoised setter that ignores updates identical in loading flag, title, item count and item links |
| `isAnyFeedLoading` | True while any feed lacks state or is loading |
| `hasCalledOnLoad` | Ref guaranteeing `onLoadComplete` fires exactly once |
| `recentFeedItems` | Items with a valid `pubDate` after `subHours(new Date(), 24)` |
| `watchlistMatches` | `getAllWatchlistMatches()`, source suffixed `(Watchlist)`, no age filter |
| `tickerItems` | Concatenation deduped on `link::title` |

Renders nothing until all feeds finish loading (prevents layout shift). Output is a full-width yellow band of black text scrolling via CSS animation, paused on hover; each entry is a sanitised, safe-linked new-tab anchor.

---

## `components/Watchlist.tsx`

**Default export:** `Watchlist`, created with `React.forwardRef<{ updateCounts: () => void }, WatchlistProps>`. Props: `{ onKeywordClick?(keyword) }`.

| Member | Purpose |
| --- | --- |
| `watchlist` | Keyword array, hydrated from `localStorage` on mount |
| `newKeyword` | Popover input value |
| `watchlistWithCounts` | `{ keyword, count }[]` for rendering badges |
| `isPopoverOpen` | Add-keyword popover state |
| `isMinimized` | Initialised from `watchlist-minimized`, persisted on change |
| persistence effects | Write `watchlist` and `watchlist-minimized` on change |
| `updateCounts()` | `useCallback` computing `getWatchlistMatches(keyword).length` per keyword |
| counts effect | Runs `updateCounts` immediately and every 30 s (interval cleared on unmount) |
| `useImperativeHandle` | Exposes `updateCounts` to `Index` |
| `addKeyword()` | Trims and lower-cases; ignores empty; rejects duplicates with an error toast; otherwise appends, clears input, closes popover |

Also supports removing individual keywords, clicking a keyword to trigger `onKeywordClick`, and collapsing to a compact "Watchlist" button.

---

## `components/SearchBar.tsx`

**Exports:** named `SearchBar`, default `SearchBar`. Props: `{ className?, searchQuery?, onSearchQueryChange? }`.

| Member | Purpose |
| --- | --- |
| `query`, `results`, `isOpen` | Input value, `SearchResult[]`, dropdown visibility |
| sync effect | When the external `searchQuery` changes, mirrors it locally and runs a search if non-empty (this is how watchlist clicks search) |
| `handleSearch(searchTerm?)` | Trims; empty clears results and closes; otherwise `searchItems(term)` and opens the dropdown |
| `handleKeyDown(e)` | Enter runs the search |
| `resetSearch()` | Clears local state and notifies the parent with `""` so re-selecting the same keyword searches again |

Results render title, source, date and snippet, each as a new-tab anchor with an external-link icon; a no-match state and a click-away overlay (controls kept above it with `z-40`) are included.

---

## `components/SkeletonNews.tsx`

**Exports:** named + default `SkeletonNews`. Props `{ count?: number }` (default 5). Renders `count` groups of three pulsing bars at descending widths.

## `components/SecurityWarning.tsx`

**Default export:** `SecurityWarning`. Props `{ message, type?: 'warning' | 'danger', className? }`. Wraps `Alert` with a shield (warning) or triangle (danger) icon and matching colour treatment. Reusable inline notice component.
