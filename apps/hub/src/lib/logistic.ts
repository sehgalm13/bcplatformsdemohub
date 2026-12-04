/** Pure, unit-tested. */

/** Logistic regression on grouped binomial data (Newton-Raphson). Returns [intercept, ...betas] or null. */
export function fitLogistic(groups: { x: number[]; n: number; y: number }[], k: number): number[] | null {
  const p = k + 1;
  // An input that never varies cannot be estimated.
  for (let j = 0; j < k; j++) if (new Set(groups.filter((g) => g.n > 0).map((g) => g.x[j])).size < 2) return null;
  let beta = new Array(p).fill(0);
  for (let iter = 0; iter < 30; iter++) {
    const H = Array.from({ length: p }, () => new Array(p).fill(0));
    const g = new Array(p).fill(0);
    for (const grp of groups) {
      const x = [1, ...grp.x];
      const eta = x.reduce((a, v, j) => a + v * beta[j], 0);
      const mu = 1 / (1 + Math.exp(-eta));
      const w = grp.n * mu * (1 - mu);
      for (let a = 0; a < p; a++) {
        g[a] += x[a] * (grp.y - grp.n * mu);
        for (let b = 0; b < p; b++) H[a][b] += w * x[a] * x[b];
      }
    }
    for (let a = 0; a < p; a++) H[a][a] += 1e-6;
    const step = solve(H, g);
    if (!step) return null;
    beta = beta.map((b, j) => b + step[j]);
    if (step.every((s) => Math.abs(s) < 1e-8)) break;
  }
  return beta.every(Number.isFinite) && beta.every((b) => Math.abs(b) < 20) ? beta : null;
}

function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    if (Math.abs(M[piv][c]) < 1e-12) return null;
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}
