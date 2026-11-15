import { RssItem } from '@/types';
import { sanitizeText } from '@/utils/security';
import { supabase } from '@/integrations/supabase/client';

export interface AnalysisArticle { id: string; title: string; text: string; link: string; source: string }
export interface IntelFinding { articleId: string; kind: 'cve' | 'ioc'; value: string; iocType: string | null; evidence: string }
export interface IntelEntry { value: string; type: string; sources: Array<{ title: string; link: string; source: string; evidence: string }> }

export function prepareArticles(items: RssItem[]): AnalysisArticle[] {
  const seen = new Set<string>();
  return items.filter(item => {
    const identity = `${item.link}::${item.title}`;
    if (seen.has(identity)) return false;
    seen.add(identity);
    return true;
  }).map((item, index) => ({
    id: String(index), title: sanitizeText(item.title),
    text: sanitizeText(item.content || item.contentSnippet || '').slice(0, 12000),
    link: item.link, source: item.feedTitle || item.source || 'RSS',
  }));
}

export function validateFindings(raw: unknown, articles: AnalysisArticle[]): IntelFinding[] {
  if (!Array.isArray(raw)) throw new Error('AI returned an invalid extraction result.');
  return raw.filter((finding): finding is IntelFinding => {
    if (!finding || typeof finding.articleId !== 'string' || typeof finding.value !== 'string' || typeof finding.evidence !== 'string') return false;
    const article = articles.find(a => a.id === finding.articleId);
    if (!article || !finding.evidence.trim()) return false;
    const text = `${article.title} ${article.text}`.toLowerCase();
    if (!text.includes(finding.evidence.toLowerCase()) || !text.includes(finding.value.toLowerCase())) return false;
    if (finding.kind === 'cve') return /^CVE-\d{4}-\d{4,}$/i.test(finding.value);
    return finding.kind === 'ioc' && ['IPv4', 'IPv6', 'domain', 'URL', 'MD5', 'SHA1', 'SHA256', 'email', 'file path'].includes(finding.iocType);
  }).map(finding => ({ ...finding, value: finding.kind === 'cve' ? finding.value.toUpperCase() : finding.value, evidence: sanitizeText(finding.evidence) }));
}

export function groupFindings(findings: IntelFinding[], articles: AnalysisArticle[], kind: 'cve' | 'ioc'): IntelEntry[] {
  const entries = new Map<string, IntelEntry>();
  findings.filter(f => f.kind === kind).forEach(finding => {
    const article = articles.find(a => a.id === finding.articleId);
    if (!article) return;
    const type = kind === 'cve' ? 'CVE' : finding.iocType || 'IOC';
    const identity = `${type}:${type === 'URL' || type === 'file path' ? finding.value : finding.value.toLowerCase()}`;
    const entry = entries.get(identity) || { value: finding.value, type, sources: [] };
    if (!entry.sources.some(source => source.link === article.link && source.title === article.title)) {
      entry.sources.push({ title: article.title, link: article.link, source: article.source, evidence: finding.evidence });
    }
    entries.set(identity, entry);
  });
  return [...entries.values()].sort((a, b) => b.sources.length - a.sources.length || a.value.localeCompare(b.value));
}

export async function analyzeBatch(articles: AnalysisArticle[], signal: AbortSignal): Promise<IntelFinding[]> {
  const { data, error } = await supabase.functions.invoke('extract-threat-intel', {
    body: { articles: articles.map(({ id, title, text }) => ({ id, title, text })) },
    headers: { Accept: 'text/event-stream' }, signal,
  });
  if (error) {
    const response = 'context' in error && error.context instanceof Response ? error.context : undefined;
    const body = await response?.json().catch(() => null);
    throw new Error(body?.error || body?.message || error.message);
  }
  // The SDK returns a Response for this streaming content type.
  const response = data instanceof Response ? data : null;
  if (!response?.body) throw new Error('AI returned an unreadable extraction stream.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  let findings: IntelFinding[] | undefined;
  try {
    while (true) {
      const chunk = await reader.read();
      pending += decoder.decode(chunk.value, { stream: !chunk.done });
      const lines = pending.split('\n');
      pending = lines.pop() || '';
      for (const line of lines) {
        if (!line.trim()) continue;
        const event = JSON.parse(line);
        if (event.type === 'error') throw new Error(event.message);
        if (event.type === 'result') findings = validateFindings(event.findings, articles);
      }
      if (chunk.done) break;
    }
  } finally { reader.releaseLock(); }
  if (!findings) throw new Error('AI extraction ended without a result.');
  return findings;
}