# Security

The app ingests untrusted third-party content (RSS/Atom XML and remote HTML) and lets users supply arbitrary feed URLs. Those are the two trust boundaries that shape every control below.

## 1. Threat model

| Threat | Vector | Control |
| --- | --- | --- |
| Stored/reflected XSS | Feed titles, descriptions, author names, `content:encoded` | `sanitizeText` strips tags, `javascript:` and `on*=` handlers, decodes entities, then re-strips. No `innerHTML`/`dangerouslySetInnerHTML` anywhere. |
| Malicious links | `<link>` values with `javascript:`, `data:`, `file:`, extension schemes | `isUrlSafe` + `createSafeLink`; unsafe links become `#` and render as plain text |
| Tab-nabbing | `target="_blank"` anchors | Every external anchor sets `rel="noopener noreferrer"` |
| SSRF via user-supplied feed URL | `fetch-rss` / `fetch-og-image` | Scheme allowlist, hostname and literal-IP denylist, manual redirect handling with per-hop revalidation |
| Cloud metadata access | `http://169.254.169.254/…` | `169.254.0.0/16` blocked in both the client validator and the edge functions |
| Internal network scanning | `http://10.x`, `192.168.x`, `.internal`, `localhost` | Blocked before any fetch |
| Referrer leakage to image hosts | Card images | `referrerPolicy="no-referrer"` on `<img>` |
| Resource exhaustion / DoS of the function | Oversized URLs, giant batches, slow upstreams | 2048-char URL cap, batch caps, 4.5 s / 5.5 s abort timeouts, max 5 redirects |
| Storage exhaustion | Unbounded caches | 100 items per feed snapshot, 5000-item search index, 500-entry og:image cache |

## 2. SSRF denylist (edge functions)

Blocked hostnames: empty, `localhost`, `*.localhost`, `*.internal`, `*.local`.

Blocked literal addresses:

| Range | Reason |
| --- | --- |
| `0.0.0.0/8` | "this network" |
| `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16` | RFC1918 private |
| `127.0.0.0/8` | Loopback |
| `169.254.0.0/16` | Link-local, includes cloud metadata |
| `100.64.0.0/10` | CGNAT |
| `224.0.0.0/4` and above | Multicast/reserved |
| `::1`, `::`, `fc00::/7`, `fe80::/10` | IPv6 loopback, unique-local, link-local |
| Any other IPv6 literal | Blocked conservatively |
| Malformed IPv4 (wrong octet count or out-of-range) | Blocked |
| `::ffff:a.b.c.d` | Unwrapped, then checked as IPv4 |

DNS resolution is not available in the edge runtime, so non-literal hostnames rely on the name-based rules plus the scheme allowlist. This is a documented residual risk: a public DNS record pointing at a private address cannot be detected before the fetch.

Redirects are followed manually (`redirect: 'manual'`, max 5 hops) and every `Location` target is revalidated, so a public URL cannot redirect into private space.

## 3. Client-side validation

`validateFeedUrl` rejects empty input, unsafe schemes, hostnames shorter than 3 characters, and loopback/private **literal IPs**. `isPrivateHost` deliberately only treats numeric literals as private, so legitimate domains such as `10minutemail.com` are not misclassified. Client validation is a UX guard; the edge function repeats every check server-side.

## 4. Sanitisation pipeline

```text
raw feed text
  → strip HTML tags
  → strip "javascript:" occurrences
  → strip on*= event handlers
  → decode numeric + common named HTML entities (no innerHTML)
  → strip tags again (in case decoding revealed markup)
  → collapse whitespace, trim
```

Entity decoding is done with an explicit table plus code-point parsing, bounded to valid Unicode range — never by assigning to a DOM element.

## 5. Recommended response headers

`src/utils/csp.ts` centralises the values the hosting layer should send:

| Header | Value |
| --- | --- |
| `Content-Security-Policy` | `default-src 'self'`; `script-src 'self' 'unsafe-inline' https://cdn.gpteng.co`; `style-src 'self' 'unsafe-inline'`; `img-src 'self' data: https:`; `frame-src 'none'`; `object-src 'none'`; `base-uri 'self'`; `form-action 'self'`; `upgrade-insecure-requests` |
| `X-Frame-Options` | `DENY` |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | `geolocation=(), microphone=(), camera=()` |

Note: the module's `connect-src` still lists a legacy proxy origin from the pre-edge-function design. When these headers are applied for real, `connect-src` must instead allow the app origin plus the Lovable Cloud functions origin; `img-src https:` is required for remote article thumbnails.

## 6. Data handling and privacy

- No accounts, no personal data collected, no analytics.
- Everything the user creates (feeds, layout, watchlist) stays in their browser; clearing site data is a complete reset.
- Only the publishable anon key reaches the client; no service-role key is used or needed.
- Article requests are made by the edge function, so publishers see the function's IP rather than the analyst's.

## 7. Residual risks

1. DNS-rebinding style SSRF against hostname (non-literal) targets, as noted above.
2. Third-party fallback proxies (`allorigins`, `corsproxy.io`, `r.jina.ai`, `rss2json`) see the feed URLs they are asked to fetch and could return manipulated XML; sanitisation limits the impact to content spoofing, not code execution.
3. `'unsafe-inline'` in `script-src`/`style-src` weakens the CSP; it is required by the current Tailwind/tagger setup.
