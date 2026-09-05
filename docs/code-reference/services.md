# Services Reference

All paths relative to `src/services/`.

---

## `rssService.ts`

### `fetchRssFeed(feedUrl: string): Promise<RssItem[]>`

Server-side fetch + parse pipeline.

1. `supabase.functions.invoke('fetch-rss', { body: { url: feedUrl } })`.
2. Throws `Edge function error: <message>` on transport error, the payload's `error` when present, or `Empty response from edge function` when `content` is missing.
3. `new DOMParser().parseFromString(content, "text/xml")`; a `parsererror` node throws `Failed to parse XML content`.
4. Feed type detection: `<item>` nodes → RSS, `<entry>` nodes with no items → Atom.
5. `source` is `new URL(feedUrl).hostname`.
6. Per node, extracts raw title, link, date, creator, snippet and body HTML:
   - RSS: `title`, `link`, `pubDate`, `dc:creator`/`creator`, `description`, plus `content:encoded` for image scanning.
   - Atom: `title`, `extractAtomLink`, `updated` ?? `published`, `author > name`, `summary` ?? `content`.
7. Sanitises text with `sanitizeText`, checks the link with `isUrlSafe` (unsafe → `"#"`, `isLinkSafe: false`), and resolves `imageUrl` with `extractImage`.
8. Dedupes on `link::title`, keeping the first occurrence, and logs the count and feed type.

Internal helpers:

| Helper | Signature | Behaviour |
| --- | --- | --- |
| `extractAtomLink` | `(entry: Element) => string` | Prefers `rel="alternate"` or a rel-less `<link>`, else the first one; returns `href` or text content |
| `extractImage` | `(node: Element, html: string) => string \| undefined` | Tries `enclosure[type^='image']`, `media:content`/`media:thumbnail`, `image > url`, then the first `<img src>` in the body HTML; each candidate must pass `isUrlSafe` |

### `useFeed(feedUrl, title, description?): RssFeed`

Warns in the console when `validateFeedUrl` fails, then runs two queries:

| Query key | Purpose | Options |
| --- | --- | --- |
| `["rssFeedSnapshot", feedUrl]` | Read the IndexedDB snapshot | `staleTime: Infinity`, `gcTime: Infinity`, `retry: false` |
| `["rssFeed", feedUrl]` | Live fetch + `saveFeedCache` | `staleTime` 5 min, `refetchInterval` 15 min, `refetchIntervalInBackground: true`, `retry: 1`, `retryDelay: 2000`, `meta.onError` → failure toast |

`usingCache = !data && cached?.items.length > 0`. Returns live items when available, else cached items, else `[]`, together with `loading` (loading and not showing cache), `error` (live failed, cache query settled, nothing cached), `lastUpdated`, `isStale`, `fetchFailed`, and a `refetch` wrapper.

### `defaultFeeds`

Bleeping Computer, Krebs on Security, The Hacker News, CISA Advisories, Dark Reading, Qualys Threat Protection — each `{ title, url, description }`.

---

## `feedCache.ts`

Constants: `PREFIX = "feed-cache:"`, `MAX_ITEMS = 100`, `DB_NAME = "threat-intel-feed-cache"`, `DB_VERSION = 1`, `STORE_NAME = "feed-snapshots"`, `MIGRATION_KEY = "feed-cache-indexeddb-migrated"`.

| Member | Signature | Behaviour |
| --- | --- | --- |
| `CachedFeed` | interface | `{ items: RssItem[]; fetchedAt: number }` |
| `keyFor` (internal) | `(feedUrl) => string` | `feed-cache:` + trimmed, lower-cased URL |
| `openDatabase` (internal) | `() => Promise<IDBDatabase>` | Memoised open; creates the store on upgrade; rejects when IndexedDB is absent, on error, or when blocked; clears the memo on failure so a retry can succeed |
| `putRecord` (internal) | `(record) => Promise<void>` | Single `readwrite` transaction, rejects on error/abort |
| `migrateLegacyCache` (internal) | `() => Promise<void>` | Once per browser: copies `feed-cache:*` localStorage snapshots into IndexedDB (validating shape, capping items), deletes the originals, sets the migration flag. Memoised; per-key failures are warned and skipped |
| `saveFeedCache` | `(feedUrl, items) => Promise<number>` | Migrates, stores ≤100 items with `fetchedAt = Date.now()`, returns the timestamp even if the write fails (warn only) |
| `readFeedCache` | `(feedUrl) => Promise<CachedFeed \| null>` | Migrates, reads by key, validates the record shape; `null` on any problem |
| `formatLastUpdated` | `(timestamp?) => string` | `""`, `"just now"` (<1 min), `"Nm ago"`, `"Nh ago"`, `"Nd ago"` |
| `formatExactLastUpdated` | `(timestamp?) => string` | `"Unknown"` or locale date-time with seconds and short timezone name |

Design note: IndexedDB replaced `localStorage` because six feeds × 100 items exceeded the ~5 MB quota.

---

## `feedConfigStore.ts`

A minimal external store shared by the Dashboard and TickerTape.

| Member | Signature | Behaviour |
| --- | --- | --- |
| `FeedConfig` | interface | `{ title, url, description?, isUserAdded? }` |
| `STORAGE_KEY` (internal) | `"dashboard-user-feeds"` | |
| `normalizeFeedUrl` | `(url) => string` | Trim, lower-case, strip trailing slashes — used for duplicate detection |
| `readUserFeeds` (internal) | `() => FeedConfig[]` | Parses storage defensively; keeps entries with string `url` and `title`; forces `isUserAdded: true`; `[]` on any error |
| `feeds` (module state) | `FeedConfig[]` | Copies of `defaultFeeds` followed by stored user feeds |
| `getFeeds` | `() => FeedConfig[]` | Snapshot getter for `useSyncExternalStore` |
| `setFeeds` | `(next) => void` | Replaces state, persists only `isUserAdded` entries (warn on failure), notifies subscribers |
| `subscribeFeeds` | `(listener) => () => void` | Adds/removes a listener |
| `resetFeedStore` | `() => void` | Test helper: rebuilds state from storage and emits |
| `useFeedConfigs` | `() => FeedConfig[]` | `React.useSyncExternalStore(subscribeFeeds, getFeeds, getFeeds)` |

---

## `searchService.ts`

In-memory index (no hosted search service). `MAX_INDEX_SIZE = 5000`.

| Member | Signature | Behaviour |
| --- | --- | --- |
| `identityOf` (internal) | `(item) => string` | `link::title` — the title matters because blocked links all collapse to `"#"` |
| `addToSearchIndex` | `(items: RssItem[]) => void` | Ignores empty input; skips items without a title and items already present; appends and keeps the newest 5000; mirrors the index into `watchlistService` |
| `getSearchIndexSize` | `() => number` | Current index length (tests, diagnostics) |
| `clearSearchIndex` | `() => void` | Empties the index and the watchlist mirror |
| `searchItems` | `(query: string) => SearchResult[]` | Empty query → `[]`; case-insensitive substring match on title or snippet; maps to `SearchResult` with `source = feedTitle ?? source ?? "Unknown"` |

---

## `watchlistService.ts`

Storage key `"watchlist"`. Holds its own copy of the search index, kept in sync by `searchService`.

| Member | Signature | Behaviour |
| --- | --- | --- |
| `getWatchlist` | `() => string[]` | Parses storage; returns only non-empty strings; `[]` on any error |
| `textOf` (internal) | `(item) => string` | Lower-cased `title + " " + contentSnippet` |
| `isWatchlistMatch` | `(item) => boolean` | True when any keyword appears in the item text |
| `getWatchlistMatches` | `(keyword) => RssItem[]` | Case-insensitive substring match over the index, deduped on `link::title`; `[]` for blank input |
| `getAllWatchlistMatches` | `() => RssItem[]` | All items matching any keyword, deduped; `[]` when the watchlist is empty |
| `updateWatchlistSearchIndex` | `(items) => void` | Replaces the mirrored index (defends against non-arrays) |

---

## `ogImageService.ts`

Lazily resolves preview images for feeds that omit media (e.g. Bleeping Computer).

Constants: `CACHE_KEY = "og-image-cache-v1"`, `TTL = 7 days`, `BATCH_SIZE = 10`, `DEBOUNCE = 200 ms`.

| Member | Signature | Behaviour |
| --- | --- | --- |
| `Entry` (internal type) | `{ img: string \| null; ts: number }` | |
| `cache` (module state) | `Record<string, Entry>` | Hydrated from `localStorage`, `{}` on parse failure |
| `persist` (internal) | `() => void` | Keeps the 500 newest entries and writes them back |
| `listeners` / `notify` (internal) | set of callbacks | Drives re-renders of subscribed cards |
| `getEntry` (internal) | `(url) => Entry \| undefined` | Returns the entry, dropping it when older than the TTL |
| `pending` / `inFlight` / `timer` (internal) | queues | Prevent duplicate and overlapping requests |
| `flush` (internal) | `async () => void` | Takes up to `BATCH_SIZE` pending URLs, invokes `fetch-og-image`, stores each result (`null` unless it passes `isUrlSafe`), persists, notifies; on throw stores `null` for the batch; always clears `inFlight` and re-schedules if the queue is non-empty |
| `schedule` (internal) | `() => void` | Starts a single 200 ms debounce timer |
| `request` (internal) | `(url) => void` | Enqueues unless cached, pending or in flight |
| `useOgImage` | `(link: string \| undefined, enabled: boolean) => string \| null` | Subscribes to cache notifications; requests a lookup only when `enabled` and the link is a real, safe URL (not `"#"`); returns the cached image or `null` |
