import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Clock } from 'lucide-react';
import { api, fmtDate } from '../api';
import { Badge, Card, Empty, ErrorBox, Field, Loading, PageHeader, Select, useCan, useEvent, useLoad, useMe } from '../components';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

const STATUS_TONE = (s: string) => (s === 'approved' ? 'ok' : s === 'pending' ? 'warn' : s === 'cancelled' ? '' : 'bad');

export function Approvals() {
  const { me } = useMe();
  const canEdit = useCan('analyst');
  const list = useLoad(() => api('GET', '/approvals'), []);
  const camps = useLoad(() => api('GET', '/campaigns'), []);
  const members = useLoad(() => api('GET', '/workspace/members'), []);
  const [tab, setTab] = useState<'pending' | 'all'>('pending');
  const [err, setErr] = useState<string | null>(null);
  const [f, setF] = useState({ title: '', body: '', campaign_id: '', approver_ids: [] as string[] });
  useEvent(['approval.created', 'approval.updated'], () => list.reload());

  const act = async (fn: () => Promise<unknown>) => {
    try { await fn(); setErr(null); list.reload(); } catch (e) { setErr((e as Error).message); }
  };

  if (list.loading && !list.data) return <Loading />;
  if (list.error || !list.data) return <ErrorBox message={list.error ?? 'Could not load approvals'} />;
  const all = list.data.approvals as any[];
  const pending = all.filter((a) => a.status === 'pending');
  const waitingOnMe = pending.filter((a) => a.can_decide).length;
  const visible = tab === 'pending' ? pending : all;

  return (
    <>
      <PageHeader
        title="Approvals"
        description="Review statements and reports step by step. Only the named approver for the current step can decide."
      />
      <ErrorBox message={err} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-border bg-surface p-1 shadow-card">
          {(['pending', 'all'] as const).map((t) => (
            <Button key={t} size="sm" variant={tab === t ? 'default' : 'ghost'} className="h-8 rounded-lg px-3 capitalize" aria-pressed={tab === t} onClick={() => setTab(t)}>
              {t === 'pending' ? `Pending (${pending.length})` : `All (${all.length})`}
            </Button>
          ))}
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Clock className="h-3.5 w-3.5" />
          {waitingOnMe ? <span className="font-medium text-foreground">{waitingOnMe} waiting on you</span> : <span>Nothing is waiting on you</span>}
        </div>
      </div>

      <Card>
        {visible.length === 0 ? (
          <Empty><CheckCircle2 className="h-5 w-5 opacity-60" /> {tab === 'pending' ? 'No pending approvals. Your queue is clear.' : 'No approval requests yet.'}</Empty>
        ) : visible.map((a) => (
          <div key={a.id} className="story">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="title text-[15px]">{a.title}</span>
                  <Badge tone={STATUS_TONE(a.status)}>{a.status.replace('_', ' ')}</Badge>
                  {a.can_decide && <Badge tone="warn">Waiting on you</Badge>}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                  <span>{a.subject_type === 'report' ? 'Report' : a.subject_type === 'statement' ? 'Statement' : 'Request'}</span>
                  {a.subject_type === 'report' && a.subject_id && <><span>·</span><Link to={`/reports/${a.subject_id}`} className="font-medium">Open report</Link></>}
                  {a.campaign_id && <><span>·</span><Link to={`/campaigns/${a.campaign_id}`} className="font-medium">{a.campaign_name ?? 'Campaign'}</Link></>}
                  <span>·</span>
                  <span>Requested by {a.requested_by_name} · {fmtDate(a.created_at)}</span>
                </div>
              </div>
            </div>

            {a.body && <p className="mb-0 mt-3 whitespace-pre-wrap rounded-lg border border-border bg-surface-2/50 p-3.5 text-sm leading-relaxed">{a.body}</p>}

            <ol className="m-0 mt-3.5 list-none space-y-1.5 p-0">
              {a.steps.map((s: any) => (
                <li key={s.step_order} className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-[10px] font-semibold text-muted-foreground">{s.step_order}</span>
                  <span className="font-medium text-foreground">{s.approver_name}</span>
                  <Badge tone={STATUS_TONE(s.status)}>{s.status.replace('_', ' ')}</Badge>
                  {s.comment && <span className="text-muted-foreground">“{s.comment}”</span>}
                  {s.decided_at && <span className="text-muted-foreground">· {fmtDate(s.decided_at)}</span>}
                </li>
              ))}
            </ol>

            {a.can_decide && a.status === 'pending' && (
              <div className="mt-3.5 flex flex-wrap gap-2">
                <Button size="sm" onClick={() => act(() => api('POST', `/approvals/${a.id}/decide`, { decision: 'approved' }))}>Approve</Button>
                <Button size="sm" variant="secondary" onClick={() => { const comment = window.prompt('What needs to change?'); if (comment) act(() => api('POST', `/approvals/${a.id}/decide`, { decision: 'changes_requested', comment })); }}>Request changes</Button>
                <Button size="sm" variant="destructive" onClick={() => { const comment = window.prompt('Why are you rejecting this?'); if (comment) act(() => api('POST', `/approvals/${a.id}/decide`, { decision: 'rejected', comment })); }}>Reject</Button>
              </div>
            )}
            {a.status === 'pending' && (a.requested_by === me.user.id || me.role === 'manager' || me.role === 'owner') && (
              <div className="mt-2">
                <Button size="sm" variant="ghost" className="h-8 px-2 text-muted-foreground" onClick={() => { if (window.confirm('Cancel this approval request?')) act(() => api('POST', `/approvals/${a.id}/cancel`)); }}>Cancel request</Button>
              </div>
            )}
          </div>
        ))}
      </Card>

      {canEdit && (
        <Card title="New approval request" description="Ask named approvers, in order, to sign off on a statement or message.">
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              act(async () => {
                await api('POST', '/approvals', { title: f.title, body: f.body || null, campaign_id: f.campaign_id || null, approver_ids: f.approver_ids });
                setF({ title: '', body: '', campaign_id: '', approver_ids: [] });
              });
            }}
          >
            <div className="row">
              <Field id="apt" label="Title"><Input id="apt" required maxLength={200} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Holding statement on service outage" /></Field>
              <Field id="apc" label="Campaign (optional)">
                <Select id="apc" value={f.campaign_id} onChange={(v) => setF({ ...f, campaign_id: v })} options={[{ value: '', label: 'None' }, ...(camps.data?.campaigns ?? []).map((c: any) => ({ value: c.id, label: c.name }))]} />
              </Field>
            </div>
            <Field id="apb" label="Text to approve (optional)"><Textarea id="apb" value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} placeholder="Paste the statement or message here." /></Field>
            <div>
              <Label className="mb-s1 block text-[0.85rem] font-normal text-muted-foreground">Approvers, in order (click to add or remove)</Label>
              <div className="flex flex-wrap gap-s2">
                {(members.data?.members ?? []).map((m: any) => {
                  const i = f.approver_ids.indexOf(m.id);
                  return (
                    <Button size="sm" variant={i >= 0 ? 'default' : 'outline'} className="rounded-full" type="button" key={m.id} aria-pressed={i >= 0}
                      onClick={() => setF({ ...f, approver_ids: i >= 0 ? f.approver_ids.filter((x) => x !== m.id) : [...f.approver_ids, m.id] })}>
                      {i >= 0 ? `${i + 1}. ` : ''}{m.name}
                    </Button>
                  );
                })}
              </div>
            </div>
            <div><Button disabled={!f.approver_ids.length}>Send approval request</Button></div>
          </form>
        </Card>
      )}
    </>
  );
}
