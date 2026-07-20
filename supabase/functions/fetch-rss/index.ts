const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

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

async function isHostnameSafe(hostname: string): Promise<boolean> {
  const h = hostname.toLowerCase()
  if (!h || h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.internal') || h.endsWith('.local')) {
    return false
  }
  // If it's already a literal IP, check directly
  const isIpLiteral = /^[\d.]+$/.test(h) || h.includes(':')
  if (isIpLiteral) {
    return !isBlockedIp(h.replace(/^\[|\]$/g, ''))
  }
  try {
    const records = await Promise.allSettled([
      Deno.resolveDns(hostname, 'A'),
      Deno.resolveDns(hostname, 'AAAA'),
    ])
    const ips: string[] = []
    for (const r of records) {
      if (r.status === 'fulfilled') ips.push(...r.value)
    }
    if (ips.length === 0) return false
    return ips.every((ip) => !isBlockedIp(ip))
  } catch {
    return false
  }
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
  const safe = await isHostnameSafe(parsed.hostname)
  if (!safe) {
    return { ok: false, error: 'URL host is not allowed', status: 400 }
  }
  return { ok: true, url: parsed }
}

async function fetchNoRedirect(url: string): Promise<Response> {
  let current = url
  for (let i = 0; i < 5; i++) {
    const res = await fetch(current, {
      redirect: 'manual',
      headers: {
        'Accept': 'application/rss+xml, application/xml, text/xml, */*',
        'User-Agent': 'ThreatIntelDashboard/1.0',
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

    const response = await fetchNoRedirect(check.url.toString())

    if (!response.ok) {
      return new Response(JSON.stringify({ error: `Upstream returned ${response.status}` }), {
        status: 502,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const content = await response.text()

    return new Response(JSON.stringify({ content }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (error) {
    return new Response(JSON.stringify({ error: 'Failed to fetch feed' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
