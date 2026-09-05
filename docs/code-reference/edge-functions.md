# Edge Functions Reference

Deno functions deployed with the project. Both are public and stateless. HTTP contracts are in [../api.md](../api.md); this page documents the implementation.

---

## `supabase/functions/fetch-rss/index.ts`

Imports `corsHeaders` from `npm:@supabase/supabase-js@2/cors`.

Constants: `DIRECT_TIMEOUT_MS = 4500`, `FALLBACK_TIMEOUT_MS = 5500`. Both are chosen so the whole invocation stays inside the edge runtime deadline even when fallbacks run.

### `isBlockedIp(ip: string): boolean`

Literal-address denylist.

- IPv6: blocks `::1` and `::`; unwraps `::ffff:a.b.c.d` and re-checks as IPv4; blocks `fc`/`fd` (unique-local) and `fe8`–`feb` (link-local) prefixes; **returns `true` for any other IPv6** (conservative default).
- IPv4: blocks malformed input (wrong octet count, `NaN`, out of 0–255), `0.0.0.0/8`, `10.0.0.0/8`, `127.0.0.0/8`, `169.254.0.0/16` (incl. cloud metadata), `172.16.0.0/12`, `192.168.0.0/16`, `100.64.0.0/10` (CGNAT), and everything from `224.0.0.0` up (multicast/reserved).

### `isHostnameSafe(hostname: string): boolean`

Lower-cases and strips IPv6 brackets. Rejects empty, `localhost`, `*.localhost`, `*.internal`, `*.local`. IP literals are delegated to `isBlockedIp`; other hostnames are accepted because DNS resolution is unavailable in the runtime (documented residual risk in [../security.md](../security.md)).

### `validateUrl(raw: string)`

Returns `{ ok: true, url }` or `{ ok: false, error, status }`. Checks parseability (400 `Invalid URL format`), scheme in `http:`/`https:` (400 `Only HTTP/HTTPS URLs are allowed`), and `isHostnameSafe` (400 `URL host is not allowed`).

### `fetchNoRedirect(url: string): Promise<Response>`

Manual redirect loop, up to 5 hops. Each request uses `redirect: 'manual'`, `AbortSignal.timeout(DIRECT_TIMEOUT_MS)` and browser-like `Accept`, `Accept-Language`, `User-Agent` headers (many publishers reject default agents). On a 3xx it resolves `Location` against the current URL, revalidates it, and throws `Redirect target is not allowed` if disallowed; a missing `Location` returns the response as-is. Exhausting the loop throws `Too many redirects`.

### `escapeXml(value: string): string`

Escapes `&`, `<`, `>`, `"` for the mirror-to-XML rebuild.

### `RAW_PROXIES` / `fetchViaRawProxy(feedUrl)`

Three builders — `api.allorigins.win/raw`, `corsproxy.io`, `r.jina.ai` — are attempted **concurrently** via `Promise.all`, each with a 5.5 s timeout. A result counts only if the body matches `<rss`, `<feed`, or `<rdf:RDF`. Distinct log lines mark non-OK status, non-XML payloads, and thrown errors. Returns the first successful body or `null`.

### `fetchFromMirror(feedUrl)`

Calls `api.rss2json.com/v1/api.json?rss_url=…&count=50`. Requires `status === "ok"` and a non-empty `items` array. Rebuilds RSS 2.0 XML with the `dc` namespace: escaped `title`, `link`, `pubDate`, `dc:creator` (from `author`), `description` (tags stripped, 500-char cap), and an `<enclosure type="image/jpeg">` when a thumbnail exists. Returns `null` (with a log line) on any failure.

### `Deno.serve` handler

1. `OPTIONS` → `ok` with CORS headers.
2. Parse `{ url }`; reject missing/non-string/oversized (>2048) with 400.
3. `validateUrl`; propagate its status and message.
4. One direct `fetchNoRedirect` attempt. A `TimeoutError`/`AbortError` sets `directFailed`; other errors bubble to the catch block. A non-OK response also sets `directFailed`.
5. When `directFailed`, run `fetchViaRawProxy` and `fetchFromMirror` concurrently. Raw XML wins over the rebuilt mirror XML (`viaProxy` / `viaMirror` flags in the response). If both fail, return **200** with `{ error, upstreamUnavailable: true }` so the SDK does not raise and the client can use its cached snapshot.
6. Otherwise return `{ content: await response.text() }`.
7. Catch block: timeouts/aborts report `Upstream feed timed out`; anything else reports the error message.

---

## `supabase/functions/fetch-og-image/index.ts`

Shares `isBlockedIp`, `isHostnameSafe`, and a manual-redirect fetch with `fetch-rss`.

| Function | Signature | Behaviour |
| --- | --- | --- |
| `isBlockedIp` | `(ip) => boolean` | Same denylist as above |
| `isHostnameSafe` | `(hostname) => boolean` | Same name rules; IP literals delegated |
| `validateUrl` | `(raw) => URL \| null` | `null` for unparseable URLs, non-HTTP(S) schemes, or unsafe hosts |
| `fetchNoRedirect` | `(url) => Promise<Response>` | Manual redirect loop with per-hop revalidation and an abort timeout |
| `extractOgImage` | `(html, pageUrl) => string \| null` | Scans for `og:image`, then `og:image:secure_url`, then `twitter:image`, tolerating either attribute order and `property`/`name`; resolves relative URLs against `pageUrl` and revalidates the result |
| `resolveOne` | `(raw) => Promise<string \| null>` | Validates the article URL, fetches the HTML, and extracts an image; returns `null` on any failure so one bad article never fails the batch |
| `Deno.serve` handler | | Handles CORS preflight, reads `{ urls }`, filters to non-empty strings ≤2048 chars, resolves them all with `Promise.all`, and returns `{ images: Record<url, string \| null> }` |
