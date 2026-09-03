# Data Model

There is no server-side database. All state is either in memory or in browser storage.

## 1. Core types (`src/types/index.ts`)

### `RssItem`

| Field | Type | Notes |
| --- | --- | --- |
| `title` | `string` | Sanitised plain text |
| `link` | `string` | Original URL, or `"#"` when the URL failed safety checks |
| `pubDate` | `string?` | Raw publication string from the feed (`pubDate`, `updated` or `published`) |
| `content` | `string?` | Reserved; not populated by the current parser |
| `contentSnippet` | `string?` | Sanitised description/summary |
| `creator` | `string?` | Sanitised `dc:creator` / `author > name` |
| `isoDate` | `string?` | Reserved |
| `categories` | `string[]?` | Reserved |
| `guid` | `string?` | Reserved |
| `source` | `string?` | Feed hostname derived from the feed URL |
| `isLinkSafe` | `boolean?` | Result of `isUrlSafe(link)` at parse time |
| `imageUrl` | `string?` | Inline image from `enclosure`, `media:content`, `media:thumbnail`, `image > url`, or the first `<img src>` in the body |
| `feedTitle` | `string?` | Display name of the owning feed; set by card view when indexing |

### `RssFeed` (return shape of `useFeed`)

| Field | Type | Notes |
| --- | --- | --- |
| `items` | `RssItem[]` | Live items, else cached items, else `[]` |
| `feedUrl`, `title`, `description` | `string` / `string?` | Echoed inputs |
| `link` | `string?` | Reserved |
| `loading` | `boolean` | True only when loading *and* no cache is being shown |
| `error` | `boolean` | True when the live fetch failed and no cache is available |
| `refetch` | `() => void` | Manual retry |
| `lastUpdated` | `number?` | Epoch ms of the snapshot being shown |
| `isStale` | `boolean` | True while the displayed items come from cache |
| `fetchFailed` | `boolean` | True when the most recent live fetch errored, even if cache is shown |

### `FeedWidgetProps`

`feedUrl`, `title`, `description?`, `limit?` (default 10), `onConfigChange?`, `onDelete?`, `onLoadingChange?`.

### `SearchResult`

`title`, `link`, `pubDate?`, `contentSnippet?`, `source` (feed title, else hostname, else `"Unknown"`).

### `FeedConfig` (`src/services/feedConfigStore.ts`)

`title: string`, `url: string`, `description?: string`, `isUserAdded?: boolean`. Only entries with `isUserAdded: true` are persisted.

### `CachedFeed` (`src/services/feedCache.ts`)

`items: RssItem[]` (max 100), `fetchedAt: number`. The stored record adds `key: string`.

## 2. `localStorage` keys

| Key | Written by | Shape | Purpose |
| --- | --- | --- | --- |
| `dashboard-user-feeds` | `feedConfigStore.setFeeds` | `FeedConfig[]` (user-added only) | Custom feeds survive reloads |
| `dashboard-layouts` | `Dashboard` effect | `{ lg: Layout[], md: Layout[], sm: Layout[] }` | Widget positions/sizes per breakpoint |
| `dashboard-view-mode` | `Dashboard` effect | `"feed" \| "card"` | Selected rendering mode |
| `watchlist` | `Watchlist` effect | `string[]` (lower-cased keywords) | Tracked keywords |
| `watchlist-minimized` | `Watchlist` effect | `"true" \| "false"` | Collapsed state of the widget |
| `og-image-cache-v1` | `ogImageService.persist` | `Record<url, { img: string \| null, ts: number }>`, trimmed to 500 newest | og:image lookups, 7-day TTL |
| `feed-cache-indexeddb-migrated` | `feedCache.migrateLegacyCache` | `"true"` | One-shot migration flag |
| `feed-cache:<url>` | *legacy only* | `CachedFeed` | Pre-IndexedDB snapshots; migrated then deleted |

A `Layout` entry is react-grid-layout's `{ i, x, y, w, h, minW, minH }`, where `i` is `feed-<index>`.

## 3. IndexedDB

| Property | Value |
| --- | --- |
| Database | `threat-intel-feed-cache` |
| Version | `1` |
| Object store | `feed-snapshots`, `keyPath: "key"` |
| Key format | `feed-cache:<trimmed lower-cased feed url>` |
| Record | `{ key, items: RssItem[] (≤100), fetchedAt: number }` |

The database handle is opened once and memoised; failures are swallowed with a console warning so the UI still renders live data.

## 4. In-memory stores

| Store | Location | Contents | Lifetime |
| --- | --- | --- | --- |
| Feed list | `feedConfigStore` module scope | built-in + user feeds | Page session, mirrored to `localStorage` |
| Search index | `searchService` module scope | up to 5000 `RssItem` | Page session |
| Watchlist mirror | `watchlistService` module scope | copy of the search index | Page session |
| og:image cache | `ogImageService` module scope | url → `{ img, ts }` | Page session, mirrored to `localStorage` |
| Query cache | TanStack Query | `rssFeed:<url>`, `rssFeedSnapshot:<url>` | Page session |

## 5. Backend schema

No tables, no RLS policies, no storage buckets, no auth requirement. The Supabase client exists only to invoke edge functions; `src/integrations/supabase/types.ts` is the generated (essentially empty) schema type.
