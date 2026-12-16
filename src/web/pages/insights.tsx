import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, FileText, Globe, Newspaper, Sparkles, TrendingUp } from 'lucide-react';
import { api, fmtDay, qs } from '../api';
import { Badge, Bars, Card, Empty, ErrorBox, Field, Loading, Notice, PageHeader, Select, Stat, useLoad } from '../components';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

// Period helpers use Malaysia Time calendar days, same as reports.
const todayMyt = () => new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
const daysAgoMyt = (n: number) => new Date(Date.now() + 8 * 3600_000 - n * 86400_000).toISOString().slice(0, 10);

function Trend({ rows }: { rows: { day: string; stories: number; articles: number }[] }) {
  if (!rows.length) return <p className="small muted m-0">No coverage in this period.</p>;
  const max = Math.max(1, ...rows.map((r) => r.stories));
  const first = rows[0].day, last = rows[rows.length - 1].day;
  return (
    <div>
      <div className="flex h-40 items-end gap-1" role="img" aria-label={`Stories per day from ${first} to ${last}, highest ${max}`}>
        {rows.map((r) => (
          <div key={r.day} className="group flex h-full min-w-0 flex-1 items-end" title={`${fmtDay(r.day)}: ${r.stories} ${r.stories === 1 ? 'story' : 'stories'}, ${r.articles} ${r.articles === 1 ? 'article' : 'articles'}`}>
            <div className="w-full rounded-t-sm bg-primary/75 transition-colors group-hover:bg-primary" style={{ height: `${Math.max(2, (r.stories / max) * 100)}%` }} />
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] text-muted-foreground"><span>{fmtDay(first)}</span><span>{fmtDay(last)}</span></div>
    </div>
  );
}

export function Insights() {
  const today = todayMyt();
  const [draft, setDraft] = useState({ from: daysAgoMyt(29), to: today, campaign: '', query: '', entities: [] as string[] });
  const [applied, setApplied] = useState(draft);
  const camps = useLoad(() => api('GET', '/campaigns'), []);
  const ents = useLoad(() => api('GET', '/entities'), []);
  const d = useLoad(
    () => api('GET', '/insights' + qs({
      from: applied.from && new Date(`${applied.from}T00:00:00+08:00`).toISOString(),
      to: applied.to && new Date(`${applied.to}T23:59:59.999+08:00`).toISOString(),
      campaign: applied.campaign,
      q: applied.query,
      entities: applied.entities,
    })),
    [JSON.stringify(applied)],
  );

  const [aiText, setAiText] = useState<string | null>(null);
  const [aiErr, setAiErr] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const aiNarrate = async () => {
    setAiBusy(true); setAiErr(null);
    try {
      const r = await api('POST', '/insights/narrate', {
        from: applied.from && new Date(`${applied.from}T00:00:00+08:00`).toISOString(),
        to: applied.to && new Date(`${applied.to}T23:59:59.999+08:00`).toISOString(),
        campaign: applied.campaign || undefined,
        q: applied.query || undefined,
        entities: applied.entities,
      });
      setAiText(r.text);
    } catch (e) { setAiErr((e as Error).message); } finally { setAiBusy(false); }
  };

  const preset = (days: number) => {
    const next = { ...draft, from: daysAgoMyt(days - 1), to: today };
    setDraft(next);
    setApplied(next);
  };
  const toggleEntity = (id: string) => {
    const entities = draft.entities.includes(id) ? draft.entities.filter((x) => x !== id) : [...draft.entities, id].slice(-12);
    setDraft({ ...draft, entities });
  };
  const apply = (e: React.FormEvent) => {
    e.preventDefault();
    if (draft.from && draft.to && draft.to < draft.from) return;
    setApplied(draft);
  };

  const activePreset = draft.to === today && [7, 30, 90].find((n) => draft.from === daysAgoMyt(n - 1));

  return (
    <>
      <PageHeader
        title="Insights"
        description="Live coverage analytics from captured articles. Change the scope to see trends, outlets and share of voice."
        actions={<Button asChild variant="secondary"><Link to="/reports"><FileText className="h-4 w-4" /> Turn into a report</Link></Button>}
      />

      <form className="card stack mb-4" onSubmit={apply} role="search" aria-label="Insight scope">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">Period</span>
          {[7, 30, 90].map((n) => (
            <Button key={n} type="button" size="sm" variant={activePreset === n ? 'default' : 'outline'} className="h-8 rounded-full" aria-pressed={activePreset === n} onClick={() => preset(n)}>Last {n} days</Button>
          ))}
        </div>
        <div className="row">
          <Field id="in-from" label="From (Malaysia Time)"><Input id="in-from" type="date" value={draft.from} max={draft.to || undefined} onChange={(e) => setDraft({ ...draft, from: e.target.value })} /></Field>
          <Field id="in-to" label="To"><Input id="in-to" type="date" value={draft.to} min={draft.from || undefined} onChange={(e) => setDraft({ ...draft, to: e.target.value })} /></Field>
          <Field id="in-camp" label="In campaign">
            <Select id="in-camp" value={draft.campaign} onChange={(v) => setDraft({ ...draft, campaign: v })} options={[{ value: '', label: 'All coverage' }, ...(camps.data?.campaigns ?? []).map((c: any) => ({ value: c.id, label: c.name }))]} />
          </Field>
          <div className="field" style={{ flex: '2 1 240px' }}>
            <label htmlFor="in-q" className="mb-s1 block text-[0.8125rem] font-normal text-muted-foreground">Filter query (optional; same syntax as search)</label>
            <Input id="in-q" value={draft.query} onChange={(e) => setDraft({ ...draft, query: e.target.value })} placeholder='e.g. "harga minyak" OR petrol -advertorial' />
          </div>
          <Button style={{ alignSelf: 'end' }} type="submit" disabled={!draft.from || !draft.to || draft.to < draft.from}>Show insights</Button>
        </div>
        {draft.from && draft.to && draft.to < draft.from && <p className="small m-0 text-danger">The end date is before the start date.</p>}
        {(ents.data?.entities?.length ?? 0) > 0 && (
          <div>
            <div className="mb-s1 text-[0.8125rem] text-muted-foreground">Compare share of voice (optional, pick up to 12)</div>
            <div className="flex flex-wrap gap-s2">
              {ents.data.entities.map((x: any) => {
                const on = draft.entities.includes(x.id);
                return <Button key={x.id} type="button" size="sm" variant={on ? 'default' : 'outline'} className="rounded-full" aria-pressed={on} onClick={() => toggleEntity(x.id)}>{x.name}</Button>;
              })}
            </div>
          </div>
        )}
      </form>

      {d.error && <ErrorBox message={d.error} />}
      {d.data?.warnings?.map((w: string) => <Notice key={w}>{w}</Notice>)}
      {d.loading && !d.data ? <Loading /> : d.data && (() => {
        const c = d.data;
        const m = c.measured;
        const t = c.analyst_tagged;
        const e = c.estimated;
        const sov = c.share_of_voice;
        return (
          <>
            <Notice>
              <strong>Measured</strong> counts come from captured articles only, not all Malaysian media. <strong>Sentiment</strong> is tagged by people, not software. <strong>Opportunity-to-see</strong> is an estimate from analyst-entered outlet figures.
            </Notice>

            <Card
              title="AI narrative"
              description="A short analyst summary of this scope, written only from the measured figures."
              actions={<Badge tone="ai">AI draft</Badge>}
            >
              {aiText ? <div className="rounded-lg border border-border bg-surface-2/60 p-3.5 text-sm leading-relaxed whitespace-pre-wrap">{aiText}</div> : <p className="small muted m-0">Optional. Draft a narrative from the coverage numbers, trend, outlets and share of voice in this scope.</p>}
              <ErrorBox message={aiErr} />
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button variant="secondary" size="sm" onClick={aiNarrate} disabled={aiBusy || !m.articles}>
                  <Sparkles className="h-3.5 w-3.5" /> {aiBusy ? 'Drafting…' : aiText ? 'Draft again' : 'Draft narrative with AI'}
                </Button>
                {!m.articles && <span className="text-xs text-muted-foreground">Needs coverage to draft.</span>}
              </div>
              <p className="small muted mb-0 mt-3">AI text is suggestion only. Check every number against the measured figures.</p>
            </Card>

            <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Stat value={m.stories} label="Unique stories" icon={Newspaper} hint={`${m.articles} ${m.articles === 1 ? 'article' : 'articles'} captured`} />
              <Stat value={m.outlets} label="Outlets reporting" icon={Globe} hint="Distinct outlets in this scope" />
              <Stat value={m.top_stories[0]?.outlets ?? 0} label="Most-carried story" icon={TrendingUp} hint={m.top_stories[0] ? `${m.top_stories[0].outlets} ${m.top_stories[0].outlets === 1 ? 'outlet' : 'outlets'} carried it` : 'No stories yet'} />
              <Stat value={e.opportunity_to_see != null ? e.opportunity_to_see.toLocaleString('en-MY') : 'n/a'} label="Opportunity-to-see (est.)" icon={BarChart3} hint={e.opportunity_to_see != null ? `Floor: ${e.articles_without_audience_figure} of ${m.articles} articles have no audience figure` : 'Add audience figures to outlets to estimate'} />
            </div>

            <Card title="Stories per day" description="Unique stories grouped by Malaysia Time day.">
              <Trend rows={m.timeline} />
            </Card>

            <div className="grid items-start gap-4 lg:grid-cols-2">
              <Card title="By language" description="Unique stories, measured.">
                {m.by_language.length ? <Bars rows={m.by_language.map((r: any) => ({ label: `${r.language === 'ms' ? 'Bahasa Malaysia' : r.language === 'en' ? 'English' : r.language === 'zh' ? '中文' : r.language === 'ta' ? 'தமிழ்' : r.language} · ${r.articles} ${r.articles === 1 ? 'article' : 'articles'}`, value: r.stories }))} /> : <p className="small muted m-0">No coverage in this scope.</p>}
              </Card>
              <Card title="By channel" description="Unique stories, measured.">
                {m.by_kind.length ? <Bars rows={m.by_kind.map((r: any) => ({ label: `${r.kind} · ${r.articles} ${r.articles === 1 ? 'article' : 'articles'}`, value: r.stories }))} /> : <p className="small muted m-0">No coverage in this scope.</p>}
              </Card>
            </div>

            {sov && (
              <Card title="Share of voice" description="Relative presence across the selected entities.">
                <Bars rows={sov.entities.map((x: any) => ({ label: `${x.name} (${x.type}) · ${x.stories} ${x.stories === 1 ? 'story' : 'stories'}`, value: Math.round(x.share_pct ?? 0) }))} />
                <p className="small muted mb-0 mt-3">{sov.method}</p>
              </Card>
            )}

            <div className="grid items-start gap-4 lg:grid-cols-3">
              <div className="lg:col-span-2">
                <Card title="Top stories" description="Ranked by outlets carrying the story, then copies." actions={<Button asChild variant="ghost" size="sm" className="h-8 px-2.5 text-primary"><Link to="/search">Search coverage</Link></Button>}>
                  {m.top_stories.length ? m.top_stories.map((s: any) => (
                    <div key={s.group_id} className="story">
                      <div className="title leading-snug">{s.url && !s.url.includes('demo.invalid') ? <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-foreground no-underline hover:text-primary hover:underline">{s.title}</a> : s.title}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                        <span className="font-medium text-foreground/80">{s.first_outlet}</span>
                        <Badge tone="ok">{s.articles} {s.articles === 1 ? 'copy' : 'copies'} · {s.outlets} {s.outlets === 1 ? 'outlet' : 'outlets'}</Badge>
                        <span>{fmtDay(s.first_ts)}</span>
                      </div>
                    </div>
                  )) : <Empty><Newspaper className="h-5 w-5 opacity-60" /> No stories in this scope.</Empty>}
                </Card>
                <Card title="Most active outlets" description="By articles captured in this scope.">
                  {m.top_outlets.length ? (
                    <div className="divide-y divide-border">
                      {m.top_outlets.map((o: any) => (
                        <div key={`${o.outlet}-${o.kind}`} className="flex items-center justify-between gap-3 py-2.5 text-sm first:pt-0 last:pb-0">
                          <div className="min-w-0"><span className="truncate font-medium">{o.outlet}</span><span className="ml-2 text-xs text-muted-foreground">{o.kind}</span></div>
                          <div className="shrink-0 text-xs tabular-nums text-muted-foreground"><strong className="text-foreground">{o.articles}</strong> {o.articles === 1 ? 'article' : 'articles'} · {o.stories} {o.stories === 1 ? 'story' : 'stories'}</div>
                        </div>
                      ))}
                    </div>
                  ) : <Empty>No outlets in this scope.</Empty>}
                </Card>
              </div>
              <div>
                <Card title="Analyst-tagged sentiment" actions={<Badge tone="tagged">Human judgement</Badge>}>
                  {t.tagged > 0 ? (
                    <>
                      <p className="small m-0 mb-3">{t.tagged} of {m.articles} articles are tagged ({t.tagged_pct ?? 0}%). Untagged articles are not counted.</p>
                      <div className="grid grid-cols-2 gap-2 text-center">
                        {([['Positive', t.positive, 'text-ok'], ['Neutral', t.neutral, 'text-muted-foreground'], ['Negative', t.negative, 'text-danger'], ['Mixed', t.mixed, 'text-warn']] as const).map(([label, n, cls]) => (
                          <div key={label} className="rounded-lg border border-border bg-surface-2/50 px-2 py-2">
                            <div className={`text-lg font-semibold tabular-nums ${cls}`}>{n}</div>
                            <div className="text-[11px] text-muted-foreground">{label}</div>
                          </div>
                        ))}
                      </div>
                      {t.tagged < m.articles / 2 && <Notice>Fewer than half of articles are tagged, so these counts may not represent all coverage.</Notice>}
                    </>
                  ) : <p className="small muted m-0">No analyst sentiment tags in this scope. Tag articles from Search to add human judgement.</p>}
                  <p className="small muted mb-0 mt-3">{t.note}</p>
                </Card>
                <Card title="Opportunity-to-see estimate" description="Not readership.">
                  {e.opportunity_to_see != null ? (
                    <>
                      <div className="text-2xl font-semibold tabular-nums">{e.opportunity_to_see.toLocaleString('en-MY')}</div>
                      <p className="small muted mb-0 mt-2">{e.articles_with_audience_figure} of {m.articles} articles come from outlets with an audience figure. {e.articles_without_audience_figure} are excluded, so this total is a floor.</p>
                    </>
                  ) : <p className="small muted m-0">No outlet in this scope has an audience figure yet. Add one in Sources to see an estimate.</p>}
                  <p className="small muted mb-0 mt-3">{e.note}</p>
                </Card>
                {m.origin_mix.some((o: any) => o.origin === 'demo') && (
                  <Notice>This scope includes sample data. Remove it in Setup before sharing figures with a client.</Notice>
                )}
              </div>
            </div>
          </>
        );
      })()}
    </>
  );
}
