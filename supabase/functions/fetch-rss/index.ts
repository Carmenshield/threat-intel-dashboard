import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors'

// Block private, loopback, link-local, and other reserved IP ranges to prevent SSRF
function isBlockedIp(ip: string): boolean {
  // IPv6 checks
  if (ip.includes(':')) {
    const lower = ip.toLowerCase()
    if (lower === '::1' || lower === '::') return true
    // IPv4-mapped IPv6 ::ffff:a.b.c.d
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)
    if (mapped) return isBlockedIp(mapped[1])
    // fc00::/7 unique local, fe80::/10 link-local
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true
    if (lower.startsWith('fe8') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) return true
    return true // be conservative: block unknown IPv6
  }

  const parts = ip.split('.').map(Number)
  if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) {
    return true
  }
  const [a, b] = parts
  if (a === 10) return true
  if (a === 127) return true // loopback
  if (a === 0) return true
  if (a === 169 && b === 254) return true // link-local + cloud metadata (169.254.169.254)
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 192 && b === 168) return true
  if (a === 100 && b >= 64 && b <= 127) return true // CGNAT
  if (a >= 224) return true // multicast + reserved
  return false
}

function isHostnameSafe(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (!h || h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.internal') || h.endsWith('.local')) {
    return false
  }
  // If it's a literal IP, check directly. DNS resolution isn't available in
  // the edge runtime, so for hostnames we rely on the denylist above.
  const isIpLiteral = /^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(':')
  if (isIpLiteral) {
    return !isBlockedIp(h)
  }
  return true
}

async function validateUrl(raw: string): Promise<{ ok: true; url: URL } | { ok: false; error: string; status: number }> {
  let parsed: URL
  try {
    parsed = new URL(raw)
  } catch {
    return { ok: false, error: 'Invalid URL format', status: 400 }
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return { ok: false, error: 'Only HTTP/HTTPS URLs are allowed', status: 400 }
  }
  if (!isHostnameSafe(parsed.hostname)) {
    return { ok: false, error: 'URL host is not allowed', status: 400 }
  }
  return { ok: true, url: parsed }
}

// Keep the complete request comfortably below the edge runtime deadline. The
// fallback providers run concurrently, so a dead provider cannot delay the
// next one by another full timeout.
const DIRECT_TIMEOUT_MS = 4500
const FALLBACK_TIMEOUT_MS = 5500

async function fetchNoRedirect(url: string): Promise<Response> {
  let current = url
  for (let i = 0; i < 5; i++) {
    const res = await fetch(current, {
      redirect: 'manual',
      signal: AbortSignal.timeout(DIRECT_TIMEOUT_MS),
      headers: {
        'Accept': 'text/html,application/rss+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36',
      },
    })
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location')
      if (!loc) return res
      const next = new URL(loc, current).toString()
      const check = await validateUrl(next)
      if (!check.ok) {
        throw new Error('Redirect target is not allowed')
      }
      current = next
      continue
    }
    return res
  }
  throw new Error('Too many redirects')
}

const escapeXml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

// Generic text proxies that fetch the raw feed from a residential/edge IP.
const RAW_PROXIES = [
  (u: string) => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}`,
  (u: string) => `https://corsproxy.io/?url=${encodeURIComponent(u)}`,
  (u: string) => `https://r.jina.ai/${u}`,
]

async function fetchViaRawProxy(feedUrl: string): Promise<string | null> {
  const attempts = RAW_PROXIES.map(async (build) => {
    const proxied = build(feedUrl)
    try {
      const res = await fetch(proxied, {
        signal: AbortSignal.timeout(FALLBACK_TIMEOUT_MS),
        headers: { 'Accept': 'application/rss+xml, application/xml, text/xml, */*' },
      })
      if (!res.ok) {
        console.error('raw proxy non-ok', res.status, proxied.slice(0, 60))
        return null
      }
      const text = await res.text()
      if (/<(?:rss|feed|rdf:RDF)(?:\s|>)/i.test(text)) {
        console.log('raw proxy ok', proxied.slice(0, 40))
        return text
      }
      console.error('raw proxy payload not xml', proxied.slice(0, 60))
    } catch (e) {
      console.error('raw proxy failed', (e as Error)?.name, proxied.slice(0, 60))
    }
    return null
  })

  const results = await Promise.all(attempts)
  return results.find((result): result is string => typeof result === 'string') ?? null
}

// Public JSON mirror that keeps a cached copy of feeds unreachable from datacenter IPs.
async function fetchFromMirror(feedUrl: string): Promise<string | null> {
  try {
    const res = await fetch(
      `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(feedUrl)}&count=50`,
      { signal: AbortSignal.timeout(FALLBACK_TIMEOUT_MS) },
    )
    if (!res.ok) {
      console.error('mirror non-ok', res.status)
      return null
    }
    const data = await res.json()
    if (data?.status !== 'ok' || !Array.isArray(data.items) || data.items.length === 0) {
      console.error('mirror bad payload', JSON.stringify(data).slice(0, 300))
      return null
    }

    const items = data.items
      .map((item: Record<string, unknown>) => {
        const desc = String(item.description ?? '').replace(/<[^>]*>/g, '').slice(0, 500)
        return `    <item>
      <title>${escapeXml(String(item.title ?? ''))}</title>
      <link>${escapeXml(String(item.link ?? ''))}</link>
      <pubDate>${escapeXml(String(item.pubDate ?? ''))}</pubDate>
      <dc:creator>${escapeXml(String(item.author ?? ''))}</dc:creator>
      <description>${escapeXml(desc)}</description>
      ${item.thumbnail ? `<enclosure url="${escapeXml(String(item.thumbnail))}" type="image/jpeg" />` : ''}
    </item>`
      })
      .join('\n')

    return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>${escapeXml(String(data.feed?.title ?? ''))}</title>
    <link>${escapeXml(String(data.feed?.link ?? feedUrl))}</link>
${items}
  </channel>
</rss>`
  } catch (mirrorError) {
    console.error('mirror fetch failed', (mirrorError as Error)?.name, (mirrorError as Error)?.message)
    return null
  }
}


Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const { url } = await req.json()

    if (!url || typeof url !== 'string' || url.length > 2048) {
      return new Response(JSON.stringify({ error: 'Missing or invalid url parameter' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const check = await validateUrl(url)
    if (!check.ok) {
      return new Response(JSON.stringify({ error: check.error }), {
        status: check.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // One direct attempt; if the publisher stalls the connection, fall back to proxies.
    let response: Response | null = null
    let directFailed = false
    try {
      response = await fetchNoRedirect(check.url.toString())
    } catch (directError) {
      const name = (directError as Error)?.name
      if (name !== 'TimeoutError' && name !== 'AbortError') throw directError
      directFailed = true
    }


    if (!directFailed && response && !response.ok) directFailed = true

    // Some publishers block requests from datacenter IPs (connection hangs or 403s).
    // Try raw text proxies first (real XML), then a JSON mirror we rebuild XML from.
    if (directFailed) {
      const [raw, mirrored] = await Promise.all([
        fetchViaRawProxy(check.url.toString()),
        fetchFromMirror(check.url.toString()),
      ])
      if (raw) {
        return new Response(JSON.stringify({ content: raw, viaProxy: true }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }
      if (mirrored) {
        return new Response(JSON.stringify({ content: mirrored, viaMirror: true }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }
      // This is an upstream availability failure, not a function failure.
      // A 200 response lets the client use its cached snapshot without the SDK
      // converting the response into a generic Edge Function runtime error.
      return new Response(JSON.stringify({
        error: response ? `Upstream returned ${response.status}` : 'Upstream feed is temporarily unavailable',
        upstreamUnavailable: true,
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }


    if (!response) {
      return new Response(JSON.stringify({
        error: 'Upstream feed is temporarily unavailable',
        upstreamUnavailable: true,
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const content = await response.text()

    return new Response(JSON.stringify({ content }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (error) {
    const name = (error as Error)?.name
    return new Response(
      JSON.stringify({
        error: name === 'TimeoutError' || name === 'AbortError'
          ? 'Upstream feed is temporarily unavailable'
          : 'Failed to fetch feed',
        upstreamUnavailable: true,
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      },
    )
  }
})
