# Utilities, Hooks, Types, Integrations and Config

---

## 1. `src/utils/security.ts`

| Export | Signature | Behaviour |
| --- | --- | --- |
| `isUrlSafe` | `(url: string) => boolean` | Rejects non-strings and empty input; blocks `javascript:`, `data:`, `vbscript:`, `file:`, `about:`, `chrome:`, `chrome-extension:`, `moz-extension:` prefixes; then requires a parseable URL whose protocol is `http:` or `https:` |
| `isPrivateHost` | `(hostname: string) => boolean` | Strips IPv6 brackets; `true` for empty, `localhost`, `*.localhost`, `::1`, `0.0.0.0`. Only **literal IPv4** is inspected further, so domains like `10minutemail.com` are not misclassified. Blocks `127.*`, `10.*`, `0.*`, `192.168.*`, `172.16–31.*`, `169.254.*`, and out-of-range octets |
| `validateFeedUrl` | `(url: string) => { isValid: boolean; error?: string }` | Errors: `URL is required`, `URL cannot be empty`, `URL contains unsafe protocol or format`, `Invalid hostname in URL` (hostname shorter than 3 chars), `Private/local URLs are not allowed`, `Invalid URL format` |
| `NAMED_ENTITIES` (internal) | table | `amp lt gt quot apos nbsp hellip mdash ndash rsquo lsquo rdquo ldquo` |
| `decodeHtmlEntities` | `(text: string) => string` | Decodes decimal and hex numeric references (bounded to valid code points, invalid ones left intact) and the named table above — without touching the DOM |
| `sanitizeText` | `(text: string) => string` | Strips tags, `javascript:` occurrences and `on*=` handlers; decodes entities; strips tags again in case decoding revealed markup; collapses whitespace and trims. `""` for non-strings |
| `createSafeLink` | `(url: string, text: string) => { href, text, isSafe }` | Sanitises the text; unsafe URLs return `href: "#"` and `isSafe: false` |

## 2. `src/utils/csp.ts`

| Export | Type | Notes |
| --- | --- | --- |
| `recommendedCSP` | `Record<string, string>` | Directive map (see [../security.md](../security.md#5-recommended-response-headers)) |
| `cspToString` | `(csp) => string` | Joins directives with `; ` |
| `securityHeaders` | object | CSP plus `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` |

The module logs the recommended headers on import as a developer reminder; it does not apply them. Its `connect-src` entry is a leftover from the pre-edge-function design and needs updating before real use.

## 3. Hooks (`src/hooks/`)

| File | Export | Behaviour |
| --- | --- | --- |
| `use-mobile.tsx` | `useIsMobile()` | Tracks a 768px `matchMedia` query and returns a boolean; generated shadcn helper |
| `use-toast.ts` | `useToast()`, `toast()` | Generated shadcn toast store: reducer over `ADD_TOAST` / `UPDATE_TOAST` / `DISMISS_TOAST` / `REMOVE_TOAST`, limit 1, with a removal delay queue |

Application code mostly uses the sonner `toast` re-exported from `@/components/ui/sonner`.

## 4. Types (`src/types/index.ts`)

`RssItem`, `RssFeed`, `FeedWidgetProps`, `SearchResult` — field-by-field descriptions in [../data-model.md](../data-model.md#1-core-types-srctypesindexts).

## 5. Design system (`src/components/ui/`)

Generated shadcn/ui wrappers over Radix primitives, styled with `class-variance-authority` and the `cn` helper. They are not modified by application logic and are documented as a group.

Used in this app: `alert`, `alert-dialog`, `badge`, `button`, `card`, `dialog`, `input`, `label`, `popover`, `skeleton`, `sonner`, `toast`, `toaster`, `toggle`, `tooltip`. The remaining primitives ship with the template and are unused.

Supporting files:

| File | Purpose |
| --- | --- |
| `src/lib/utils.ts` | `cn(...inputs)` — `clsx` + `tailwind-merge` class composition |
| `src/index.css` | Tailwind layers and CSS custom properties for the dark theme |
| `tailwind.config.ts` | Theme extension, including the `cyber` palette (`cyber-background`, `cyber-card`, `cyber-accent`, `cyber-highlight`) used throughout the widgets |
| `src/App.css` | Residual template styles |
| `components.json` | shadcn generator configuration |

## 6. Integrations (`src/integrations/supabase/`) — generated, do not edit

| File | Purpose |
| --- | --- |
| `client.ts` | Creates the typed client from `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` with brokered preview storage, `persistSession` and `autoRefreshToken`. Import as `import { supabase } from "@/integrations/supabase/client"` |
| `previewAuthStorage.ts` | Storage adapter used by the preview environment |
| `types.ts` | Generated `Database` types; the project defines no tables |

## 7. Build and test configuration

| File | Purpose |
| --- | --- |
| `index.html` | Document shell: `#root`, title and meta description, social tags |
| `vite.config.ts` | React SWC plugin, dev server on port 8080, `@` → `src` alias, lovable-tagger in development |
| `vitest.config.ts` | `jsdom` environment, globals, `src/test/setup.ts`, same `@` alias |
| `playwright.config.ts` | E2E project config and dev-server base URL |
| `src/test/setup.ts` | Registers jest-dom matchers, installs `fake-indexeddb`, resets browser storage between tests |
| `eslint.config.js` | Flat config with TypeScript, React Hooks and React Refresh rules |
| `postcss.config.js` | Tailwind + autoprefixer |
| `tsconfig.json` / `tsconfig.app.json` / `tsconfig.node.json` | Project references; `strictNullChecks` and `noImplicitAny` are relaxed |
| `supabase/config.toml` | Generated project binding |
