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

/**
 * Federated survival: each data holder returns a monthly life table (patients at risk at the
 * start of each month, deaths during it) instead of patient rows. Tables add up across data
 * holders, and the combined curve is the product-limit estimate on the monthly grid.
 */
export interface LifeTable {
  n: number;
  /** atRisk[m], deaths[m] for months m = 0..horizon-1 */
  atRisk: number[];
  deaths: number[];
}

export function lifeTable(rows: KmInput[], horizon = 60): LifeTable {
  const atRisk = new Array(horizon).fill(0);
  const deaths = new Array(horizon).fill(0);
  for (const r of rows) {
    const last = Math.min(horizon - 1, Math.floor(r.time));
    for (let m = 0; m <= last; m++) atRisk[m]++;
    if (r.event && r.time < horizon) deaths[Math.floor(r.time)]++;
  }
  return { n: rows.length, atRisk, deaths };
}

export function addLifeTables(tables: LifeTable[]): LifeTable {
  const h = Math.max(0, ...tables.map((t) => t.atRisk.length));
  const sum = (k: "atRisk" | "deaths", m: number) => tables.reduce((a, t) => a + (t[k][m] ?? 0), 0);
  return {
    n: tables.reduce((a, t) => a + t.n, 0),
    atRisk: Array.from({ length: h }, (_, m) => sum("atRisk", m)),
    deaths: Array.from({ length: h }, (_, m) => sum("deaths", m)),
  };
}

/** A survival curve from a (combined) life table, in the same shape as kaplanMeier(). */
export function curveFromLifeTable(lt: LifeTable): KmCurve {
  const h = lt.atRisk.length;
  let s = 1;
  const points = [{ t: 0, s: 1 }];
  let median: number | null = null;
  for (let m = 0; m < h; m++) {
    if (lt.atRisk[m] > 0) s *= 1 - lt.deaths[m] / lt.atRisk[m];
    if (median === null && s <= 0.5) median = m + 1;
    points.push({ t: m + 1, s });
  }
  const marks = Array.from({ length: Math.floor(h / 12) + 1 }, (_, k) => k * 12);
  return {
    n: lt.n,
    events: lt.deaths.reduce((a, b) => a + b, 0),
    medianMonths: median,
    points,
    atRisk: marks.map((t) => ({ t, n: t === 0 ? lt.n : lt.atRisk[t] ?? 0 })),
  };
}
