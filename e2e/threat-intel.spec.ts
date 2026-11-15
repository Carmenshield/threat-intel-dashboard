import { test, expect } from '@playwright/test';

test('analyzes RSS article contents and retains both panels in card view', async ({ page }) => {
  await page.route('**/functions/v1/fetch-rss', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ content: '<rss><channel><item><title>Exploited vulnerability</title><link>https://example.com/report</link><description>Brief summary</description><content:encoded xmlns:content="http://purl.org/rss/1.0/modules/content/"><![CDATA[CVE-2026-12345 exploited. Malicious domain evil[.]example is C2.]]></content:encoded></item></channel></rss>' }) }));
  await page.route('**/functions/v1/extract-threat-intel', async route => {
    const { articles } = route.request().postDataJSON();
    expect(articles[0].text).toContain('evil[.]example');
    await route.fulfill({ status: 200, contentType: 'text/event-stream', body: JSON.stringify({ type: 'result', findings: [
      { articleId: articles[0].id, kind: 'cve', value: 'CVE-2026-12345', iocType: null, evidence: 'CVE-2026-12345 exploited.' },
      { articleId: articles[0].id, kind: 'ioc', value: 'evil[.]example', iocType: 'domain', evidence: 'Malicious domain evil[.]example is C2.' },
    ] }) + '\n' });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Analyze articles', exact: true }).click();
  await expect(page.getByRole('region', { name: 'CVE List' }).getByRole('link', { name: 'CVE-2026-12345', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'IOC List' }).getByText('evil[.]example', { exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'IOC List' }).getByRole('link').first()).toHaveAttribute('rel', 'noopener noreferrer');
  await page.getByRole('button', { name: 'Toggle card view' }).click();
  await expect(page.getByRole('heading', { name: 'CVE List' })).toBeVisible();
});