/** Kaplan-Meier estimate on a monthly grid. Pure function, unit-tested. */
export interface KmInput {
  time: number;
  event: boolean;
}

export interface KmCurve {
  n: number;
  events: number;
  medianMonths: number | null;
  /** S(t) at t = 0..horizon months. */
  points: { t: number; s: number }[];
  /** Number still at risk at each 12-month mark. */
  atRisk: { t: number; n: number }[];
}

export function kaplanMeier(rows: KmInput[], horizon = 60): KmCurve {
  const sorted = [...rows].sort((a, b) => a.time - b.time);
  const steps: { t: number; s: number }[] = [];
  let s = 1;
  let atRisk = sorted.length;
  let i = 0;
  while (i < sorted.length) {
    const t = sorted[i].time;
    let d = 0;
    let removed = 0;
    while (i < sorted.length && sorted[i].time === t) {
      if (sorted[i].event) d++;
      removed++;
      i++;
    }
    if (d > 0 && atRisk > 0) {
      s *= 1 - d / atRisk;
      steps.push({ t, s });
    }
    atRisk -= removed;
  }

  const survivalAt = (t: number) => {
    let v = 1;
    for (const st of steps) {
      if (st.t <= t) v = st.s;
      else break;
    }
    return v;
  };
  const median = steps.find((st) => st.s <= 0.5)?.t ?? null;
  const points = Array.from({ length: horizon + 1 }, (_, t) => ({ t, s: survivalAt(t) }));
  const marks = Array.from({ length: Math.floor(horizon / 12) + 1 }, (_, k) => k * 12);
  return {
    n: sorted.length,
    events: sorted.filter((r) => r.event).length,
    medianMonths: median === null ? null : Math.round(median * 10) / 10,
    points,
    atRisk: marks.map((t) => ({ t, n: sorted.filter((r) => r.time >= t).length })),
  };
}
