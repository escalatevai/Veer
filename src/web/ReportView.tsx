import { Bars, Badge, LangBadge, KindBadge, Notice } from './components';
import { fmtDate, fmtDay, LANG_LABEL, KIND_LABEL } from './api';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

/** Renders a frozen report snapshot. Three visually distinct evidence classes; never blended. */
export function ReportView({ s }: { s: any }) {
  const m = s.coverage.measured;
  const t = s.coverage.analyst_tagged;
  const e = s.coverage.estimated;
  const sov = s.coverage.share_of_voice;
  return (
    <article className="report">
      <header className="mb-4 rounded-2xl border border-border bg-surface p-6 shadow-card">
        <div className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-primary">Coverage report</div>
        <h1 className="mb-2 text-[26px] font-semibold leading-tight tracking-tight">{s.title}</h1>
        <p className="muted m-0 text-sm">
          {s.campaign ? `${s.campaign.name}${s.campaign.client ? ` · ${s.campaign.client}` : ''} · ` : ''}
          {fmtDay(s.period.from)} – {fmtDay(s.period.to)} (Malaysia Time) · Prepared by {s.prepared_by} · Generated {fmtDate(s.generated_at)}
        </p>
        {s.query && <p className="small muted mb-0 mt-2">Search scope: <code>{s.query}</code></p>}
      </header>

      {s.contains_demo_data && (
        <Notice role="note"><strong>Contains sample data.</strong> Some coverage in this report is synthetic demo content and is not real news.</Notice>
      )}
      {s.summary && <section className="card"><h2 style={{ marginTop: 0 }}>Summary</h2><p style={{ whiteSpace: 'pre-wrap' }}>{s.summary}</p></section>}

      <section className="card panel measured">
        <div className="kind mb-3">Measured · counted from captured articles</div>
        <div className="grid">
          <div className="stat"><div className="num">{m.stories}</div><div className="lbl">Unique stories</div></div>
          <div className="stat"><div className="num">{m.articles}</div><div className="lbl">Articles (incl. republished)</div></div>
          <div className="stat"><div className="num">{m.outlets}</div><div className="lbl">Outlets</div></div>
        </div>
        <div className="grid" style={{ marginTop: 16 }}>
          <div><h3>By language (stories)</h3><Bars rows={m.by_language.map((r: any) => ({ label: LANG_LABEL[r.language] ?? r.language, value: r.stories }))} /></div>
          <div><h3>By channel (stories)</h3><Bars rows={m.by_kind.map((r: any) => ({ label: KIND_LABEL[r.kind] ?? r.kind, value: r.stories }))} /></div>
          <div><h3>Top outlets (articles)</h3><Bars rows={m.top_outlets.slice(0, 8).map((r: any) => ({ label: r.outlet, value: r.articles }))} /></div>
        </div>
        {m.timeline.length > 0 && (<><h3>Daily stories</h3><Bars rows={m.timeline.map((r: any) => ({ label: r.day, value: r.stories }))} /></>)}
        <h3>Most widely carried stories</h3>
        <Table>
          <TableHeader><TableRow><TableHead>Headline</TableHead><TableHead>First seen in</TableHead><TableHead>Outlets</TableHead><TableHead>Articles</TableHead></TableRow></TableHeader>
          <TableBody>{m.top_stories.map((x: any) => (
            <TableRow key={x.group_id}>
              <TableCell>{x.url && !x.url.includes('demo.invalid') ? <a href={x.url} target="_blank" rel="noopener noreferrer">{x.title}</a> : x.title}</TableCell>
              <TableCell>{x.first_outlet}</TableCell><TableCell>{x.outlets}</TableCell><TableCell>{x.articles}</TableCell>
            </TableRow>))}</TableBody>
        </Table>
      </section>

      {sov && (
        <section className="card panel measured">
          <div className="kind">Measured · share of voice</div>
          <Bars rows={sov.entities.map((x: any) => ({ label: `${x.name} (${x.share_pct ?? 0}%)`, value: x.stories }))} />
          <p className="small muted">{sov.method}</p>
        </section>
      )}

      <section className="card panel tagged">
        <div className="kind">Analyst-tagged · judged by people</div>
        <p>
          {t.tagged} of {m.articles} articles tagged ({t.tagged_pct ?? 0}%).
          {t.tagged > 0 && <> Positive {t.positive} · Neutral {t.neutral} · Negative {t.negative} · Mixed {t.mixed}.</>}
        </p>
        {t.tagged_pct !== null && t.tagged_pct < 50 && <p className="small" style={{ color: 'var(--color-warn)' }}>Fewer than half of articles are tagged, so these proportions may not represent all coverage.</p>}
        <p className="small muted">{t.note}</p>
      </section>

      <section className="card panel estimated">
        <div className="kind">Estimated · not a measurement</div>
        <p><strong>{e.opportunity_to_see === null ? 'No estimate available' : `≥ ${e.opportunity_to_see.toLocaleString('en-MY')} opportunities to see`}</strong></p>
        <p className="small muted">{e.articles_with_audience_figure} articles had an outlet audience figure; {e.articles_without_audience_figure} did not. {e.note}</p>
      </section>

      {s.amec && (() => {
        const a = s.amec;
        const am = a.outputs.measured;
        const at = a.outputs.analyst_tagged;
        const ae = a.outputs.estimated;
        const block = (label: string, value: string) => (
          <div style={{ marginBottom: 14 }}>
            <h3 style={{ marginBottom: 4 }}>{label}</h3>
            {value ? <p style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{value}</p> : <p className="small muted" style={{ margin: 0 }}>Not recorded.</p>}
          </div>
        );
        return (
          <section className="card">
            <div className="mb-1 flex flex-wrap items-center gap-2">
              <div className="kind" style={{ marginBottom: 0 }}>AMEC evaluation summary</div>
              <Badge tone="tagged">Team entered</Badge>
            </div>
            <h2 style={{ marginTop: 6 }}>{a.title}</h2>
            <p className="small muted">
              {a.campaign ? `${a.campaign} · ` : ''}{a.period.from} → {a.period.to} (Malaysia Time)
              {a.query && <> · Evaluation scope: <code>{a.query}</code></>}
            </p>
            {block('Objective', a.objective)}
            {block('Target audiences and resources', a.audiences)}
            {block('Activities', a.activities)}

            <h3>Outputs (measured from captured coverage)</h3>
            <div className="grid">
              <div className="stat"><div className="num">{am.stories}</div><div className="lbl">Unique stories</div></div>
              <div className="stat"><div className="num">{am.articles}</div><div className="lbl">Articles (incl. republished)</div></div>
              <div className="stat"><div className="num">{am.outlets}</div><div className="lbl">Outlets</div></div>
            </div>
            <div className="grid" style={{ marginTop: 16 }}>
              <div><h3>By language (stories)</h3><Bars rows={am.by_language.map((r: any) => ({ label: LANG_LABEL[r.language] ?? r.language, value: r.stories }))} /></div>
              <div><h3>By channel (stories)</h3><Bars rows={am.by_kind.map((r: any) => ({ label: KIND_LABEL[r.kind] ?? r.kind, value: r.stories }))} /></div>
              <div>
                <h3>Analyst-tagged sentiment</h3>
                {at.tagged > 0
                  ? <p className="small">{at.tagged} of {am.articles} articles tagged ({at.tagged_pct ?? 0}%). Positive {at.positive} · Neutral {at.neutral} · Negative {at.negative} · Mixed {at.mixed}.{at.tagged < am.articles / 2 ? ' Fewer than half of articles are tagged, so these counts may not represent all coverage.' : ''}</p>
                  : <p className="small muted">No analyst sentiment tags in this scope.</p>}
              </div>
            </div>
            {am.top_stories.length > 0 && (
              <>
                <h3>Most widely carried stories</h3>
                <Table>
                  <TableHeader><TableRow><TableHead>Headline</TableHead><TableHead>First seen in</TableHead><TableHead>Outlets</TableHead><TableHead>Articles</TableHead></TableRow></TableHeader>
                  <TableBody>{am.top_stories.slice(0, 5).map((x: any) => (
                    <TableRow key={x.group_id}>
                      <TableCell>{x.url && !x.url.includes('demo.invalid') ? <a href={x.url} target="_blank" rel="noopener noreferrer">{x.title}</a> : x.title}</TableCell>
                      <TableCell>{x.first_outlet}</TableCell><TableCell>{x.outlets}</TableCell><TableCell>{x.articles}</TableCell>
                    </TableRow>))}</TableBody>
                </Table>
              </>
            )}
            <p className="small muted">
              Opportunity-to-see estimate: {ae.opportunity_to_see === null ? 'not available.' : `≥ ${ae.opportunity_to_see.toLocaleString('en-MY')} (a floor; ${ae.articles_without_audience_figure} of ${am.articles} articles have no outlet audience figure).`} {ae.note}
            </p>

            {block('Outtakes', a.outtakes)}
            {block('Outcomes', a.outcomes)}
            {block('Impact', a.impact)}
            {block('Method and sources', a.method)}
            <p className="small muted" style={{ marginBottom: 0 }}>Outtakes, outcomes and impact are entered by the report team. Veer does not measure or verify them.</p>
          </section>
        );
      })()}

      <section className="card">
        <h3 style={{ marginTop: 0 }}>Method & limits</h3>
        <ul className="small muted">{s.methodology.map((x: string) => <li key={x}>{x}</li>)}</ul>
      </section>
    </article>
  );
}

export { Badge, LangBadge, KindBadge };
