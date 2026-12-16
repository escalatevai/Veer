import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { BarChart3, FileText, Globe, Newspaper, Sparkles, Target, Trash2 } from 'lucide-react';
import { api, fmtDate, fmtDay } from '../api';
import { Badge, Bars, Card, Empty, ErrorBox, Field, Loading, Notice, PageHeader, Select, Stat, useCan, useLoad } from '../components';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

// Malaysia Time calendar days, same as reports.
const todayMyt = () => new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
const daysAgoMyt = (n: number) => new Date(Date.now() + 8 * 3600_000 - n * 86400_000).toISOString().slice(0, 10);

/** Short definitions from the AMEC Integrated Evaluation Framework taxonomy. */
const STAGES = [
  { key: 'inputs', title: 'Inputs', lead: 'What you need in preparation: objectives, target audiences, budget and resources.' },
  { key: 'activities', title: 'Activities', lead: 'What you do to plan and produce communication: research, planning, content, media relations.' },
  { key: 'outtakes', title: 'Outtakes', lead: 'What audiences take out: attention, awareness, understanding, interest, engagement, consideration.' },
  { key: 'outcomes', title: 'Outcomes', lead: 'Effects on audiences: knowledge, attitude change, satisfaction, trust, preference, intention, advocacy.' },
  { key: 'impact', title: 'Impact', lead: 'Results caused in full or in part by the communication: reputation, relationships, behaviour, policy or social change.' },
] as const;

const EMPTY = {
  title: '', campaign_id: '', date_from: '', date_to: '', query: '', objective: '', audiences: '',
  activities: '', outtakes: '', outcomes: '', impact: '', method: '',
};

export function AmecList() {
  const canEdit = useCan('analyst');
  const nav = useNavigate();
  const list = useLoad(() => api('GET', '/amec'), []);
  const camps = useLoad(() => api('GET', '/campaigns'), []);
  const [f, setF] = useState({ title: '', campaign_id: '', date_from: daysAgoMyt(29), date_to: todayMyt(), query: '', objective: '' });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const r = await api('POST', '/amec', {
        title: f.title, campaign_id: f.campaign_id || null, date_from: f.date_from, date_to: f.date_to,
        query: f.query || null, objective: f.objective,
      });
      nav(`/amec/${r.id}`);
    } catch (x) { setErr((x as Error).message); }
    finally { setBusy(false); }
  };

  return (
    <>
      <PageHeader
        title="AMEC evaluation"
        description="Plan and evaluate communication with the AMEC Integrated Evaluation Framework: inputs and activities, measured outputs, then outtakes, outcomes and impact."
      />
      <Notice>
        Veer follows the Barcelona Principles. It does not report AVEs (advertising value equivalents). Outputs are measured from captured coverage. Outtakes, outcomes and impact are written by your team, with the source you used.
      </Notice>
      <ErrorBox message={err ?? list.error} />
      <Card title="Evaluations" description="Each evaluation covers one communication objective and period.">
        {list.loading ? <Loading /> : !list.data?.evaluations?.length ? (
          <Empty><Target className="h-5 w-5 opacity-60" /> No evaluations yet. Start one below to pair measured coverage outputs with your outcomes and impact.</Empty>
        ) : (
          <Table>
            <TableHeader><TableRow><TableHead>Title</TableHead><TableHead>Campaign</TableHead><TableHead>Period</TableHead><TableHead>Updated</TableHead><TableHead>By</TableHead></TableRow></TableHeader>
            <TableBody>
              {list.data.evaluations.map((a: any) => (
                <TableRow key={a.id}>
                  <TableCell><Link to={`/amec/${a.id}`}>{a.title}</Link></TableCell>
                  <TableCell>{a.campaign_name ?? '—'}</TableCell>
                  <TableCell className="small">{a.date_from} → {a.date_to}</TableCell>
                  <TableCell className="small">{fmtDate(a.updated_at)}</TableCell>
                  <TableCell>{a.created_by_name}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      {canEdit && (
        <Card title="New evaluation" description="Set the objective and scope first. You can fill in activities, outtakes, outcomes and impact on the next screen.">
          <form className="stack" onSubmit={create}>
            <div className="row">
              <Field id="an-title" label="Title"><Input id="an-title" required maxLength={200} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
              <Field id="an-camp" label="Campaign (optional)">
                <Select id="an-camp" value={f.campaign_id} onChange={(v) => setF({ ...f, campaign_id: v })} options={[{ value: '', label: 'None' }, ...(camps.data?.campaigns ?? []).map((c: any) => ({ value: c.id, label: c.name }))]} />
              </Field>
            </div>
            <div className="row">
              <Field id="an-from" label="From (Malaysia Time)"><Input id="an-from" type="date" required value={f.date_from} max={f.date_to || undefined} onChange={(e) => setF({ ...f, date_from: e.target.value })} /></Field>
              <Field id="an-to" label="To"><Input id="an-to" type="date" required value={f.date_to} min={f.date_from || undefined} onChange={(e) => setF({ ...f, date_to: e.target.value })} /></Field>
              <Field id="an-q" label="Query filter (optional; same syntax as search)"><Input id="an-q" value={f.query} onChange={(e) => setF({ ...f, query: e.target.value })} placeholder="brand OR 品牌 OR jenama" /></Field>
            </div>
            <Field id="an-obj" label="Communication objective (what should change, for whom, by when?)"><Textarea id="an-obj" value={f.objective} onChange={(e) => setF({ ...f, objective: e.target.value })} /></Field>
            <div><Button variant="secondary" disabled={busy}>{busy ? 'Creating…' : 'Create evaluation'}</Button></div>
          </form>
        </Card>
      )}
    </>
  );
}

export function AmecDetail() {
  const { id } = useParams();
  const r = useLoad(() => api('GET', `/amec/${id}`), [id]);
  if (r.loading && !r.data) return <Loading />;
  if (r.error || !r.data) return <ErrorBox message={r.error ?? 'Could not load this evaluation'} />;
  return <AmecEditor key={r.data.evaluation.id} id={id!} data={r.data} onSaved={r.reload} />;
}

function AmecEditor({ id, data, onSaved }: { id: string; data: any; onSaved: () => void }) {
  const canEdit = useCan('analyst');
  const canDelete = useCan('manager');
  const nav = useNavigate();
  const ev = data.evaluation;
  const out = data.outputs;
  const m = out.measured;
  const t = out.analyst_tagged;
  const e = out.estimated;
  const [f, setF] = useState(() => ({
    title: ev.title ?? '', campaign_id: ev.campaign_id ?? '', date_from: ev.date_from, date_to: ev.date_to, query: ev.query ?? '',
    objective: ev.objective ?? '', audiences: ev.audiences ?? '', activities: ev.activities ?? '',
    outtakes: ev.outtakes ?? '', outcomes: ev.outcomes ?? '', impact: ev.impact ?? '', method: ev.method ?? '',
  }));
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  const draftAi = async () => {
    setAiBusy(true); setErr(null);
    try {
      const r = await api('POST', `/amec/${id}/draft`);
      setF((prev) => ({
        ...prev,
        outtakes: prev.outtakes.trim() ? prev.outtakes : r.outtakes,
        outcomes: prev.outcomes.trim() ? prev.outcomes : r.outcomes,
        impact: prev.impact.trim() ? prev.impact : r.impact,
      }));
      setInfo('AI draft added to empty fields. Edit it, add your real evidence and sources, then save.');
    } catch (x) { setErr((x as Error).message); } finally { setAiBusy(false); }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try { await api('PUT', `/amec/${id}`, { ...f, campaign_id: f.campaign_id || null, query: f.query || null }); setErr(null); setInfo('Saved.'); onSaved(); }
    catch (x) { setErr((x as Error).message); }
    finally { setBusy(false); }
  };
  const remove = async () => {
    if (!window.confirm('Delete this evaluation? The audit trail keeps a record of the change.')) return;
    try { await api('DELETE', `/amec/${id}`); nav('/amec'); } catch (x) { setErr((x as Error).message); }
  };

  return (
    <>
      <div className="mb-3"><Link to="/amec" className="inline-flex items-center gap-1 text-xs font-medium no-underline hover:underline">← AMEC evaluations</Link></div>
      <PageHeader
        title={ev.title}
        description={<span className="flex flex-wrap items-center gap-x-2 gap-y-1">{ev.campaign_name ? <><span>{ev.campaign_name}</span><span>·</span></> : null}<span>{ev.date_from} → {ev.date_to} (Malaysia Time)</span><span>·</span><span>Updated {fmtDate(ev.updated_at)}</span></span>}
        actions={canDelete ? <Button variant="destructive" size="sm" onClick={remove}><Trash2 className="h-4 w-4" /> Delete</Button> : undefined}
      />
      <ErrorBox message={err ?? (data.warnings?.length ? `Query warnings: ${data.warnings.join(' ')}` : null)} />
      {info && <Notice role="status">{info}</Notice>}

      <form className="stack" onSubmit={save}>
        <div className="row">
          <Field id="ae-title" label="Title"><Input id="ae-title" required maxLength={200} disabled={!canEdit} value={f.title} onChange={set('title')} /></Field>
          <Field id="ae-from" label="From (Malaysia Time)"><Input id="ae-from" type="date" required disabled={!canEdit} value={f.date_from} onChange={set('date_from')} /></Field>
          <Field id="ae-to" label="To"><Input id="ae-to" type="date" required disabled={!canEdit} value={f.date_to} onChange={set('date_to')} /></Field>
          <Field id="ae-q" label="Query filter (optional)"><Input id="ae-q" disabled={!canEdit} value={f.query} onChange={set('query')} /></Field>
        </div>

        <Notice><strong>Measured outputs</strong> come from captured coverage only, not all Malaysian media. <strong>Outtakes, outcomes and impact</strong> are your team's notes from other sources (surveys, web analytics, sales, interviews). Veer does not verify them.</Notice>

        <Card title="Inputs" description={STAGES[0].lead}>
          <div className="stack">
            <Field id="ae-obj" label="Communication objective (measurable where possible: who, what, how much, by when)">
              <Textarea id="ae-obj" disabled={!canEdit} value={f.objective} onChange={set('objective')} placeholder="e.g. Raise awareness of the new service among SME owners in the Klang Valley by 15% by 31 March." />
            </Field>
            <Field id="ae-aud" label="Target audiences and resources (audiences, budget, team)">
              <Textarea id="ae-aud" disabled={!canEdit} value={f.audiences} onChange={set('audiences')} placeholder="e.g. SME owners in Klang Valley; RM 40,000 budget; one press event." />
            </Field>
          </div>
        </Card>

        <Card title="Activities" description={STAGES[1].lead}>
          <Field id="ae-act" label="What the team did">
            <Textarea id="ae-act" disabled={!canEdit} value={f.activities} onChange={set('activities')} placeholder="e.g. Press conference on 12 May, 3 press releases, media briefing with 8 outlets, paid boost on Facebook." />
          </Field>
        </Card>

        <Card
          title="Outputs"
          description="Measured live from captured coverage in this scope. Updates when you change the period or query filter."
          actions={<Badge tone="ok">Measured</Badge>}
        >
          {data.warnings?.map((w: string) => <Notice key={w}>{w}</Notice>)}
          {m.origin_mix.some((o: any) => o.origin === 'demo') && (
            <Notice>This scope includes sample data. Remove it in Setup before sharing figures with a client.</Notice>
          )}
          <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Stat value={m.stories} label="Unique stories" icon={Newspaper} hint={`${m.articles} ${m.articles === 1 ? 'article' : 'articles'} captured`} />
            <Stat value={m.outlets} label="Outlets reporting" icon={Globe} hint="Distinct outlets in scope" />
            <Stat value={m.top_stories[0]?.outlets ?? 0} label="Most-carried story" icon={BarChart3} hint={m.top_stories[0] ? `${m.top_stories[0].outlets} ${m.top_stories[0].outlets === 1 ? 'outlet' : 'outlets'} carried it` : 'No stories yet'} />
            <Stat value={e.opportunity_to_see != null ? e.opportunity_to_see.toLocaleString('en-MY') : 'n/a'} label="Opportunity-to-see (est.)" icon={FileText} hint={e.opportunity_to_see != null ? `Floor: ${e.articles_without_audience_figure} of ${m.articles} articles have no audience figure` : 'Add audience figures to outlets to estimate'} />
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            <div>
              <h3 className="mb-2 text-[13px] font-semibold">By language (stories)</h3>
              {m.by_language.length ? <Bars rows={m.by_language.map((r: any) => ({ label: r.language, value: r.stories }))} /> : <p className="small muted m-0">No coverage in scope.</p>}
            </div>
            <div>
              <h3 className="mb-2 text-[13px] font-semibold">By channel (stories)</h3>
              {m.by_kind.length ? <Bars rows={m.by_kind.map((r: any) => ({ label: r.kind, value: r.stories }))} /> : <p className="small muted m-0">No coverage in scope.</p>}
            </div>
            <div>
              <h3 className="mb-2 text-[13px] font-semibold">Analyst-tagged sentiment</h3>
              {t.tagged > 0 ? (
                <>
                  <p className="small m-0 mb-2">{t.tagged} of {m.articles} articles tagged ({t.tagged_pct ?? 0}%). Positive {t.positive} · Neutral {t.neutral} · Negative {t.negative} · Mixed {t.mixed}.</p>
                  {t.tagged < m.articles / 2 && <p className="small m-0 text-warn">Fewer than half of articles are tagged, so these counts may not represent all coverage.</p>}
                </>
              ) : <p className="small muted m-0">No analyst sentiment tags in scope. Tag articles from Search to add human judgement.</p>}
            </div>
          </div>
          {m.top_stories.length > 0 && (
            <>
              <h3 className="mb-2 mt-5 text-[13px] font-semibold">Most widely carried stories</h3>
              <Table>
                <TableHeader><TableRow><TableHead>Headline</TableHead><TableHead>First seen in</TableHead><TableHead>Outlets</TableHead><TableHead>Articles</TableHead><TableHead>Date</TableHead></TableRow></TableHeader>
                <TableBody>
                  {m.top_stories.slice(0, 6).map((s: any) => (
                    <TableRow key={s.group_id}>
                      <TableCell>{s.url && !s.url.includes('demo.invalid') ? <a href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</a> : s.title}</TableCell>
                      <TableCell>{s.first_outlet}</TableCell><TableCell>{s.outlets}</TableCell><TableCell>{s.articles}</TableCell><TableCell className="small">{fmtDay(s.first_ts)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </>
          )}
          <p className="small muted mb-0 mt-3">{e.note}</p>
        </Card>

        {STAGES.slice(2).map((st) => (
          <Card key={st.key} title={st.title} description={st.lead} actions={<Badge tone="tagged">Team entered</Badge>}>
            <Field id={`ae-${st.key}`} label={`${st.title} results and evidence`}>
              <Textarea
                id={`ae-${st.key}`}
                disabled={!canEdit}
                value={(f as any)[st.key]}
                onChange={set(st.key as 'outtakes' | 'outcomes' | 'impact')}
                placeholder={st.key === 'outtakes' ? 'e.g. 62% of surveyed readers recalled the campaign message (online survey, n=210).'
                  : st.key === 'outcomes' ? 'e.g. Favourable sentiment rose from 38% to 51% in tagged coverage (analyst tags).'
                  : 'e.g. Enquiries from SME owners rose 22% month on month (call centre log).'}
              />
            </Field>
          </Card>
        ))}

        <Card title="Method and sources" description="How were outtakes, outcomes and impact gathered? Name the tool, sample and date.">
          <Textarea id="ae-method" aria-label="Method and sources" disabled={!canEdit} value={f.method} onChange={set('method')} placeholder="e.g. Post-campaign online survey of 210 SME owners (12–19 June); call centre enquiry log; tagged coverage in Veer." />
        </Card>

        {canEdit && (
          <div className="flex flex-wrap items-center gap-3">
            <Button disabled={busy}>{busy ? 'Saving…' : 'Save evaluation'}</Button>
            <Button type="button" variant="secondary" disabled={aiBusy} onClick={draftAi}>
              <Sparkles className="h-4 w-4" /> {aiBusy ? 'Drafting…' : 'Draft outtakes, outcomes and impact with AI'}
            </Button>
            <span className="text-xs text-muted-foreground">Outputs are live, so they always match current coverage for this scope. AI drafts only fill empty fields.</span>
          </div>
        )}
      </form>
    </>
  );
}
