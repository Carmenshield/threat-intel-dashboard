import React from 'react';
import { ShieldAlert, Fingerprint, Sparkles, Square, Copy, ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { useFeedConfigs, FeedConfig } from '@/services/feedConfigStore';
import { useFeed } from '@/services/rssService';
import { RssItem } from '@/types';
import { analyzeBatch, prepareArticles, groupFindings, IntelFinding, IntelEntry, AnalysisArticle } from '@/services/threatIntelService';
import { createSafeLink } from '@/utils/security';
import { toast } from '@/components/ui/sonner';

const FeedCollector = ({ feed, onUpdate }: { feed: FeedConfig; onUpdate: (url: string, items: RssItem[], loading: boolean) => void }) => {
  const { items, loading } = useFeed(feed.url, feed.title, feed.description);
  React.useEffect(() => {
    onUpdate(feed.url, items.map(item => ({ ...item, feedTitle: feed.title })), loading);
  }, [items, loading, feed.url, feed.title, onUpdate]);
  return null;
};

function IntelPanel({ kind, entries, busy, analyzed }: { kind: 'cve' | 'ioc'; entries: IntelEntry[]; busy: boolean; analyzed: boolean }) {
  const Icon = kind === 'cve' ? ShieldAlert : Fingerprint;
  return (
    <section aria-label={kind === 'cve' ? 'CVE List' : 'IOC List'} className="min-w-0 border border-border bg-card rounded-lg overflow-hidden">
      <header className="flex items-center gap-2 border-b border-border p-4">
        <Icon className="h-5 w-5 text-cyber-highlight" />
        <h2 className="font-semibold">{kind === 'cve' ? 'CVE List' : 'IOC List'}</h2>
        <span className="ml-auto text-sm text-muted-foreground tabular-nums">{entries.length}</span>
      </header>
      <div className="h-80 overflow-y-auto p-4">
        {busy && entries.length === 0 ? <div className="space-y-4"><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div> : entries.length === 0 ? (
          <p className="text-sm text-muted-foreground">{analyzed ? (kind === 'cve' ? 'No CVEs found.' : 'No IOCs found.') : 'Awaiting analysis'}</p>
        ) : <ul className="space-y-5">{entries.map(entry => (
          <li key={`${entry.type}:${entry.value}`} className="border-b border-border pb-4 last:border-0">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                {kind === 'cve' ? <a className="font-mono text-sm text-cyber-highlight break-all hover:underline" href={`https://nvd.nist.gov/vuln/detail/${entry.value}`} target="_blank" rel="noopener noreferrer">{entry.value}</a> : <span className="font-mono text-sm break-all">{entry.value}</span>}
                <p className="text-xs text-muted-foreground mt-1">{entry.type} · {entry.sources.length} {entry.sources.length === 1 ? 'article' : 'articles'}</p>
              </div>
              <Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon" aria-label={`Copy ${entry.value}`} className="h-8 w-8 shrink-0" onClick={() => { navigator.clipboard.writeText(entry.value).then(() => toast.success('Copied indicator')).catch(() => toast.error('Could not copy indicator')); }}><Copy className="h-4 w-4" /></Button></TooltipTrigger><TooltipContent>Copy indicator</TooltipContent></Tooltip>
            </div>
            {entry.sources.map(source => {
              const link = createSafeLink(source.link, source.title);
              return <div key={`${source.link}:${source.title}`} className="mt-2">
                <p className="text-xs text-muted-foreground break-words">“{source.evidence}”</p>
                {link.isSafe ? <a className="mt-1 inline-flex items-start gap-1 text-xs text-cyber-highlight hover:underline" href={link.href} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-3 w-3 mt-0.5 shrink-0" /><span>{source.source} · {link.text}</span></a> : <span className="text-xs text-muted-foreground">{source.title} (Link blocked)</span>}
              </div>;
            })}
          </li>
        ))}</ul>}
      </div>
    </section>
  );
}

export default function ThreatIntelPanels() {
  const feeds = useFeedConfigs();
  const [store, setStore] = React.useState<Record<string, { items: RssItem[]; loading: boolean }>>({});
  const onUpdate = React.useCallback((url: string, items: RssItem[], loading: boolean) => {
    setStore(prev => ({ ...prev, [url]: { items, loading } }));
  }, []);
  const articles = React.useMemo(() => prepareArticles(feeds.flatMap(feed => store[feed.url]?.items || [])), [feeds, store]);
  const loading = feeds.some(feed => !store[feed.url] || store[feed.url].loading);
  const [findings, setFindings] = React.useState<IntelFinding[]>([]);
  const [snapshot, setSnapshot] = React.useState<AnalysisArticle[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [progress, setProgress] = React.useState(0);
  const [error, setError] = React.useState('');
  const [analyzed, setAnalyzed] = React.useState(false);
  const controller = React.useRef<AbortController | null>(null);
  React.useEffect(() => () => controller.current?.abort(), []);

  const analyze = async () => {
    if (busy || !articles.length) return;
    const abort = new AbortController();
    controller.current = abort;
    setBusy(true); setError(''); setProgress(0); setFindings([]); setSnapshot(articles); setAnalyzed(false);
    try {
      for (let start = 0; start < articles.length; start += 10) {
        const batch = articles.slice(start, start + 10);
        const result = await analyzeBatch(batch, abort.signal);
        if (abort.signal.aborted) return;
        setFindings(prev => [...prev, ...result]);
        setProgress(start + batch.length);
      }
      setAnalyzed(true);
    } catch (failure) {
      if (!abort.signal.aborted) setError(failure instanceof Error ? failure.message : 'AI analysis failed.');
    } finally { setBusy(false); controller.current = null; }
  };
  return (
    <div className="mb-6 text-foreground">
      {feeds.map(feed => <FeedCollector key={feed.url} feed={feed} onUpdate={onUpdate} />)}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <p className="text-xs text-muted-foreground" role="status">{busy ? `Analyzing articles: ${progress}/${snapshot.length}` : analyzed ? `${progress} articles analyzed` : `${articles.length} articles available`} · RSS article text</p>
        <div className="flex items-center gap-2">
          {busy ? <Button variant="outline" size="sm" onClick={() => controller.current?.abort()}><Square className="mr-2 h-3 w-3" />Stop</Button> : <Button variant="outline" size="sm" disabled={loading || articles.length === 0} onClick={analyze}><Sparkles className="mr-2 h-4 w-4" />{analyzed ? 'Analyze again' : 'Analyze articles'}</Button>}
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-destructive mb-3 break-words">{error}</p>}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <IntelPanel kind="cve" entries={groupFindings(findings, snapshot, 'cve')} busy={busy} analyzed={analyzed} />
        <IntelPanel kind="ioc" entries={groupFindings(findings, snapshot, 'ioc')} busy={busy} analyzed={analyzed} />
      </div>
    </div>
  );
}