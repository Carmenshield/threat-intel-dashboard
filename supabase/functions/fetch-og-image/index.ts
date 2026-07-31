const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

// Block private, loopback, link-local, and other reserved IP ranges to prevent SSRF
function isBlockedIp(ip: string): boolean {
  if (ip.includes(':')) {
    const lower = ip.toLowerCase()
    if (lower === '::1' || lower === '::') return true
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)
    if (mapped) return isBlockedIp(mapped[1])
    return true // be conservative: block unknown IPv6
  }

  const parts = ip.split('.').map(Number)
  if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) return true
  const [a, b] = parts
  if (a === 10) return true
  if (a === 127) return true
  if (a === 0) return true
  if (a === 169 && b === 254) return true
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 192 && b === 168) return true
  if (a === 100 && b >= 64 && b <= 127) return true
  if (a >= 224) return true
  return false
}

function isHostnameSafe(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (!h || h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.internal') || h.endsWith('.local')) {
    return false
  }
  const isIpLiteral = /^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(':')
  if (isIpLiteral) return !isBlockedIp(h)
  return true
}

function validateUrl(raw: string): URL | null {
  let parsed: URL
  try {
    parsed = new URL(raw)
  } catch {
    return null
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) return null
  if (!isHostnameSafe(parsed.hostname)) return null
  return parsed
}

async function fetchNoRedirect(url: string): Promise<Response> {
  let current = url
  for (let i = 0; i < 5; i++) {
    const res = await fetch(current, {
      redirect: 'manual',
      headers: {
        Accept: 'text/html,application/xhtml+xml',
        'User-Agent': 'ThreatIntelDashboard/1.0',
      },
    })
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location')
      if (!loc) return res
      const next = new URL(loc, current).toString()
      if (!validateUrl(next)) throw new Error('Redirect target is not allowed')
      current = next
      continue
    }
    return res
  }
  throw new Error('Too many redirects')
}

const META_PATTERNS = [
  /<meta[^>]+(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image(?::src)?)["'][^>]*content=["']([^"']+)["']/i,
  /<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image(?::src)?)["']/i,
]

function extractOgImage(html: string, pageUrl: string): string | null {
  const head = html.slice(0, 200_000)
  for (const re of META_PATTERNS) {
    const m = head.match(re)
    if (m?.[1]) {
      try {
        const abs = new URL(m[1].trim().replace(/&amp;/g, '&'), pageUrl)
        if (!['http:', 'https:'].includes(abs.protocol)) continue
        return abs.toString()
      } catch {
        continue
      }
    }
  }
  return null
}

async function resolveOne(raw: string): Promise<string | null> {
  const parsed = validateUrl(raw)
  if (!parsed) return null
  try {
    const res = await fetchNoRedirect(parsed.toString())
    if (!res.ok) return null
    const ct = res.headers.get('content-type') || ''
    if (!ct.includes('html')) return null
    const html = await res.text()
    return extractOgImage(html, res.url || parsed.toString())
  } catch {
    return null
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const body = await req.json()
    const urls: unknown = body?.urls

    if (!Array.isArray(urls) || urls.length === 0 || urls.length > 12) {
      return new Response(JSON.stringify({ error: 'urls must be an array of 1-12 strings' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const clean = urls.filter((u): u is string => typeof u === 'string' && u.length > 0 && u.length <= 2048)

    const results = await Promise.all(clean.map(async (u) => [u, await resolveOne(u)] as const))
    const images: Record<string, string | null> = {}
    for (const [u, img] of results) images[u] = img

    return new Response(JSON.stringify({ images }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch {
    return new Response(JSON.stringify({ error: 'Failed to resolve preview images' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
