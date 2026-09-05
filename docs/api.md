
# API Reference

Two surfaces are documented here: the HTTP contracts of the edge functions, and the internal TypeScript API the UI consumes.

---

## 1. Edge function: `fetch-rss`

Server-side RSS/Atom fetcher with SSRF protection and fallback providers.

- **Invocation:** `supabase.functions.invoke('fetch-rss', { body: { url } })` (HTTP `POST`, JSON).
- **`OPTIONS`** returns `ok` with CORS headers.
- **Auth:** none required.

### Request

```json
{ "url": "https://www.bleepingcomputer.com/feed/" }
```

| Field | Type | Rules |
| --- | --- | --- |
| `url` | `string` | Required, ≤2048 chars, `http:`/`https:` only, host must pass the SSRF denylist |

### Responses

| Status | Body | Meaning |
| --- | --- | --- |
| 200 | `{ "content": "<xml…>" }` | Direct fetch succeeded |
| 200 | `{ "content": "<xml…>", "viaProxy": true }` | Served through a raw text proxy |
| 200 | `{ "content": "<xml…>", "viaMirror": true }` | XML rebuilt from the JSON mirror |
| 200 | `{ "error": "…", "upstreamUnavailable": true }` | Every source failed — client should fall back to cache |
| 400 | `{ "error": "Missing or invalid url parameter" }` | Absent, non-string, or oversized `url` |
| 400 | `{ "error": "Invalid URL format" }` | Unparseable URL |
| 400 | `{ "error": "Only HTTP/HTTPS URLs are allowed" }` | Blocked scheme |
| 400 | `{ "error": "URL host is not allowed" }` | Loopback/private/reserved host |
| 500 | `{ "error": "…" }` | Unexpected internal failure |

`upstreamUnavailable` is deliberately returned with a 200: the Supabase SDK turns non-2xx into a thrown error, which would break graceful cache fallback.

### Fetch strategy

1. **Direct**: `redirect: 'manual'`, 4500 ms timeout, browser-like `User-Agent`/`Accept` headers. Up to 5 redirect hops, each hop revalidated; a disallowed target throws `Redirect target is not allowed`, more hops throws `Too many redirects`.
2. On timeout/abort or a non-2xx status, run **concurrently** (5500 ms each):
   - `fetchViaRawProxy` — races `api.allorigins.win/raw`, `corsproxy.io`, `r.jina.ai`; accepts only payloads matching `<rss|<feed|<rdf:RDF`.
   - `fetchFromMirror` — `api.rss2json.com` (`count=50`), rebuilt into RSS 2.0 XML with XML-escaped title/link/pubDate/`dc:creator`/description (tags stripped, 500-char cap) and an `<enclosure>` for thumbnails.
3. Raw proxy result wins over mirror result when both succeed.

### Errors surfaced by name

Timeout/abort at the top level yields `Upstream feed timed out`; other throws yield the error message.

---

## 2. Edge function: `fetch-og-image`

Resolves Open Graph preview images for article URLs, in batches.

- **Invocation:** `supabase.functions.invoke('fetch-og-image', { body: { urls } })`.

### Request

```json
{ "urls": ["https://example.com/article-1", "https://example.com/article-2"] }
```

Non-string, empty, or >2048-char entries are dropped before processing.

### Response

```json
{ "images": { "https://example.com/article-1": "https://cdn.example.com/hero.jpg",
              "https://example.com/article-2": null } }
```

`null` means no usable image was found (blocked host, fetch failure, non-HTML response, or no matching meta tag).

### Extraction order

`og:image` → `og:image:secure_url` → `twitter:image` (property or name attribute, either attribute order), resolved against the page URL and re-validated for safety.

### Shared protections

Both functions use the same `isBlockedIp` / `isHostnameSafe` / `validateUrl` / `fetchNoRedirect` primitives. See [security.md](./security.md).

---

## 3. Client data-access API

### `src/services/rssService.ts`

| Export | Signature | Notes |
| --- | --- | --- |
| `fetchRssFeed` | `(feedUrl: string) => Promise<RssItem[]>` | Invokes `fetch-rss`, parses with `DOMParser`, detects RSS vs Atom, sanitises, extracts images, dedupes on `link::title`. Throws on edge error, payload error, empty content, or XML parse error. |
| `useFeed` | `(feedUrl: string, title: string, description?: string) => RssFeed` | Two queries: `["rssFeedSnapshot", url]` (cache, `staleTime: Infinity`) and `["rssFeed", url]` (live, `staleTime` 5 min, `refetchInterval` 15 min incl. background, 1 retry after 2 s). Saves each success to IndexedDB and returns freshness metadata. |
| `defaultFeeds` | `{ title, url, description }[]` | Six built-in sources. |

### `src/services/feedCache.ts`

| Export | Signature | Notes |
| --- | --- | --- |
| `saveFeedCache` | `(feedUrl, items) => Promise<number>` | Stores ≤100 items, returns `fetchedAt`; never throws. |
| `readFeedCache` | `(feedUrl) => Promise<CachedFeed \| null>` | Returns `null` on any failure or malformed record. |
| `formatLastUpdated` | `(ts?) => string` | `"just now" \| "Nm ago" \| "Nh ago" \| "Nd ago"`. |
| `formatExactLastUpdated` | `(ts?) => string` | Locale date-time with timezone name, `"Unknown"` when absent. |

### `src/services/feedConfigStore.ts`

`getFeeds()`, `setFeeds(next)`, `subscribeFeeds(listener) => unsubscribe`, `resetFeedStore()` (test helper), `useFeedConfigs()`, `normalizeFeedUrl(url)`.

### `src/services/searchService.ts`

`addToSearchIndex(items)`, `searchItems(query) => SearchResult[]`, `getSearchIndexSize()`, `clearSearchIndex()`.

### `src/services/watchlistService.ts`

`getWatchlist() => string[]`, `isWatchlistMatch(item)`, `getWatchlistMatches(keyword)`, `getAllWatchlistMatches()`, `updateWatchlistSearchIndex(items)`.

### `src/services/ogImageService.ts`

`useOgImage(link: string | undefined, enabled: boolean) => string | null` — returns a cached image immediately, otherwise queues a lookup (200 ms debounce, batches of 10, 7-day TTL) and re-renders on arrival.

### `src/utils/security.ts`

`isUrlSafe(url)`, `isPrivateHost(hostname)`, `validateFeedUrl(url) => { isValid, error? }`, `decodeHtmlEntities(text)`, `sanitizeText(text)`, `createSafeLink(url, text) => { href, text, isSafe }`.

### `src/utils/csp.ts`

`recommendedCSP`, `cspToString(csp)`, `securityHeaders`.
