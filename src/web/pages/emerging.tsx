import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Flame, ListChecks, Newspaper, TrendingUp } from 'lucide-react';
import { api, fmtDate } from '../api';
import { Badge, Card, Empty, ErrorBox, Loading, Notice, PageHeader, useCan, useEvent, useLoad, useMe } from '../components';
import { Button } from '@/components/ui/button';

const RISK_TONE: Record<string, string> = { critical: 'bad', high: 'bad', medium: 'warn', low: 'ok' };

function MiniBars({ rows }: { rows: { bucket: string; articles: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.articles));
  return (
    <div className="flex h-10 items-end gap-1" role="img" aria-label={`Articles per six hours, last 24 hours: ${rows.map((r) => r.articles).join(', ')}`}>
      {rows.map((r, i) => (
        <div key={i} className="w-6 rounded-t-sm bg-primary/70" style={{ height: `${Math.max(8, (r.articles / max) * 100)}%` }} title={`${r.articles} articles`} />
      ))}
    </div>
  );
}

export function Emerging() {
  const canWrite = useCan('analyst');
  const { me } = useMe();
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<Record<string, boolean>>({});
  const [taskErr, setTaskErr] = useState<string | null>(null);
  const [risk, setRisk] = useState('');
  const { data, error, loading, reload } = useLoad(() => api('GET', '/intel?limit=20'), []);
  const makeTask = async (s: any) => {
    setBusy(s.group_id); setTaskErr(null);
    try {
      await api('POST', '/tasks', {
        title: `Respond: ${s.title}`.slice(0, 200),
        description: `Emerging story · ${s.risk} risk · momentum ${s.momentum}/100 · ${s.velocity}x vs prior 24h · ${s.outlets_24h} outlets · ${s.why?.join('; ') ?? ''}${s.url ? ` · ${s.url}` : ''}`,
        assignee_id: me.user.id,
        article_id: s.article_id ?? null,
      });
      setDone((d) => ({ ...d, [s.group_id]: true }));
    } catch (e) { setTaskErr((e as Error).message); } finally { setBusy(null); }
  };
  useEvent(['articles.new', 'capture.done'], () => reload());
  if (loading) return <Loading />;
  if (error || !data) return <ErrorBox message={error ?? 'Could not load emerging stories'} onRetry={reload} />;
  const stories: any[] = (data.emerging ?? []).filter((s: any) => !risk || (risk === 'watch' ? s.risk !== 'low' : s.risk === risk));
  return (
    <>
      <PageHeader title="Emerging stories" description="Stories gaining speed in the last 24 hours, ranked by momentum, spread and analyst-tagged risk. No rule setup needed." />
      <Notice>{data.note}</Notice>
      <ErrorBox message={taskErr} />
      <div className="mb-4 inline-flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">Risk
        {[['', 'All'], ['low', 'Low'], ['watch', 'Watch (medium+)'], ['high', 'High'], ['critical', 'Critical']].map(([v, label]) => <Button key={v || 'all'} size="sm" variant={risk === v ? 'default' : 'outline'} className="h-7 rounded-full px-2.5" aria-pressed={risk === v} onClick={() => setRisk(v)}>{label}</Button>)}
      </div>
      {stories.length ? stories.map((s: any) => (
        <Card key={s.group_id} title={s.title} actions={
          <span className="flex items-center gap-2">
            <Badge tone={RISK_TONE[s.risk]}>{s.risk} risk</Badge>
            <Badge tone="ok">{s.phase}</Badge>
          </span>
        }>
          <div className="grid gap-4 md:grid-cols-[1fr_auto]">
            <div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <span className="inline-flex items-center gap-1.5"><Flame className="h-4 w-4 text-primary" /> Momentum <strong>{s.momentum}/100</strong></span>
                <span className="inline-flex items-center gap-1.5"><TrendingUp className="h-4 w-4 text-primary" /> {s.velocity}x vs prior 24h</span>
                <span>Spread {s.spread}/100 · {s.outlets_24h} outlets · {s.languages_24h} languages</span>
              </div>
              <div className="mt-2 text-xs text-muted-foreground">
                {s.articles_24h} articles in 24h ({s.articles_3h} in last 3h) · first <Link to="/search">{s.first_outlet}</Link> · {fmtDate(s.first_ts)} · outlets: {s.outlets.join(', ')}
              </div>
              {s.sentiment_24h.tagged > 0 && (
                <div className="mt-1 text-xs text-muted-foreground">
                  Analyst-tagged (24h): {s.sentiment_24h.negative} negative, {s.sentiment_24h.positive} positive, {s.sentiment_24h.neutral} neutral, {s.sentiment_24h.mixed} mixed of {s.sentiment_24h.tagged} tagged.
                </div>
              )}
              {s.why?.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{s.why.map((w: string) => <Badge key={w}>{w}</Badge>)}</div>}
              <p className="mb-0 mt-3 text-sm"><strong>Suggested:</strong> {s.suggested_action}</p>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                {s.url && <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-sm text-primary hover:underline">Open first story</a>}
                {canWrite && (
                  done[s.group_id]
                    ? <span className="inline-flex items-center gap-1.5 text-sm text-ok"><Check className="h-4 w-4" /> Task created</span>
                    : <Button size="sm" variant="secondary" disabled={busy === s.group_id} onClick={() => makeTask(s)}><ListChecks className="h-3.5 w-3.5" /> {busy === s.group_id ? 'Creating…' : 'Create task'}</Button>
                )}
              </div>
            </div>
            <div>
              <div className="mb-1 text-[11px] uppercase tracking-wide text-muted-foreground">Last 24h · 6h bars</div>
              <MiniBars rows={s.timeline_6h} />
            </div>
          </div>
        </Card>
      )) : (
        <Card><Empty><Newspaper className="h-5 w-5 opacity-60" /> No stories in the last 24 hours. Capture runs every 5 minutes; check Sources if feeds are failing.</Empty></Card>
      )}
    </>
  );
}
