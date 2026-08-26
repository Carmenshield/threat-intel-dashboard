// Security utilities for validating and sanitizing user inputs

/**
 * Validates if a URL is safe to use (no javascript:, data:, or other dangerous protocols)
 */
export const isUrlSafe = (url: string): boolean => {
  if (!url || typeof url !== 'string') return false;
  
  try {
    const normalizedUrl = url.trim().toLowerCase();
    
    // Block dangerous protocols
    const dangerousProtocols = [
      'javascript:',
      'data:',
      'vbscript:',
      'file:',
      'about:',
      'chrome:',
      'chrome-extension:',
      'moz-extension:'
    ];
    
    for (const protocol of dangerousProtocols) {
      if (normalizedUrl.startsWith(protocol)) {
        return false;
      }
    }
    
    // Only allow http and https protocols
    const urlObj = new URL(url);
    return urlObj.protocol === 'http:' || urlObj.protocol === 'https:';
  } catch {
    return false;
  }
};

/**
 * Detects loopback hostnames and literal private-range IP addresses.
 * Only literal IPs are treated as private so domains such as "10minutemail.com"
 * or "172solutions.io" are not rejected by mistake.
 */
export const isPrivateHost = (hostname: string): boolean => {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.localhost') || host === '::1' || host === '0.0.0.0') return true;

  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!ipv4) return false;

  const [a, b] = ipv4.slice(1).map(Number);
  if ([a, b].some(n => Number.isNaN(n) || n > 255)) return true;
  if (a === 127 || a === 10 || a === 0) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 169 && b === 254) return true;
  return false;
};

/**
 * Validates if a feed URL is properly formatted and safe
 */
export const validateFeedUrl = (url: string): { isValid: boolean; error?: string } => {
  if (!url || typeof url !== 'string') {
    return { isValid: false, error: 'URL is required' };
  }
  
  const trimmedUrl = url.trim();
  
  if (!trimmedUrl) {
    return { isValid: false, error: 'URL cannot be empty' };
  }
  
  // Check for safe URL
  if (!isUrlSafe(trimmedUrl)) {
    return { isValid: false, error: 'URL contains unsafe protocol or format' };
  }
  
  try {
    const urlObj = new URL(trimmedUrl);
    
    // Additional validation for feed URLs
    if (!urlObj.hostname || urlObj.hostname.length < 3) {
      return { isValid: false, error: 'Invalid hostname in URL' };
    }
    
    // Prevent localhost and private IP ranges (only for literal IPs / loopback names)
    if (isPrivateHost(urlObj.hostname)) {
      return { isValid: false, error: 'Private/local URLs are not allowed' };
    }
    
    return { isValid: true };
  } catch {
    return { isValid: false, error: 'Invalid URL format' };
  }
};

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  hellip: '\u2026',
  mdash: '\u2014',
  ndash: '\u2013',
  rsquo: '\u2019',
  lsquo: '\u2018',
  rdquo: '\u201d',
  ldquo: '\u201c',
};

/**
 * Decodes numeric and common named HTML entities without using innerHTML.
 */
export const decodeHtmlEntities = (text: string): string =>
  text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity: string) => {
    if (entity.startsWith('#')) {
      const isHex = entity[1] === 'x' || entity[1] === 'X';
      const code = parseInt(isHex ? entity.slice(2) : entity.slice(1), isHex ? 16 : 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return match;
      try {
        return String.fromCodePoint(code);
      } catch {
        return match;
      }
    }
    const named = NAMED_ENTITIES[entity.toLowerCase()];
    return named ?? match;
  });

/**
 * Sanitizes text content by removing HTML tags and dangerous characters
 */
export const sanitizeText = (text: string): string => {
  if (!text || typeof text !== 'string') return '';
  
  const withoutTags = text
    .replace(/<[^>]*>/g, '') // Remove HTML tags
    .replace(/javascript:/gi, '') // Remove javascript: protocol
    .replace(/on\w+\s*=/gi, ''); // Remove event handlers

  // Feed content frequently arrives with HTML entities (e.g. &#8230;, &amp;).
  // Decode them so readers don't see raw entity codes, then strip any tags the
  // decoding may have revealed.
  return decodeHtmlEntities(withoutTags)
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
};

/**
 * Creates a safe link with proper security attributes
 */
export const createSafeLink = (url: string, text: string): { href: string; text: string; isSafe: boolean } => {
  const safeText = sanitizeText(text);
  
  if (!isUrlSafe(url)) {
    return {
      href: '#',
      text: safeText,
      isSafe: false
    };
  }
  
  return {
    href: url,
    text: safeText,
    isSafe: true
  };
};