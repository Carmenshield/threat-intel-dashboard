# Operations

## 1. Prerequisites

Node 18+ (Node 20 recommended) and npm. No backend tooling is needed locally — the app talks to the deployed Lovable Cloud functions.

## 2. Commands

| Task | Command |
| --- | --- |
| Install | `npm install` |
| Dev server (port 8080) | `npm run dev` |
| Production build | `npm run build` |
| Development-mode build | `npm run build:dev` |
| Preview a build | `npm run preview` |
| Lint | `npm run lint` |
| Unit/component tests | `npx vitest run` (watch: `npx vitest`) |
| End-to-end tests | `npx playwright test` (first run: `npx playwright install`) |

`package.json` currently defines no `test` script; the test suites are invoked through `npx` as above.

## 3. Environment

`.env` is generated and holds the client-side values only:

| Variable | Purpose |
| --- | --- |
| `VITE_SUPABASE_URL` | Cloud project URL used by the generated client |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Publishable (anon) key |
| `VITE_SUPABASE_PROJECT_ID` | Project identifier |

Do not edit `.env`, `src/integrations/supabase/client.ts`, `previewAuthStorage.ts`, `types.ts`, or `supabase/config.toml` — all are generated.

## 4. Backend

- Functions live in `supabase/functions/fetch-rss` and `supabase/functions/fetch-og-image` and are deployed with the project; both are public (no JWT required) and stateless.
- There are no database migrations, tables, buckets or auth providers to configure.
- Function logs are the primary diagnostic for feed problems; each fallback path logs a distinct line (`raw proxy ok`, `raw proxy non-ok`, `raw proxy payload not xml`, `mirror non-ok`, `mirror bad payload`, `mirror fetch failed`).

## 5. Deployment

The app is published through Lovable; a build produces a static bundle plus the deployed functions. Because all state is client-side, deployments are stateless and safely rollback-able. If the hosting layer supports custom headers, apply the set in [security.md](./security.md#5-recommended-response-headers).

## 6. Troubleshooting

| Symptom | Likely cause | Action |
| --- | --- | --- |
| One widget shows `STALE CACHE — Feed unreachable` | Publisher blocked the datacenter IP or timed out, and all fallbacks failed | Click retry; check function logs for which provider failed. Cached stories keep showing. |
| Widget shows `Failed to load feed` with no timestamp | First-ever load failed, so there is no snapshot | Retry, then verify the feed URL in the widget's settings dialog |
| `Upstream feed timed out` | Direct fetch and both fallbacks exceeded their budgets | Usually transient; persistent cases mean the publisher blocks proxies too |
| Progress counter never completes | A feed URL is invalid or permanently failing | Check the browser console for the feed URL and either fix or delete the widget |
| Empty card view but populated widgets | Items had no parseable dates or all lookups failed | Reload; confirm items exist in feed view |
| Layout looks scrambled after many edits | Corrupt persisted layout | Clear `dashboard-layouts` in site data and reload |
| Everything resets unexpectedly | Browser cleared site data, or private-mode session | Expected — all state is local to the browser |
| Images missing on cards | Article has no `og:image`, host blocked it, or lookup failed | Expected fallback: the card shows a text snippet instead |

## 7. Storage reset cheat sheet

| Goal | Remove |
| --- | --- |
| Reset custom feeds | `dashboard-user-feeds` |
| Reset widget arrangement | `dashboard-layouts` |
| Reset view preference | `dashboard-view-mode` |
| Reset watchlist | `watchlist`, `watchlist-minimized` |
| Reset image lookups | `og-image-cache-v1` |
| Reset cached stories | IndexedDB database `threat-intel-feed-cache` |
