import { useState } from 'react';
import { api, fmtDate } from '../api';
import { Activity, Bell, FileText, Layers } from 'lucide-react';
import { Badge, Card, Empty, ErrorBox, LangBadge, Loading, Notice, PageHeader, Stat, useCan, useEvent, useLoad } from '../components';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

export function AiReview() {
  const canRun = useCan('manager');
  const st = useLoad(() => api('GET', '/ai/status'), []);
  const mg = useLoad(() => api('GET', '/ai/merges'), []);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEvent(['ai.done'], () => { st.reload(); mg.reload(); });
  const act = async (fn: () => Promise<any>) => { try { await fn(); setErr(null); st.reload(); mg.reload(); } catch (e) { setErr((e as Error).message); } };
  if (st.loading && !st.data) return <Loading />;
  if (st.error) return <ErrorBox message={st.error} />;
  const s = st.data;
  return (
    <>
      <PageHeader title="AI review" description="Review model suggestions before they affect any count or tag. Every decision stays with a person." />
      <Notice>AI output here is <strong>suggestion only</strong>. It is never counted as measured coverage, and never becomes a sentiment tag or a story merge until a person accepts it. Model self-rated confidence is not a calibrated probability.</Notice>
      <ErrorBox message={err} />
      {info && <Notice role="status">{info}</Notice>}
      {!s.enabled && <Notice>AI is switched off for this workspace. An owner can enable it in Setup after reviewing the data-handling note there.</Notice>}
      <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat value={`${s.used} / ${s.limit}`} label="AI units used today (UTC)" icon={Activity} hint="Resets at 00:00 UTC" />
        <Stat value={s.pending_merges} label="Duplicate suggestions to review" icon={Layers} hint="Accept or reject each pair" />
        <Stat value={s.unprocessed_recent} label="Recent articles not yet processed" icon={FileText} hint="Waiting for the next run" />
        <Stat value={s.recent_failures} label="Model failures, last hour" tone={s.recent_failures ? 'danger' : undefined} icon={Bell} hint={s.recent_failures ? 'Check recent calls below' : 'No failures'} />
      </div>
      <Card title="Run now" actions={canRun && <Button disabled={busy || !s.enabled} onClick={async () => { setBusy(true); setInfo(null); try { const r = await api('POST', '/ai/run'); setInfo(`Processed ${r.processed}: ${r.sentiment} sentiment suggestions, ${r.translated} translations, ${r.merge_suggestions} new duplicate suggestions.`); setErr(null); st.reload(); mg.reload(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } }}>{busy ? 'Working…' : 'Process recent articles'}</Button>}>
        <p className="small muted">Runs automatically after each capture. Provider: <code>{s.provider ?? 'none'}</code>. Duplicate threshold {s.merge_threshold} (uncalibrated; tune on your own labelled pairs). {!s.binding_available && 'Workers AI is not available here. Local preview has no Workers AI binding; it is on when the app runs on Cloudflare with the AI binding.'}</p>
        {s.models?.routing && (
          <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
            {Object.entries(s.models.routing as Record<string, string>).map(([feature, model]) => (
              <div key={feature} className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface-2/50 px-3 py-2">
                <span className="capitalize text-muted-foreground">{feature}</span>
                <code className="text-foreground">{model}</code>
              </div>
            ))}
          </div>
        )}
      </Card>
      <Card title="Possible duplicate stories (including across languages)">
        {mg.error ? <ErrorBox message={mg.error} /> : mg.loading ? <Loading /> : !mg.data?.merges?.length ? <Empty>No suggestions waiting.</Empty> : mg.data.merges.map((m: any) => (
          <div key={m.id} className="story">
            <div className="small muted">Similarity {Math.round(m.score * 100)}% · {m.model}</div>
            {[m.a, m.b].map((x: any, i: number) => <div key={i} className="row"><span className="title">{x.title}</span><span className="small">{x.outlet}</span><LangBadge l={x.language} /></div>)}
            <div className="row">
              <Button onClick={() => act(() => api('POST', `/ai/merges/${m.id}/decide`, { decision: 'accept' }))}>Same story: merge</Button>
              <Button variant="secondary" onClick={() => act(() => api('POST', `/ai/merges/${m.id}/decide`, { decision: 'reject' }))}>Different stories</Button>
            </div>
          </div>))}
        <p className="small muted">Merging is permanent in the interface (it is recorded in the audit trail). Rejected pairs are not suggested again.</p>
      </Card>
      <Card title="Recent model calls">
        <Table><TableHeader><TableRow><TableHead>When</TableHead><TableHead>Feature</TableHead><TableHead>Model</TableHead><TableHead>Items</TableHead><TableHead>Result</TableHead></TableRow></TableHeader><TableBody>
          {s.recent_calls.map((c: any, i: number) => <TableRow key={i}><TableCell className="small">{fmtDate(c.at)}</TableCell><TableCell>{c.feature}</TableCell><TableCell className="small"><code>{c.model}</code></TableCell><TableCell>{c.items}</TableCell><TableCell>{c.ok ? <Badge tone="ok">ok</Badge> : <Badge tone="bad">failed</Badge>} <span className="small muted">{c.error}</span></TableCell></TableRow>)}
        </TableBody></Table>
      </Card>
    </>
  );
}
