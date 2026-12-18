// Pure scoring for Emerging Stories intelligence. Heuristic, transparent, testable.
// Inputs are measured counts only; sentiment is analyst-tagged only.

export interface StorySignals {
  articles24: number;      // articles in last 24h
  articlesPrev24: number;  // articles in prior 24h
  articles3h: number;      // articles in last 3h
  outlets24: number;       // distinct outlets in last 24h
  languages24: number;     // distinct languages in last 24h
  negative: number;        // analyst-tagged negative (24h)
  tagged: number;          // analyst-tagged total (24h)
  ageHours: number;        // hours since first seen (whole story)
}

export interface StoryScore {
  momentum: number;        // 0..100
  velocity: number;        // articles24 / max(articlesPrev24,1)
  spread: number;          // 0..100
  risk: 'low' | 'medium' | 'high' | 'critical';
  phase: 'emerging' | 'growing' | 'peak' | 'cooling';
  why: string[];
}

const clamp = (n: number, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, n));

export function scoreStory(s: StorySignals): StoryScore {
  const velocity = s.articles24 / Math.max(1, s.articlesPrev24);
  const recentShare = s.articles24 ? s.articles3h / s.articles24 : 0;
  const negShare = s.tagged ? s.negative / s.tagged : 0;

  // Spread: outlets dominate, language spread adds.
  const spread = clamp(Math.round((Math.min(s.outlets24, 12) / 12) * 70 + (Math.min(s.languages24, 4) / 4) * 30));
  // Momentum: volume + speed + recency of burst.
  const volume = clamp(Math.min(s.articles24, 20) / 20 * 45);
  const speed = clamp(Math.min(velocity, 6) / 6 * 35);
  const burst = clamp(recentShare * 20);
  const momentum = clamp(Math.round(volume + speed + burst));

  const why: string[] = [];
  if (s.articles24) why.push(`${s.articles24} articles in 24h`);
  if (velocity >= 2) why.push(`${velocity.toFixed(1)}x vs prior 24h`);
  if (s.outlets24 >= 3) why.push(`${s.outlets24} outlets`);
  if (s.languages24 >= 2) why.push(`${s.languages24} languages`);
  if (s.tagged && negShare >= 0.5) why.push(`${Math.round(negShare * 100)}% analyst-tagged negative (${s.negative}/${s.tagged})`);

  // Risk is a routing heuristic, not a prediction. Negative share weights most.
  let risk: StoryScore['risk'] = 'low';
  const riskPoints = momentum * 0.5 + spread * 0.2 + negShare * 30;
  if (negShare >= 0.6 && s.tagged >= 3 && momentum >= 40) risk = 'critical';
  else if (riskPoints >= 55 || (negShare >= 0.5 && s.tagged >= 2)) risk = 'high';
  else if (riskPoints >= 30) risk = 'medium';

  const phase: StoryScore['phase'] =
    s.ageHours <= 6 && momentum >= 30 ? 'emerging'
    : recentShare >= 0.5 && velocity >= 1.5 ? 'growing'
    : s.articles3h === 0 && s.articles24 > 0 ? 'cooling'
    : 'peak';

  return { momentum, velocity: Math.round(velocity * 10) / 10, spread, risk, phase, why };
}

export function riskAction(risk: StoryScore['risk']): string {
  if (risk === 'critical') return 'Brief the lead now. Check the linked stories before you respond.';
  if (risk === 'high') return 'Prepare a holding line. Review with the lead today.';
  if (risk === 'medium') return 'Watch closely. Tag sentiment to confirm the tone.';
  return 'Monitor. No action needed now.';
}
