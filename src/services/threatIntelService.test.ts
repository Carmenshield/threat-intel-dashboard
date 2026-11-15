import { describe, it, expect, vi } from 'vitest';
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: vi.fn() } } }));
import { prepareArticles, validateFindings, groupFindings } from './threatIntelService';

const articles = prepareArticles([
  { title: 'CVE-2026-12345 exploited', link: 'https://example.com/1', contentSnippet: 'Short summary', content: 'CVE-2026-12345 exploited. Malicious domain evil[.]example is used for C2.' },
  { title: 'Another report', link: 'https://example.com/2', content: 'CVE-2026-12345 exploited.' },
]);

describe('article intelligence extraction', () => {
  it('uses full RSS article content instead of only its summary', () => {
    expect(articles[0].text).toContain('evil[.]example');
    expect(articles[0].text).not.toContain('Short summary');
  });
  it('accepts CVE mentions supported by verbatim evidence', () => {
    expect(validateFindings([{ articleId: '0', kind: 'cve', value: 'CVE-2026-12345', iocType: null, evidence: 'CVE-2026-12345 exploited' }], articles)).toHaveLength(1);
  });
  it('accepts defanged IOCs without converting them into active links', () => {
    const result = validateFindings([{ articleId: '0', kind: 'ioc', value: 'evil[.]example', iocType: 'domain', evidence: 'Malicious domain evil[.]example is used for C2.' }], articles);
    expect(result[0].value).toBe('evil[.]example');
  });
  it('rejects fabricated indicators and unknown article references', () => {
    expect(validateFindings([
      { articleId: '0', kind: 'cve', value: 'CVE-2026-99999', evidence: 'CVE-2026-12345 exploited' },
      { articleId: '99', kind: 'cve', value: 'CVE-2026-12345', evidence: 'CVE-2026-12345 exploited' },
    ], articles)).toEqual([]);
  });
  it('deduplicates CVEs while retaining both source articles', () => {
    const findings = validateFindings(['0', '0', '1'].map(articleId => ({ articleId, kind: 'cve', value: 'CVE-2026-12345', iocType: null, evidence: 'CVE-2026-12345 exploited' })), articles);
    const entries = groupFindings(findings, articles, 'cve');
    expect(entries).toHaveLength(1);
    expect(entries[0].sources).toHaveLength(2);
  });
});