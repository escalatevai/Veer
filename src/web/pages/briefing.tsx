import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, BellRing, Check, Copy, FileText, Globe, Minus, Newspaper, RefreshCw, Sparkles, TrendingDown, TrendingUp,
} from 'lucide-react';
import { api, fmtDate, LANG_LABEL, KIND_LABEL } from '../api';
import { Badge, Bars, Card, Empty, ErrorBox, LangBadge, Loading, Notice, PageHeader, SeverityBadge, Stat, useEvent, useLoad } from '../components';
import { Button } from '@/components/ui/button';

function Delta({ now, before }: { now: number; before: number }) {
  const diff = now - before;
  const Icon = diff > 0 ? TrendingUp : diff < 0 ? TrendingDown : Minus;
  return (
    <span className="inline-flex items-center gap-1">
      <Icon className="h-3 w-3" />
      {diff === 0 ? 'Same as prior 24h' : `${diff > 0 ? '+' : ''}${diff} vs prior 24h`}
    </span>
  );
}

function briefingText(b: any): string {
  const langs = b.by_language.map((r: any) => `${LANG_LABEL[r.language] ?? r.language}: ${r.stories}`).join(', ');
  const lines: string[] = [
    `VEER DAILY BRIEFING — ${fmtDate(b.generated_at)} (last 24 hours)`,
    '',
    `Coverage: ${b.totals.stories} unique stories from ${b.totals.articles} articles across ${b.totals.outlets} outlets.`,
    `Prior 24 hours: ${b.previous.stories} stories, ${b.previous.articles} articles.`,
  ];
  if (langs) lines.push(`By language (stories): ${langs}.`);
  lines.push(`Open alerts: ${b.alerts.open}${b.alerts.critical ? ` (${b.alerts.critical} critical)` : ''}.`);
  if (b.top_stories.length) {
    lines.push('', 'Top stories:');
    b.top_stories.slice(0, 5).forEach((s: any, i: number) => {
      lines.push(`${i + 1}. ${s.title} — ${s.first_outlet} (${s.articles} ${s.articles === 1 ? 'article' : 'articles'}, ${s.outlets} ${s.outlets === 1 ? 'outlet' : 'outlets'})`);
    });
  }
  if (b.alerts.recent.length) {
    lines.push('', 'Alerts:');
    b.alerts.recent.forEach((a: any) => lines.push(`- [${a.severity}] ${a.title} (${a.status})`));
  }
  if (b.sentiment.tagged > 0) {
    lines.push('', `Analyst-tagged sentiment: ${b.sentiment.tagged} tagged of ${b.totals.articles} articles — positive ${b.sentiment.positive}, neutral ${b.sentiment.neutral}, negative ${b.sentiment.negative}, mixed ${b.sentiment.mixed}.`);
  }
  lines.push('', 'Measured counts from captured coverage only. Not all Malaysian media is captured.');
  return lines.join('\n');
}

export function Briefing() {
  const b = useLoad(() => api('GET', '/briefing'), []);
  const [copied, setCopied] = useState(false);
  const [ai, setAi] = useState<string | null>(null);
  const [aiErr, setAiErr] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  useEvent(['articles.new', 'capture.done', 'alert.created', 'alert.updated'], () => b.reload());
  if (b.loading && !b.data) return <Loading />;
  if (b.error || !b.data) return <ErrorBox message={b.error ?? 'Could not load the briefing'} />;
  const d = b.data;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(briefingText(d));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch { /* clipboard may be blocked */ }
  };

  const generateAi = async () => {
    setAiBusy(true); setAiErr(null);
    try {
      const r = await api('POST', '/ai/chat', {
        system:
          'You are a media intelligence analyst for a Malaysian PR team. Write a short, neutral morning briefing using only the supplied figures. Do not invent facts, outlets or numbers. Use short bullets or two short paragraphs. Keep it under 140 words.',
        prompt: briefingText(d),
        feature: 'briefing',
        temperature: 0.2,
        max_tokens: 320,
      });
      setAi(r.reply);
    } catch (e) {
      setAiErr((e as Error).message);
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Daily briefing"
        description="A 24-hour view of coverage, attention and capture health, ready to paste into your morning update."
        actions={<>
          <Button variant="secondary" onClick={() => { b.reload(); setAi(null); setAiErr(null); }} disabled={b.loading}><RefreshCw className="h-4 w-4" /> Refresh</Button>
          <Button onClick={copy}>{copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? 'Copied' : 'Copy briefing'}</Button>
        </>}
      />

      <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat value={d.totals.stories} label="Unique stories · last 24h" icon={Newspaper} hint={<Delta now={d.totals.stories} before={d.previous.stories} />} />
        <Stat value={d.totals.articles} label="Articles captured" icon={FileText} hint={<Delta now={d.totals.articles} before={d.previous.articles} />} />
        <Stat value={d.totals.outlets} label="Outlets reporting" icon={Globe} hint="Distinct outlets in this window" />
        <Stat value={d.alerts.open} label="Open alerts" icon={BellRing} tone={d.alerts.critical ? 'danger' : undefined} hint={d.alerts.critical ? `${d.alerts.critical} critical` : 'Nothing critical'} />
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card
            title="Top stories"
            description="Ranked by distinct outlets carrying the story in the last 24 hours."
            actions={<Button asChild variant="ghost" size="sm" className="h-8 px-2.5 text-primary"><Link to="/search">Search <ArrowRight className="h-3.5 w-3.5" /></Link></Button>}
          >
            {d.top_stories.length ? d.top_stories.map((s: any, i: number) => (
              <div key={s.group_id} className="story flex items-start gap-3">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-2 text-[11px] font-semibold text-muted-foreground">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="title leading-snug">{s.url && !s.url.includes('demo.invalid') ? <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-foreground no-underline hover:text-primary hover:underline">{s.title}</a> : s.title}</div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground/80">{s.first_outlet}</span>
                    <LangBadge l={s.language} />
                    <Badge tone="ok">{s.articles} {s.articles === 1 ? 'copy' : 'copies'} · {s.outlets} {s.outlets === 1 ? 'outlet' : 'outlets'}</Badge>
                    <span>{fmtDate(s.first_ts)}</span>
                  </div>
                </div>
              </div>
            )) : <Empty><Newspaper className="h-5 w-5 opacity-60" /> No stories were captured in the last 24 hours.</Empty>}
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            <Card title="By language" description="Unique stories">
              {d.by_language.length ? <Bars rows={d.by_language.map((r: any) => ({ label: LANG_LABEL[r.language] ?? r.language, value: r.stories }))} /> : <p className="small muted m-0">No coverage in this window.</p>}
            </Card>
            <Card title="By channel" description="Unique stories">
              {d.by_kind.length ? <Bars rows={d.by_kind.map((r: any) => ({ label: KIND_LABEL[r.kind] ?? r.kind, value: r.stories }))} /> : <p className="small muted m-0">No coverage in this window.</p>}
            </Card>
          </div>

          <Card title="Most active outlets" description="By articles captured in the last 24 hours.">
            {d.top_outlets.length ? (
              <div className="divide-y divide-border">
                {d.top_outlets.map((o: any) => (
                  <div key={`${o.outlet}-${o.kind}`} className="flex items-center justify-between gap-3 py-2.5 text-sm first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <span className="truncate font-medium">{o.outlet}</span>
                      <span className="ml-2 text-xs text-muted-foreground">{KIND_LABEL[o.kind] ?? o.kind}</span>
                    </div>
                    <div className="shrink-0 text-xs tabular-nums text-muted-foreground"><strong className="text-foreground">{o.articles}</strong> {o.articles === 1 ? 'article' : 'articles'} · {o.stories} {o.stories === 1 ? 'story' : 'stories'}</div>
                  </div>
                ))}
              </div>
            ) : <Empty>No outlets captured in this window.</Empty>}
          </Card>
        </div>

        <div className="space-y-4">
          <Card
            title="AI narration"
            description="Short draft paragraph via Workers AI."
            actions={<Badge tone="ai">AI draft</Badge>}
          >
            {ai ? (
              <div className="rounded-lg border border-border bg-surface-2/60 p-3.5 text-sm leading-relaxed whitespace-pre-wrap">{ai}</div>
            ) : (
              <p className="small muted m-0">Optional. The briefing text and measured counts are sent to Workers AI. Review the draft before you send it.</p>
            )}
            <ErrorBox message={aiErr} />
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" onClick={generateAi} disabled={aiBusy || !d.totals.stories}>
                <Sparkles className="h-3.5 w-3.5" /> {aiBusy ? 'Drafting…' : ai ? 'Draft again' : 'Draft with AI'}
              </Button>
              {!d.totals.stories && <span className="text-xs text-muted-foreground">Needs coverage to draft.</span>}
            </div>
            <p className="small muted mb-0 mt-3">AI text is suggestion only. Check every number against the measured figures.</p>
          </Card>

          <Card title="Alerts to watch" actions={<Button asChild variant="ghost" size="sm" className="h-8 px-2.5 text-primary"><Link to="/alerts">Open <ArrowRight className="h-3.5 w-3.5" /></Link></Button>}>
            {d.alerts.recent.length ? d.alerts.recent.map((a: any) => (
              <div key={a.id} className="story small">
                <div className="flex items-start gap-2"><SeverityBadge s={a.severity} /><span className="title leading-snug">{a.title}</span></div>
                <div className="mt-1 text-xs text-muted-foreground">{a.rule_name} · {a.status} · {fmtDate(a.triggered_at)}</div>
              </div>
            )) : <Empty><BellRing className="h-5 w-5 opacity-60" /> No open or acknowledged alerts.</Empty>}
          </Card>

          <Card title="Analyst-tagged sentiment" actions={<Badge tone="tagged">Human judgement</Badge>}>
            {d.sentiment.tagged > 0 ? (
              <>
                <p className="small m-0 mb-3">{d.sentiment.tagged} of {d.totals.articles} articles are tagged ({d.totals.articles ? Math.round((d.sentiment.tagged / d.totals.articles) * 100) : 0}%).</p>
                <div className="grid grid-cols-2 gap-2 text-center">
                  {([['Positive', d.sentiment.positive, 'text-ok'], ['Neutral', d.sentiment.neutral, 'text-muted-foreground'], ['Negative', d.sentiment.negative, 'text-danger'], ['Mixed', d.sentiment.mixed, 'text-warn']] as const).map(([label, n, cls]) => (
                    <div key={label} className="rounded-lg border border-border bg-surface-2/50 px-2 py-2">
                      <div className={`text-lg font-semibold tabular-nums ${cls}`}>{n}</div>
                      <div className="text-[11px] text-muted-foreground">{label}</div>
                    </div>
                  ))}
                </div>
                {d.sentiment.tagged < d.totals.articles / 2 && (
                  <Notice>Fewer than half of articles are tagged, so these counts may not represent all coverage.</Notice>
                )}
              </>
            ) : (
              <p className="small muted m-0">No analyst sentiment tags in this window. Tag articles from Search to add human judgement.</p>
            )}
          </Card>

          <Card title="Capture health" description="Are feeds arriving cleanly?">
            {d.capture.feeds_enabled === 0 ? (
              <Notice>No live sources are enabled. Add sources in <Link to="/sources">Sources</Link> or add clippings by hand.</Notice>
            ) : (
              <div className="space-y-3">
                <Badge tone={d.capture.feeds_failing === 0 && d.capture.feeds_stale === 0 ? 'ok' : 'warn'}>
                  {d.capture.feeds_failing === 0 && d.capture.feeds_stale === 0 ? 'All sources healthy' : 'Attention needed'}
                </Badge>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg border border-border bg-surface-2/60 px-2 py-2.5"><div className="text-lg font-semibold tabular-nums">{d.capture.feeds_enabled}</div><div className="text-[11px] text-muted-foreground">Enabled</div></div>
                  <div className="rounded-lg border border-border bg-surface-2/60 px-2 py-2.5"><div className="text-lg font-semibold tabular-nums">{d.capture.feeds_failing}</div><div className="text-[11px] text-muted-foreground">Failing</div></div>
                  <div className="rounded-lg border border-border bg-surface-2/60 px-2 py-2.5"><div className="text-lg font-semibold tabular-nums">{d.capture.feeds_stale}</div><div className="text-[11px] text-muted-foreground">Quiet 6h+</div></div>
                </div>
                <div className="text-xs text-muted-foreground">Last run {fmtDate(d.capture.last_run_finished_at)} · {d.capture.last_run_items_new} new items</div>
              </div>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
