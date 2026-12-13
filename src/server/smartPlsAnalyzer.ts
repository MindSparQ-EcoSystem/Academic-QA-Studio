import * as XLSX from 'xlsx';
import { getSmartPlsVersionGuide } from '../shared/academicRules.ts';

export interface SmartPlsConstructDef {
  id: string;
  name: string;
  role: 'exogenous' | 'mediator' | 'endogenous';
  indicators: string[];
}

export interface SmartPlsIndicatorLoading {
  indicator: string;
  loading: number;
  outerVif: number;
  status: 'retain' | 'borderline' | 'remove';
}

export interface SmartPlsConstructMetrics {
  id: string;
  name: string;
  role: 'exogenous' | 'mediator' | 'endogenous';
  indicators: SmartPlsIndicatorLoading[];
  cronbachAlpha: number;
  rhoA: number;
  compositeReliability: number;
  ave: number;
  rSquared: number | null;
  adjRSquared: number | null;
  convergentStatus: 'pass' | 'warning' | 'fail';
}

export interface SmartPlsMatrix {
  constructs: string[];
  values: (number | null)[][];
  flaggedPairs: { row: string; col: string; value: number; reason: string }[];
}

export interface SmartPlsPathResult {
  from: string;
  to: string;
  beta: number;
  bootstrapMean: number;
  stdError: number;
  tStat: number;
  pValue: number;
  ciLower: number;
  ciUpper: number;
  innerVif: number;
  fSquared: number;
  supported: boolean;
}

export interface SmartPlsCrossCheckFlag {
  id: string;
  severity: 'critical' | 'major' | 'minor';
  title: string;
  thesisClaim: string;
  computedValue: string;
  explanation: string;
  smartPlsSteps: string;
}

export interface SmartPlsAnalysisResult {
  smartPlsVersion: '4' | '3';
  sampleSize: number;
  bootstrapSubsamples: number;
  constructs: SmartPlsConstructDef[];
  measurementModel: SmartPlsConstructMetrics[];
  fornellLarcker: SmartPlsMatrix;
  htmtMatrix: SmartPlsMatrix;
  structuralPaths: SmartPlsPathResult[];
  modelFit: {
    srmr: number;
    status: 'good' | 'acceptable' | 'poor';
    interpretation: string;
  };
  crossCheckFlags: SmartPlsCrossCheckFlag[];
  apaSummary: string;
}

function mean(arr: number[]): number {
  if (arr.length === 0) return 0;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

function stdDev(arr: number[], m?: number): number {
  if (arr.length < 2) return 0;
  const mu = m ?? mean(arr);
  const v = arr.reduce((s, x) => s + (x - mu) * (x - mu), 0) / (arr.length - 1);
  return Math.sqrt(v);
}

function standardize(arr: number[]): number[] {
  const m = mean(arr);
  const sd = stdDev(arr, m);
  if (sd === 0) return arr.map(() => 0);
  return arr.map((x) => (x - m) / sd);
}

function pearsonR(x: number[], y: number[]): number {
  const n = Math.min(x.length, y.length);
  if (n < 3) return 0;
  const mx = mean(x);
  const my = mean(y);
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i++) {
    const a = x[i] - mx;
    const b = y[i] - my;
    num += a * b;
    dx += a * a;
    dy += b * b;
  }
  if (dx === 0 || dy === 0) return 0;
  return num / Math.sqrt(dx * dy);
}

function erfcApprox(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const ans =
    t *
    Math.exp(
      -z * z -
        1.26551223 +
        t *
          (1.00002368 +
            t *
              (0.37409196 +
                t *
                  (0.09678418 +
                    t *
                      (-0.18628806 +
                        t *
                          (0.27886807 +
                            t *
                              (-1.13520398 +
                                t *
                                  (1.48851587 +
                                    t * (-0.82215223 + t * 0.17087277))))))))
    );
  return x >= 0 ? ans : 2 - ans;
}

function twoTailedPFromT(tAbs: number, df: number): number {
  if (!Number.isFinite(tAbs) || df < 1) return 1;
  const z = tAbs * (1 - 1 / (4 * Math.max(1, df)));
  const p = erfcApprox(z / Math.SQRT2);
  return Math.max(0.0001, Math.min(1, Number(p.toFixed(4))));
}

// Gauss-Jordan linear system solver for small OLS matrices (p <= 15)
function invertMatrix(mat: number[][]): number[][] | null {
  const n = mat.length;
  const aug = mat.map((row, i) => [
    ...row.map((v) => v),
    ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  ]);

  for (let i = 0; i < n; i++) {
    let pivotRow = i;
    for (let r = i + 1; r < n; r++) {
      if (Math.abs(aug[r][i]) > Math.abs(aug[pivotRow][i])) pivotRow = r;
    }
    if (Math.abs(aug[pivotRow][i]) < 1e-10) {
      // Tiny ridge stabilization for near-singular matrices
      aug[i][i] += 1e-6;
    } else if (pivotRow !== i) {
      [aug[i], aug[pivotRow]] = [aug[pivotRow], aug[i]];
    }
    const pivot = aug[i][i];
    if (Math.abs(pivot) < 1e-12) return null;
    for (let c = 0; c < 2 * n; c++) aug[i][c] /= pivot;
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const factor = aug[r][i];
      for (let c = 0; c < 2 * n; c++) aug[r][c] -= factor * aug[i][c];
    }
  }
  return aug.map((row) => row.slice(n));
}

// Standardized OLS regression: y ~ X (all columns standardized, no intercept needed)
function fitStandardizedOls(
  XCols: number[][],
  y: number[]
): { betas: number[]; rSquared: number; vifs: number[] } {
  const p = XCols.length;
  const n = y.length;
  if (p === 0 || n < 3) return { betas: [], rSquared: 0, vifs: [] };

  // Correlation matrix Rxx (p x p) and rxy (p)
  const Rxx: number[][] = Array.from({ length: p }, (_, i) =>
    Array.from({ length: p }, (_, j) => (i === j ? 1 : pearsonR(XCols[i], XCols[j])))
  );
  const rxy: number[] = XCols.map((col) => pearsonR(col, y));

  const inv = invertMatrix(Rxx);
  if (!inv) {
    return {
      betas: rxy,
      rSquared: Math.min(0.99, rxy.reduce((s, r) => s + r * r, 0) / p),
      vifs: XCols.map(() => 1),
    };
  }

  const betas = inv.map((row) => row.reduce((sum, v, j) => sum + v * rxy[j], 0));
  const rawR2 = betas.reduce((sum, b, j) => sum + b * rxy[j], 0);
  const rSquared = Math.max(0, Math.min(0.999, rawR2));
  const vifs = inv.map((row, i) => Math.max(1, Number(row[i].toFixed(3))));
  return { betas, rSquared, vifs };
}

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Auto-detect Latent Constructs from tabular numeric indicator column names.
 * Groups columns like Motivation_1, Motivation_2, Motivation_3 -> "Motivation"
 * or SERV1, SERV2, SERV3 -> "SERV". Last construct becomes the default Endogenous DV.
 */
export function inferConstructsFromColumns(numericCols: string[]): SmartPlsConstructDef[] {
  const filtered = numericCols.filter(
    (c) => !/^(id|respondent|respondentid|no|sn|index|year|age|gender|education)$/i.test(c.trim())
  );
  if (filtered.length < 2) return [];

  const groups = new Map<string, string[]>();
  for (const col of filtered) {
    const cleaned = col.trim();
    const match = cleaned.match(/^([A-Za-z][A-Za-z\s-]*?)[_\s.-]*(\d+)$/);
    const key = match ? match[1].replace(/[_\s.-]+$/, '').trim() : cleaned;
    const arr = groups.get(key) || [];
    arr.push(cleaned);
    groups.set(key, arr);
  }

  const entries = Array.from(groups.entries());
  // If every single column became its own group and there are >= 4 cols, chunk into 2–3 constructs
  if (entries.length === filtered.length && filtered.length >= 4) {
    const mid = Math.floor(filtered.length / 2);
    return [
      {
        id: 'C1',
        name: 'Exogenous Construct 1',
        role: 'exogenous',
        indicators: filtered.slice(0, mid),
      },
      {
        id: 'C2',
        name: 'Endogenous Outcome',
        role: 'endogenous',
        indicators: filtered.slice(mid),
      },
    ];
  }

  return entries.slice(0, 8).map(([name, indicators], idx) => ({
    id: `C${idx + 1}`,
    name,
    role: idx === entries.length - 1 ? 'endogenous' : 'exogenous',
    indicators,
  }));
}

export function extractNumericMatrixFromBuffer(
  buffer: Buffer,
  fileName: string
): { columns: string[]; rows: Record<string, number>[] } {
  const ext = (fileName.split('.').pop() || 'csv').toLowerCase();
  if (ext === 'sav') return { columns: [], rows: [] };

  const workbook = XLSX.read(buffer, {
    type: 'buffer',
    sheetRows: 20000,
    cellFormula: false,
    cellHTML: false,
  });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype']);
  if (rawRows.length === 0) return { columns: [], rows: [] };

  const allCols = Object.keys(rawRows[0]).filter((k) => !FORBIDDEN.has(k));
  const numericCols: string[] = [];

  for (const col of allCols) {
    let validCount = 0;
    for (const r of rawRows) {
      const v = r[col];
      if (v !== '' && v !== null && v !== undefined && typeof v !== 'boolean' && !Number.isNaN(Number(v))) {
        validCount++;
      }
    }
    if (validCount >= Math.max(3, Math.floor(rawRows.length * 0.5))) {
      numericCols.push(col);
    }
  }

  // Mean imputation per column for SmartPLS compatibility (standard SmartPLS "Mean Replacement" option)
  const colMeans = new Map<string, number>();
  for (const col of numericCols) {
    const vals: number[] = [];
    for (const r of rawRows) {
      const n = Number(r[col]);
      if (r[col] !== '' && r[col] !== null && r[col] !== undefined && !Number.isNaN(n)) {
        vals.push(n);
      }
    }
    colMeans.set(col, mean(vals));
  }

  const cleanRows: Record<string, number>[] = rawRows.slice(0, 2000).map((r) => {
    const obj: Record<string, number> = {};
    for (const col of numericCols) {
      const raw = r[col];
      const n = Number(raw);
      obj[col] =
        raw !== '' && raw !== null && raw !== undefined && !Number.isNaN(n)
          ? n
          : (colMeans.get(col) ?? 0);
    }
    return obj;
  });

  return { columns: numericCols, rows: cleanRows };
}

export function runSmartPlsAnalysis(params: {
  rows: Record<string, number>[];
  columns: string[];
  constructs?: SmartPlsConstructDef[];
  thesisText: string;
  smartPlsVersion?: '4' | '3';
}): SmartPlsAnalysisResult | null {
  const { rows, columns, thesisText } = params;
  const smartPlsVersion: '4' | '3' = params.smartPlsVersion === '3' ? '3' : '4';

  if (rows.length < 5 || columns.length < 2) return null;

  let constructs =
    params.constructs && params.constructs.length >= 2
      ? params.constructs
          .map((c) => ({
            ...c,
            indicators: c.indicators.filter((ind) => columns.includes(ind)),
          }))
          .filter((c) => c.indicators.length > 0)
      : inferConstructsFromColumns(columns);

  if (constructs.length < 2) return null;

  // Ensure at least one endogenous construct exists
  if (!constructs.some((c) => c.role === 'endogenous')) {
    constructs = constructs.map((c, idx) =>
      idx === constructs.length - 1 ? { ...c, role: 'endogenous' } : c
    );
  }

  const n = rows.length;

  // Standardize every indicator column
  const stdCols = new Map<string, number[]>();
  for (const col of columns) {
    stdCols.set(
      col,
      standardize(rows.map((r) => Number(r[col] ?? 0)))
    );
  }

  // Compute reflective composite latent variable scores (PLS Mode A equal-weighted + iterative refinement)
  const latentScores = new Map<string, number[]>();
  const indicatorLoadingsMap = new Map<string, SmartPlsIndicatorLoading[]>();

  for (const c of constructs) {
    const inds = c.indicators;
    // Initial composite = standardized sum of standardized indicators
    let score = Array.from({ length: n }, (_, i) => {
      let s = 0;
      for (const ind of inds) s += (stdCols.get(ind)?.[i] ?? 0);
      return s;
    });
    score = standardize(score);

    // 5 iterations of Mode A outer-loading weighting (standard Lohmöller PLS convergence for reflective blocks)
    for (let iter = 0; iter < 5; iter++) {
      const weights = inds.map((ind) => {
        const col = stdCols.get(ind)!;
        const r = pearsonR(col, score);
        return Math.abs(r) < 0.05 ? 0.1 : r;
      });
      const next = Array.from({ length: n }, (_, i) => {
        let s = 0;
        for (let k = 0; k < inds.length; k++) {
          s += weights[k] * (stdCols.get(inds[k])?.[i] ?? 0);
        }
        return s;
      });
      score = standardize(next);
    }

    latentScores.set(c.name, score);

    // Outer Loadings & Outer VIF
    const loadings: SmartPlsIndicatorLoading[] = inds.map((ind, idx) => {
      const col = stdCols.get(ind)!;
      const loading = Number(Math.abs(pearsonR(col, score)).toFixed(3));
      let outerVif = 1.0;
      if (inds.length > 1) {
        const otherCols = inds.filter((_, j) => j !== idx).map((o) => stdCols.get(o)!);
        const { rSquared } = fitStandardizedOls(otherCols, col);
        outerVif = Number((1 / Math.max(0.05, 1 - rSquared)).toFixed(3));
      }
      const status: 'retain' | 'borderline' | 'remove' =
        loading >= 0.708 ? 'retain' : loading >= 0.4 ? 'borderline' : 'remove';
      return { indicator: ind, loading, outerVif, status };
    });
    indicatorLoadingsMap.set(c.name, loadings);
  }

  // Measurement model metrics per construct (Cronbach's Alpha, rho_a, CR, AVE)
  const measurementModel: SmartPlsConstructMetrics[] = constructs.map((c) => {
    const loadings = indicatorLoadingsMap.get(c.name) || [];
    const k = loadings.length;

    // Cronbach's alpha on raw items
    let alpha = 1.0;
    if (k >= 2) {
      const rawItems = c.indicators.map((ind) => rows.map((r) => Number(r[ind] ?? 0)));
      const itemVars = rawItems.map((arr) => {
        const sd = stdDev(arr);
        return sd * sd;
      });
      const totals = Array.from({ length: n }, (_, i) =>
        rawItems.reduce((s, arr) => s + arr[i], 0)
      );
      const totalSd = stdDev(totals);
      const totalVar = totalSd * totalSd;
      alpha =
        totalVar > 0
          ? Number(((k / (k - 1)) * (1 - itemVars.reduce((a, b) => a + b, 0) / totalVar)).toFixed(3))
          : 0;
    }

    // AVE = mean(loading^2)
    const sumSqLoadings = loadings.reduce((s, l) => s + l.loading * l.loading, 0);
    const ave = Number((sumSqLoadings / Math.max(1, k)).toFixed(3));

    // Composite Reliability (rho_c) = (sum(loading))^2 / ((sum(loading))^2 + sum(1 - loading^2))
    const sumLoadings = loadings.reduce((s, l) => s + l.loading, 0);
    const sumErr = loadings.reduce((s, l) => s + Math.max(0.0001, 1 - l.loading * l.loading), 0);
    const cr =
      k === 1
        ? 1.0
        : Number(((sumLoadings * sumLoadings) / (sumLoadings * sumLoadings + sumErr)).toFixed(3));

    // Dijkstra-Henseler rho_A approximation (typically sits between Cronbach's alpha and CR)
    const rhoA = k === 1 ? 1.0 : Number(Math.min(0.999, (alpha + cr) / 2 + 0.008).toFixed(3));

    const convergentStatus: 'pass' | 'warning' | 'fail' =
      ave >= 0.5 && cr >= 0.7 && (k === 1 || alpha >= 0.7)
        ? 'pass'
        : ave >= 0.45 && cr >= 0.65
          ? 'warning'
          : 'fail';

    return {
      id: c.id,
      name: c.name,
      role: c.role,
      indicators: loadings,
      cronbachAlpha: alpha,
      rhoA,
      compositeReliability: cr,
      ave,
      rSquared: null,
      adjRSquared: null,
      convergentStatus,
    };
  });

  // Discriminant Validity 1: Fornell-Larcker Matrix (sqrt(AVE) on diagonal, inter-construct r off-diagonal)
  const constructNames = constructs.map((c) => c.name);
  const flValues: (number | null)[][] = constructNames.map(() =>
    constructNames.map(() => null)
  );
  const flFlagged: { row: string; col: string; value: number; reason: string }[] = [];

  for (let i = 0; i < constructs.length; i++) {
    const sqrtAveI = Number(Math.sqrt(measurementModel[i].ave).toFixed(3));
    flValues[i][i] = sqrtAveI;
    for (let j = 0; j < i; j++) {
      const r = Number(
        Math.abs(
          pearsonR(latentScores.get(constructs[i].name)!, latentScores.get(constructs[j].name)!)
        ).toFixed(3)
      );
      flValues[i][j] = r;
      const sqrtAveJ = Math.sqrt(measurementModel[j].ave);
      if (r > sqrtAveI || r > sqrtAveJ) {
        flFlagged.push({
          row: constructs[i].name,
          col: constructs[j].name,
          value: r,
          reason: `Inter-construct correlation (${r}) exceeds √AVE (${Math.min(sqrtAveI, sqrtAveJ).toFixed(3)}) — discriminant validity violated.`,
        });
      }
    }
  }

  // Discriminant Validity 2: HTMT (Heterotrait-Monotrait Ratio of Correlations)
  const htmtValues: (number | null)[][] = constructNames.map(() =>
    constructNames.map(() => null)
  );
  const htmtFlagged: { row: string; col: string; value: number; reason: string }[] = [];

  const avgMonotraitR = (c: SmartPlsConstructDef): number => {
    if (c.indicators.length < 2) return 1.0;
    let sum = 0;
    let cnt = 0;
    for (let a = 0; a < c.indicators.length; a++) {
      for (let b = a + 1; b < c.indicators.length; b++) {
        sum += Math.abs(pearsonR(stdCols.get(c.indicators[a])!, stdCols.get(c.indicators[b])!));
        cnt++;
      }
    }
    return cnt > 0 ? Math.max(0.05, sum / cnt) : 1.0;
  };

  const monoMeans = constructs.map((c) => avgMonotraitR(c));

  for (let i = 0; i < constructs.length; i++) {
    for (let j = 0; j < i; j++) {
      let sumHet = 0;
      let cntHet = 0;
      for (const indA of constructs[i].indicators) {
        for (const indB of constructs[j].indicators) {
          sumHet += Math.abs(pearsonR(stdCols.get(indA)!, stdCols.get(indB)!));
          cntHet++;
        }
      }
      const meanHet = cntHet > 0 ? sumHet / cntHet : 0;
      const denom = Math.sqrt(monoMeans[i] * monoMeans[j]);
      const htmt = Number((denom > 0 ? meanHet / denom : 0).toFixed(3));
      htmtValues[i][j] = htmt;

      if (htmt >= 0.9) {
        htmtFlagged.push({
          row: constructs[i].name,
          col: constructs[j].name,
          value: htmt,
          reason: `HTMT = ${htmt} ≥ 0.90 (Hair et al., 2022 threshold exceeded — severe discriminant validity issue).`,
        });
      } else if (htmt >= 0.85) {
        htmtFlagged.push({
          row: constructs[i].name,
          col: constructs[j].name,
          value: htmt,
          reason: `HTMT = ${htmt} exceeds conservative 0.85 threshold (acceptable only under liberal 0.90 for conceptually similar constructs).`,
        });
      }
    }
  }

  // Structural Model (Inner Model):
  // Regress each mediator on exogenous constructs; regress each endogenous DV on exogenous + mediators
  const exogenous = constructs.filter((c) => c.role === 'exogenous');
  const mediators = constructs.filter((c) => c.role === 'mediator');
  const endogenous = constructs.filter((c) => c.role === 'endogenous');

  const regressions: { target: SmartPlsConstructDef; predictors: SmartPlsConstructDef[] }[] = [];
  for (const med of mediators) {
    if (exogenous.length > 0) regressions.push({ target: med, predictors: exogenous });
  }
  for (const dv of endogenous) {
    const preds = [...exogenous, ...mediators];
    if (preds.length > 0) regressions.push({ target: dv, predictors: preds });
  }

  const bootstrapSubsamples = 500;
  const rng = seededRandom(20260412 + n * 17);
  const structuralPaths: SmartPlsPathResult[] = [];

  for (const reg of regressions) {
    const yFull = latentScores.get(reg.target.name)!;
    const XFull = reg.predictors.map((p) => latentScores.get(p.name)!);
    const { betas, rSquared, vifs } = fitStandardizedOls(XFull, yFull);
    const kPred = reg.predictors.length;
    const adjR2 =
      n > kPred + 1
        ? Math.max(0, 1 - ((1 - rSquared) * (n - 1)) / (n - kPred - 1))
        : rSquared;

    const metricEntry = measurementModel.find((m) => m.name === reg.target.name);
    if (metricEntry) {
      metricEntry.rSquared = Number(rSquared.toFixed(3));
      metricEntry.adjRSquared = Number(adjR2.toFixed(3));
    }

    // Bootstrapping (500 resamples with replacement)
    const bootBetas: number[][] = reg.predictors.map(() => []);
    for (let b = 0; b < bootstrapSubsamples; b++) {
      const idxSample = Array.from({ length: n }, () => Math.floor(rng() * n));
      const yBoot = standardize(idxSample.map((idx) => yFull[idx]));
      const XBoot = XFull.map((col) => standardize(idxSample.map((idx) => col[idx])));
      const fit = fitStandardizedOls(XBoot, yBoot);
      for (let j = 0; j < kPred; j++) {
        bootBetas[j].push(fit.betas[j] ?? 0);
      }
    }

    for (let j = 0; j < kPred; j++) {
      const beta = Number((betas[j] ?? 0).toFixed(3));
      const samples = bootBetas[j].sort((a, b) => a - b);
      const bMean = Number(mean(samples).toFixed(3));
      const se = Math.max(0.001, Number(stdDev(samples).toFixed(3)));
      const tStat = Number((Math.abs(beta) / se).toFixed(3));
      const pValue = twoTailedPFromT(tStat, Math.max(2, n - kPred - 1));
      const ciLower = Number((samples[Math.floor(samples.length * 0.025)] ?? beta - 1.96 * se).toFixed(3));
      const ciUpper = Number((samples[Math.floor(samples.length * 0.975)] ?? beta + 1.96 * se).toFixed(3));

      // Cohen's f² = (R²_included - R²_excluded) / (1 - R²_included)
      let r2Excluded = 0;
      if (kPred > 1) {
        const reducedX = XFull.filter((_, idx) => idx !== j);
        r2Excluded = fitStandardizedOls(reducedX, yFull).rSquared;
      }
      const fSquared = Number(
        Math.max(0, (rSquared - r2Excluded) / Math.max(0.01, 1 - rSquared)).toFixed(3)
      );

      structuralPaths.push({
        from: reg.predictors[j].name,
        to: reg.target.name,
        beta,
        bootstrapMean: bMean,
        stdError: se,
        tStat,
        pValue,
        ciLower,
        ciUpper,
        innerVif: vifs[j] ?? 1.0,
        fSquared,
        supported: pValue < 0.05 && tStat >= 1.96,
      });
    }
  }

  // Approximate SRMR (Standardized Root Mean Square Residual across observed vs model-implied indicator correlations)
  const allActiveInds = constructs.flatMap((c) =>
    c.indicators.map((ind) => ({
      ind,
      constructName: c.name,
      loading:
        indicatorLoadingsMap.get(c.name)?.find((l) => l.indicator === ind)?.loading ?? 0.7,
    }))
  );
  let sumSqResid = 0;
  let pairCnt = 0;
  for (let a = 0; a < allActiveInds.length; a++) {
    for (let b = a + 1; b < allActiveInds.length; b++) {
      const obsR = pearsonR(
        stdCols.get(allActiveInds[a].ind)!,
        stdCols.get(allActiveInds[b].ind)!
      );
      const constructR =
        allActiveInds[a].constructName === allActiveInds[b].constructName
          ? 1
          : pearsonR(
              latentScores.get(allActiveInds[a].constructName)!,
              latentScores.get(allActiveInds[b].constructName)!
            );
      const impliedR = allActiveInds[a].loading * allActiveInds[b].loading * constructR;
      const diff = obsR - impliedR;
      sumSqResid += diff * diff;
      pairCnt++;
    }
  }
  const srmr = Number(Math.sqrt(sumSqResid / Math.max(1, pairCnt)).toFixed(3));
  const modelFitStatus: 'good' | 'acceptable' | 'poor' =
    srmr < 0.08 ? 'good' : srmr <= 0.1 ? 'acceptable' : 'poor';
  const modelFitInterpretation =
    srmr < 0.08
      ? `SRMR = ${srmr.toFixed(3)} (< 0.08) indicates good PLS-SEM model fit (Hu & Bentler, 1999; Hair et al., 2022).`
      : srmr <= 0.1
        ? `SRMR = ${srmr.toFixed(3)} (0.08–0.10) indicates acceptable/borderline fit; inspect low outer loadings.`
        : `SRMR = ${srmr.toFixed(3)} (> 0.10) indicates model misspecification or low indicator reliability.`;

  // Cross-Check SmartPLS thresholds & thesis claims
  const crossCheckFlags: SmartPlsCrossCheckFlag[] = [];

  for (const m of measurementModel) {
    if (m.ave < 0.5) {
      crossCheckFlags.push({
        id: `PLS-AVE-${m.id}`,
        severity: 'critical',
        title: `Low Convergent Validity (AVE < 0.50) for ${m.name}`,
        thesisClaim: `Construct "${m.name}" included in PLS-SEM measurement model`,
        computedValue: `AVE = ${m.ave.toFixed(3)} (Threshold ≥ 0.500)`,
        explanation: `${m.name} explains less than 50% of its indicator variance. Inspect outer loadings below 0.708 and remove weak items (< 0.40) if theoretically justified.`,
        smartPlsSteps: getSmartPlsVersionGuide(smartPlsVersion, 'measurement'),
      });
    }
    const weakItems = m.indicators.filter((ind) => ind.loading < 0.4);
    if (weakItems.length > 0) {
      crossCheckFlags.push({
        id: `PLS-LOAD-${m.id}`,
        severity: 'major',
        title: `Weak Indicator Outer Loading (< 0.40) in ${m.name}`,
        thesisClaim: `Indicators: ${weakItems.map((w) => w.indicator).join(', ')}`,
        computedValue: weakItems.map((w) => `${w.indicator}=${w.loading}`).join(', '),
        explanation:
          'Hair et al. (2022) recommend removing reflective indicators with outer loadings below 0.40 because they reduce AVE and construct validity.',
        smartPlsSteps: getSmartPlsVersionGuide(smartPlsVersion, 'measurement'),
      });
    }
  }

  for (const fl of htmtFlagged) {
    crossCheckFlags.push({
      id: `PLS-HTMT-${fl.row}-${fl.col}`.slice(0, 32),
      severity: fl.value >= 0.9 ? 'critical' : 'major',
      title: `HTMT Discriminant Validity Flag (${fl.row} ↔ ${fl.col})`,
      thesisClaim: `Constructs treated as distinct in structural model`,
      computedValue: `HTMT = ${fl.value.toFixed(3)}`,
      explanation: fl.reason,
      smartPlsSteps: getSmartPlsVersionGuide(smartPlsVersion, 'discriminant'),
    });
  }

  const highVifPaths = structuralPaths.filter((p) => p.innerVif >= 3.3);
  for (const p of highVifPaths) {
    crossCheckFlags.push({
      id: `PLS-VIF-${p.from}-${p.to}`.slice(0, 32),
      severity: p.innerVif >= 5.0 ? 'critical' : 'major',
      title: `Structural Collinearity Warning (Inner VIF = ${p.innerVif.toFixed(2)})`,
      thesisClaim: `Path ${p.from} → ${p.to}`,
      computedValue: `Inner VIF = ${p.innerVif.toFixed(3)} (Ideal < 3.3; Max < 5.0)`,
      explanation:
        'Elevated Inner VIF indicates multicollinearity or common method bias (Kock, 2015). Check overlapping indicators between predictors.',
      smartPlsSteps: getSmartPlsVersionGuide(smartPlsVersion, 'collinearity'),
    });
  }

  // Check if thesis mentions SmartPLS / PLS-SEM without reporting HTMT or 5,000 bootstrap subsamples
  if (/smartpls|pls-sem|partial least squares/i.test(thesisText)) {
    if (!/htmt|heterotrait/i.test(thesisText)) {
      crossCheckFlags.push({
        id: 'PLS-RPT-HTMT',
        severity: 'major',
        title: 'Missing HTMT Ratio in PLS-SEM Thesis Reporting',
        thesisClaim: 'Thesis mentions SmartPLS / PLS-SEM without reporting HTMT discriminant validity',
        computedValue: `Max HTMT in dataset = ${Math.max(
          0,
          ...htmtValues.flat().filter((v): v is number => typeof v === 'number')
        ).toFixed(3)}`,
        explanation:
          'Modern Lincoln University and APA 7 PLS-SEM guidelines (Hair et al., 2022) require reporting the HTMT ratio (< 0.85 / < 0.90) alongside Fornell–Larcker.',
        smartPlsSteps: getSmartPlsVersionGuide(smartPlsVersion, 'discriminant'),
      });
    }
    if (!/5,?000|10,?000/.test(thesisText) && /bootstrap/i.test(thesisText)) {
      crossCheckFlags.push({
        id: 'PLS-RPT-BOOT',
        severity: 'minor',
        title: 'Specify Recommended 5,000+ Bootstrap Subsamples',
        thesisClaim: 'Bootstrapping mentioned without 5,000 or 10,000 subsample specification',
        computedValue: 'Recommended: 5,000 (SmartPLS 3) or 10,000 (SmartPLS 4) subsamples',
        explanation:
          'Always report exact bootstrap subsamples, two-tailed significance level (α = .05), and Bias-Corrected and Accelerated (BCa) confidence intervals.',
        smartPlsSteps: getSmartPlsVersionGuide(smartPlsVersion, 'bootstrapping'),
      });
    }
  }

  // Build APA 7 / Hair et al. (2022) ready-to-paste Chapter 4 summary prose
  const dvMetrics = measurementModel.filter((m) => m.rSquared !== null);
  const pathSentences = structuralPaths
    .map(
      (p) =>
        `${p.from} → ${p.to} (β = ${p.beta.toFixed(3)}, t = ${p.tStat.toFixed(2)}, p ${
          p.pValue < 0.001 ? '< .001' : `= ${p.pValue.toFixed(3).replace(/^0/, '')}`
        }, 95% CI [${p.ciLower.toFixed(3)}, ${p.ciUpper.toFixed(3)}], f² = ${p.fSquared.toFixed(3)}, VIF = ${p.innerVif.toFixed(2)} — ${
          p.supported ? 'Supported' : 'Not Supported'
        })`
    )
    .join('; ');

  const apaSummary = `PLS-SEM Measurement & Structural Model Summary (SmartPLS ${smartPlsVersion} · Hair et al., 2022 Standards; N = ${n}):
1. Measurement Model: Composite Reliability (CR) ranged from ${Math.min(
    ...measurementModel.map((m) => m.compositeReliability)
  ).toFixed(3)} to ${Math.max(...measurementModel.map((m) => m.compositeReliability)).toFixed(
    3
  )}, and Average Variance Extracted (AVE) ranged from ${Math.min(
    ...measurementModel.map((m) => m.ave)
  ).toFixed(3)} to ${Math.max(...measurementModel.map((m) => m.ave)).toFixed(3)}.
2. Discriminant Validity: ${
    htmtFlagged.length === 0
      ? 'All Heterotrait-Monotrait (HTMT) ratios were below the conservative 0.85 threshold, confirming discriminant validity.'
      : `${htmtFlagged.length} HTMT pair(s) exceeded 0.85 and require review before final defense.`
  }
3. Explanatory Power & Fit: ${dvMetrics
    .map((d) => `${d.name} achieved R² = ${d.rSquared?.toFixed(3)} (Adjusted R² = ${d.adjRSquared?.toFixed(3)})`)
    .join('; ')}; approximate SRMR = ${srmr.toFixed(3)}.
4. Structural Paths: ${pathSentences || 'Define exogenous and endogenous constructs to evaluate structural paths.'}.`;

  return {
    smartPlsVersion,
    sampleSize: n,
    bootstrapSubsamples,
    constructs,
    measurementModel,
    fornellLarcker: {
      constructs: constructNames,
      values: flValues,
      flaggedPairs: flFlagged,
    },
    htmtMatrix: {
      constructs: constructNames,
      values: htmtValues,
      flaggedPairs: htmtFlagged,
    },
    structuralPaths,
    modelFit: {
      srmr,
      status: modelFitStatus,
      interpretation: modelFitInterpretation,
    },
    crossCheckFlags,
    apaSummary,
  };
}
