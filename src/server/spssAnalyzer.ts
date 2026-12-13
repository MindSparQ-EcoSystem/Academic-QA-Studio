import * as XLSX from 'xlsx';
import { getSpssVersionGuide } from '../shared/academicRules.ts';
import type {
  SpssDataCellError,
  SpssEditorAudit,
  SpssVariableAuditRow,
} from '../types.ts';

export interface VariableStats {
  name: string;
  validN: number;
  missingN: number;
  mean: number;
  median: number;
  mode: number | null;
  stdDev: number;
  min: number;
  max: number;
  outlierCount: number;
  skewness: number;
}

export interface CorrelationPair {
  varA: string;
  varB: string;
  r: number;
  n: number;
  approxP: number;
  significant: boolean;
}

export interface SpssCrossCheckFinding {
  id: string;
  severity: 'critical' | 'major' | 'minor';
  title: string;
  thesisClaim: string;
  datasetValue: string;
  explanation: string;
  spssSteps: string;
}

export interface SpssAnalysisResult {
  fileName: string;
  fileFormat: string;
  rowCount: number;
  columnCount: number;
  numericVariables: VariableStats[];
  cronbachAlpha: {
    alpha: number | null;
    itemCount: number;
    validCases: number;
    interpretation: string;
  };
  correlations: CorrelationPair[];
  crossCheckFindings: SpssCrossCheckFinding[];
  missingDataTotal: number;
  editorAudit?: SpssEditorAudit | null;
}

function computeMean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function computeStdDev(values: number[], mean: number): number {
  if (values.length < 2) return 0;
  const variance =
    values.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / (values.length - 1);
  return Math.sqrt(variance);
}

function computeMedian(sorted: number[]): number {
  if (sorted.length === 0) return 0;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

function computeMode(values: number[]): number | null {
  if (values.length === 0) return null;
  const counts = new Map<number, number>();
  let maxCount = 0;
  let modeVal: number | null = null;
  for (const v of values) {
    const c = (counts.get(v) || 0) + 1;
    counts.set(v, c);
    if (c > maxCount) {
      maxCount = c;
      modeVal = v;
    }
  }
  return maxCount > 1 ? modeVal : null;
}

function computeSkewness(values: number[], mean: number, sd: number): number {
  if (values.length < 3 || sd === 0) return 0;
  const n = values.length;
  const sumCubed = values.reduce((acc, v) => acc + Math.pow((v - mean) / sd, 3), 0);
  return (n / ((n - 1) * (n - 2))) * sumCubed;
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

// Use safe erfc helper in case Math.erfc is unavailable in Node
function safeTwoTailedP(r: number, n: number): number {
  if (n <= 2) return 1;
  if (Math.abs(r) >= 0.9999) return 0.0001;
  const t = Math.abs(r) * Math.sqrt((n - 2) / (1 - r * r));
  const z = t * (1 - 1 / (4 * Math.max(1, n - 2)));
  const pOneTail = 0.5 * erfcApprox(z / Math.SQRT2);
  return Math.max(0.0001, Math.min(1, Number((2 * pOneTail).toFixed(4))));
}

function computeCronbachAlpha(rows: Record<string, unknown>[], numericCols: string[]) {
  // Select scale-like numeric columns (skip obvious ID/Age columns if possible, cap at 15)
  const scaleCols = numericCols
    .filter((c) => !/^(id|respondent|no|sn|index|year)$/i.test(c.trim()))
    .slice(0, 15);
  if (scaleCols.length < 2) {
    return {
      alpha: null,
      itemCount: scaleCols.length,
      validCases: 0,
      interpretation: 'Need at least 2 numeric scale items for Cronbach’s Alpha.',
    };
  }

  const completeRows: number[][] = [];
  for (const row of rows) {
    const vals: number[] = [];
    let allValid = true;
    for (const col of scaleCols) {
      const num = Number(row[col]);
      if (row[col] === '' || row[col] === null || row[col] === undefined || Number.isNaN(num)) {
        allValid = false;
        break;
      }
      vals.push(num);
    }
    if (allValid) completeRows.push(vals);
  }

  const n = completeRows.length;
  const k = scaleCols.length;
  if (n < 3) {
    return {
      alpha: null,
      itemCount: k,
      validCases: n,
      interpretation: 'Insufficient complete cases to calculate Cronbach’s Alpha.',
    };
  }

  let sumItemVar = 0;
  for (let j = 0; j < k; j++) {
    const colVals = completeRows.map((r) => r[j]);
    const mean = computeMean(colVals);
    const variance = colVals.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / (n - 1);
    sumItemVar += variance;
  }

  const totals = completeRows.map((r) => r.reduce((a, b) => a + b, 0));
  const totalMean = computeMean(totals);
  const totalVar = totals.reduce((acc, v) => acc + Math.pow(v - totalMean, 2), 0) / (n - 1);

  if (totalVar === 0) {
    return {
      alpha: 0,
      itemCount: k,
      validCases: n,
      interpretation: 'Zero total variance across items.',
    };
  }

  const alpha = Number(((k / (k - 1)) * (1 - sumItemVar / totalVar)).toFixed(3));
  let interpretation = 'Unacceptable (< .50)';
  if (alpha >= 0.9) interpretation = 'Excellent internal consistency (≥ .90)';
  else if (alpha >= 0.8) interpretation = 'Good internal consistency (.80–.89)';
  else if (alpha >= 0.7) interpretation = 'Acceptable reliability (.70–.79)';
  else if (alpha >= 0.6) interpretation = 'Questionable reliability (.60–.69)';
  else if (alpha >= 0.5) interpretation = 'Poor reliability (.50–.59)';

  return { alpha, itemCount: k, validCases: n, interpretation };
}

export function analyzeTabularDataset(
  buffer: Buffer,
  fileName: string,
  thesisText: string,
  spssVersion: string
): SpssAnalysisResult {
  const ext = (fileName.split('.').pop() || 'csv').toLowerCase();

  if (ext === 'sav') {
    // Parse readable metadata strings from SPSS .sav binary header & guide user cleanly
    const latin = buffer.toString('latin1');
    const isSavHeader = latin.startsWith('$FL2') || latin.startsWith('$FL3');
    const crossCheckFindings: SpssCrossCheckFinding[] = [
      {
        id: 'SPSS-SAV-001',
        severity: 'minor',
        title: isSavHeader
          ? 'Native IBM SPSS .sav Binary File Detected'
          : 'SPSS File Uploaded — Export CSV/XLSX for Full Row-Level Re-Computation',
        thesisClaim: 'Raw SPSS dataset uploaded',
        datasetValue: isSavHeader
          ? `Valid SPSS System File (${(buffer.length / 1024).toFixed(1)} KB)`
          : 'Binary file detected',
        explanation:
          'For exact row-by-row Mean, SD, Cronbach’s Alpha, and Regression cross-validation against your thesis tables, export your .sav file from SPSS as .xlsx or .csv (File > Export > Excel / CSV) and upload it here.',
        spssSteps: `[IBM SPSS Statistics ${spssVersion}]\n1. Open your .sav file in IBM SPSS Statistics ${spssVersion}.\n2. Click File > Export > Excel (.xlsx) or CSV Data (.csv).\n3. Check "Write variable names to spreadsheet" -> Save.\n4. Upload the exported .xlsx/.csv file here for automated row-level verification.`,
      },
    ];
    return {
      fileName,
      fileFormat: 'sav',
      rowCount: 0,
      columnCount: 0,
      numericVariables: [],
      cronbachAlpha: {
        alpha: null,
        itemCount: 0,
        validCases: 0,
        interpretation: 'Export .sav to .xlsx or .csv from SPSS to compute exact Cronbach’s Alpha.',
      },
      correlations: [],
      crossCheckFindings,
      missingDataTotal: 0,
    };
  }

  const workbook = XLSX.read(buffer, { type: 'buffer', sheetRows: 20000, cellFormula: false, cellHTML: false });
  const firstSheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[firstSheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
  const rows = rawRows.map((r) => {
    const clean = Object.create(null) as Record<string, unknown>;
    for (const [k, v] of Object.entries(r)) {
      if (!FORBIDDEN_KEYS.has(k)) clean[k] = v;
    }
    return clean;
  });

  const allCols = rows.length > 0 ? Object.keys(rows[0]).filter((k) => !FORBIDDEN_KEYS.has(k)) : [];
  const numericVariables: VariableStats[] = [];
  let missingDataTotal = 0;

  for (const col of allCols) {
    const nums: number[] = [];
    let missingN = 0;
    for (const row of rows) {
      const raw = row[col];
      if (raw === '' || raw === null || raw === undefined) {
        missingN++;
        continue;
      }
      const parsed = Number(raw);
      if (!Number.isNaN(parsed) && typeof raw !== 'boolean') {
        nums.push(parsed);
      }
    }
    if (nums.length >= Math.max(2, Math.floor(rows.length * 0.5))) {
      missingDataTotal += missingN;
      const sorted = [...nums].sort((a, b) => a - b);
      const mean = computeMean(nums);
      const stdDev = computeStdDev(nums, mean);
      const median = computeMedian(sorted);
      const mode = computeMode(nums);
      const q1 = sorted[Math.floor(sorted.length * 0.25)];
      const q3 = sorted[Math.floor(sorted.length * 0.75)];
      const iqr = q3 - q1;
      const outlierCount = sorted.filter(
        (v) => v < q1 - 1.5 * iqr || v > q3 + 1.5 * iqr
      ).length;
      const skewness = computeSkewness(nums, mean, stdDev);

      numericVariables.push({
        name: col,
        validN: nums.length,
        missingN,
        mean: Number(mean.toFixed(3)),
        median: Number(median.toFixed(3)),
        mode: mode !== null ? Number(mode.toFixed(3)) : null,
        stdDev: Number(stdDev.toFixed(3)),
        min: Number(sorted[0].toFixed(3)),
        max: Number(sorted[sorted.length - 1].toFixed(3)),
        outlierCount,
        skewness: Number(skewness.toFixed(3)),
      });
    }
  }

  const numericColNames = numericVariables.map((v) => v.name);
  const cronbachAlpha = computeCronbachAlpha(rows, numericColNames);

  // Compute Pearson correlations for top numeric study variables (up to 6)
  const corrCols = numericColNames
    .filter((c) => !/^(id|respondent|no|sn|index|year)$/i.test(c.trim()))
    .slice(0, 6);
  const correlations: CorrelationPair[] = [];

  for (let i = 0; i < corrCols.length; i++) {
    for (let j = i + 1; j < corrCols.length; j++) {
      const colA = corrCols[i];
      const colB = corrCols[j];
      const pairs: [number, number][] = [];
      for (const row of rows) {
        const a = Number(row[colA]);
        const b = Number(row[colB]);
        if (
          row[colA] !== '' &&
          row[colB] !== '' &&
          !Number.isNaN(a) &&
          !Number.isNaN(b)
        ) {
          pairs.push([a, b]);
        }
      }
      if (pairs.length >= 3) {
        const meanA = computeMean(pairs.map((p) => p[0]));
        const meanB = computeMean(pairs.map((p) => p[1]));
        let num = 0;
        let denA = 0;
        let denB = 0;
        for (const [a, b] of pairs) {
          const da = a - meanA;
          const db = b - meanB;
          num += da * db;
          denA += da * da;
          denB += db * db;
        }
        const den = Math.sqrt(denA * denB);
        const r = den === 0 ? 0 : Number((num / den).toFixed(3));
        const p = safeTwoTailedP(r, pairs.length);
        correlations.push({
          varA: colA,
          varB: colB,
          r,
          n: pairs.length,
          approxP: p,
          significant: p < 0.05,
        });
      }
    }
  }

  // Cross-validate raw dataset metrics against thesis text claims!
  const crossCheckFindings: SpssCrossCheckFinding[] = [];
  const sampleMatches = Array.from(
    thesisText.matchAll(/\b(?:N\s*=\s*|sample\s+(?:size\s+)?(?:of\s+)?|among\s+)(\d{2,5})\s*(?:respondents|participants|employees|students)?/gi)
  );
  const claimedNs = Array.from(new Set(sampleMatches.map((m) => Number(m[1])))).filter(
    (n) => n >= 10 && n <= 100000
  );

  for (const claimedN of claimedNs) {
    if (rows.length > 0 && claimedN !== rows.length) {
      crossCheckFindings.push({
        id: `SPSS-N-${claimedN}`,
        severity: 'critical',
        title: `Sample Size Mismatch (Thesis N = ${claimedN} vs. Raw Dataset N = ${rows.length})`,
        thesisClaim: `Thesis mentions N = ${claimedN} respondents`,
        datasetValue: `Uploaded dataset contains ${rows.length} rows`,
        explanation: `Your thesis text cites a sample size of ${claimedN}, whereas the uploaded raw dataset (${fileName}) contains ${rows.length} cases. Reconcile distributed vs. valid analyzed responses across Chapter 3 and Chapter 4.`,
        spssSteps: getSpssVersionGuide(spssVersion, 'descriptives'),
      });
    }
  }

  if (missingDataTotal > 0) {
    crossCheckFindings.push({
      id: 'SPSS-MISSING-001',
      severity: 'major',
      title: `Missing Values Detected (${missingDataTotal} missing cells)`,
      thesisClaim: 'Complete dataset assumed unless stated in Chapter 4',
      datasetValue: `${missingDataTotal} missing numeric cells across ${numericVariables.filter((v) => v.missingN > 0).length} variables`,
      explanation:
        'Missing values alter pairwise vs. listwise N in SPSS Correlation and Regression outputs. Document your missing-value handling strategy explicitly in Chapter 3.6 / Chapter 4.1.',
      spssSteps: getSpssVersionGuide(spssVersion, 'missing'),
    });
  }

  const outlierVars = numericVariables.filter((v) => v.outlierCount > 0);
  if (outlierVars.length > 0) {
    crossCheckFindings.push({
      id: 'SPSS-OUTLIER-001',
      severity: 'minor',
      title: `Statistical Outliers Detected in ${outlierVars.length} Variable(s)`,
      thesisClaim: 'Parametric assumptions (Normality & Outliers)',
      datasetValue: outlierVars
        .slice(0, 4)
        .map((v) => `${v.name}: ${v.outlierCount} outlier(s)`)
        .join('; '),
      explanation:
        'Extreme outliers can distort Pearson r and OLS Regression β coefficients. Inspect boxplots and Shapiro-Wilk/Kolmogorov-Smirnov normality tests in SPSS before finalizing Chapter 4.',
      spssSteps: getSpssVersionGuide(spssVersion, 'normality'),
    });
  }

  const alphaMatch = thesisText.match(/Cronbach(?:'s|’s)?\s+alpha\s*(?:of|was|=|:)?\s*0?\.(\d{2,3})/i);
  if (alphaMatch && cronbachAlpha.alpha !== null) {
    const claimedAlpha = Number(`0.${alphaMatch[1]}`);
    if (Math.abs(claimedAlpha - cronbachAlpha.alpha) > 0.05) {
      crossCheckFindings.push({
        id: 'SPSS-ALPHA-001',
        severity: 'critical',
        title: `Cronbach's Alpha Discrepancy (Thesis α = ${claimedAlpha} vs. Computed α = ${cronbachAlpha.alpha})`,
        thesisClaim: `Thesis reports Cronbach's alpha = ${claimedAlpha}`,
        datasetValue: `Overall dataset scale α = ${cronbachAlpha.alpha} (${cronbachAlpha.itemCount} items, N = ${cronbachAlpha.validCases})`,
        explanation:
          'Verify whether Cronbach’s Alpha in your thesis was computed per individual construct rather than all items combined, and confirm no reverse-coded items were missed.',
        spssSteps: getSpssVersionGuide(spssVersion, 'reliability'),
      });
    }
  }

  // Build visual IBM SPSS Variable View + Data View cell-level audit (matching SPSS Statistics Editor)
  const previewRowLimit = Math.min(rows.length, 20);
  const previewColumns = allCols.slice(0, 12);
  const variableRows: SpssVariableAuditRow[] = [];
  const dataCellErrors: SpssDataCellError[] = [];

  for (let cIdx = 0; cIdx < previewColumns.length; cIdx++) {
    const col = previewColumns[cIdx];
    const valuesRaw = rows.map((r) => r[col]);
    const nonEmpty = valuesRaw.filter((v) => v !== '' && v !== null && v !== undefined);
    const numericVals: number[] = [];
    const nonNumericSamples: { rowIndex: number; val: string }[] = [];

    for (let rIdx = 0; rIdx < rows.length; rIdx++) {
      const raw = rows[rIdx][col];
      if (raw === '' || raw === null || raw === undefined) {
        if (rIdx < previewRowLimit) {
          dataCellErrors.push({
            rowIndex: rIdx,
            caseNumber: rIdx + 1,
            colName: col,
            rawValue: '',
            errorType: 'missing_blank',
            message: `Missing Data (blank cell in Case #${rIdx + 1}, column "${col}")`,
            messageNe: `डाटा खाली छ (Row ${rIdx + 1}, "${col}" कोठामा मान लेखिएको छैन)`,
            fixTip: 'Check original questionnaire or define Missing Values (e.g., 999) in SPSS Variable View.',
          });
        }
        continue;
      }
      const num = Number(raw);
      if (!Number.isNaN(num) && typeof raw !== 'boolean' && String(raw).trim() !== '') {
        numericVals.push(num);
      } else {
        nonNumericSamples.push({ rowIndex: rIdx, val: String(raw) });
      }
    }

    const isMostlyNumeric = numericVals.length >= Math.max(2, Math.floor(nonEmpty.length * 0.6));
    const hasMixedString = isMostlyNumeric && nonNumericSamples.length > 0;
    const isIdCol = /^(id|respondent|no|sn|case)/i.test(col.trim());
    const isGenderOrCatCol = /^(gender|sex|department|bank|role|marital|status|category|group)/i.test(col.trim());
    const isAgeOrContinuous = /^(age|income|salary|experience|years|tenure|score|total)/i.test(col.trim());

    // Detect likely 1-5 or 1-7 Likert scale columns (majority of numeric values in [1..7])
    const likertInRange = numericVals.filter((n) => n >= 1 && n <= 7).length;
    const isLikelyLikert =
      !isIdCol &&
      !isGenderOrCatCol &&
      !isAgeOrContinuous &&
      numericVals.length >= 4 &&
      likertInRange >= Math.floor(numericVals.length * 0.8);

    const varErrors: SpssVariableAuditRow['errors'] = [];

    // 1. Invalid variable name (spaces, starts with digit, illegal punctuation)
    if (/\s/.test(col) || /^\d/.test(col) || /[^a-zA-Z0-9_.]/.test(col)) {
      const suggestedName = col.replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_]/g, '').replace(/^(\d)/, 'V_$1');
      varErrors.push({
        field: 'name',
        severity: 'error',
        message: `Illegal Variable Name "${col}" — SPSS does not allow spaces or special characters. Rename to "${suggestedName}".`,
        messageNe: `भेरिएबल नाम "${col}" गलत छ — SPSS मा खाली ठाउँ (space) राख्न मिल्दैन। "${suggestedName}" राख्नुहोस्।`,
        fixTip: `Double-click "${col}" in Variable View → Name and rename to "${suggestedName}".`,
      });
    }

    // 2. Wrong Data Type (String detected inside numeric variable like Age)
    const detectedType: 'Numeric' | 'String' =
      hasMixedString || !isMostlyNumeric ? 'String' : 'Numeric';
    if (hasMixedString) {
      varErrors.push({
        field: 'type',
        severity: 'error',
        message: `Type became "String" because text ("${nonNumericSamples[0].val}") was typed in a numeric column. Must be Numeric!`,
        messageNe: `संख्या हुनुपर्ने "${col}" मा अक्षर ("${nonNumericSamples[0].val}") लेखिएकाले SPSS ले String बनाइदियो। यसलाई Numeric बनाउनुहोस्।`,
        fixTip: `Fix text cell ("${nonNumericSamples[0].val}") in Data View to a number, then set Type → Numeric in Variable View.`,
      });
    }

    // 3. Categorical variable missing Value Labels (e.g., Gender coded 1, 2 with Values = None)
    const uniqueNums = Array.from(new Set(numericVals));
    const missingCatLabels =
      isGenderOrCatCol && isMostlyNumeric && uniqueNums.length >= 2 && uniqueNums.length <= 6;
    if (missingCatLabels) {
      varErrors.push({
        field: 'values',
        severity: 'warning',
        message: `Missing Value Labels for coded categories (${uniqueNums.slice(0, 4).join(', ')}). Define labels like 1=Male, 2=Female.`,
        messageNe: `"${col}" का कोड (${uniqueNums.slice(0, 4).join(', ')}) को नाम (Value Labels) राखिएको छैन। जस्तै 1=Male, 2=Female सेट गर्नुहोस्।`,
        fixTip: 'In Variable View → Values cell → click "..." → add each code and label → click Add → OK.',
      });
    }

    // 4. Wrong Measure (e.g., Age/Continuous defaulted to Nominal because of String typo)
    let measure: 'Scale' | 'Ordinal' | 'Nominal' = 'Scale';
    if (isIdCol || isGenderOrCatCol) measure = 'Nominal';
    else if (hasMixedString && isAgeOrContinuous) {
      measure = 'Nominal';
      varErrors.push({
        field: 'measure',
        severity: 'error',
        message: `Wrong Measure: "${col}" is set to Nominal because of non-numeric text. Continuous variables must be Scale.`,
        messageNe: `गलत Measure: "${col}" Nominal भएको छ। उमेर वा संख्यात्मक डाटा Scale हुनुपर्छ।`,
        fixTip: 'After changing Type to Numeric, change Measure column from Nominal to Scale.',
      });
    } else if (isLikelyLikert) {
      measure = 'Ordinal';
    }

    // Check Data View cells for non-numeric text and out-of-range Likert outliers (e.g. 99 on 1-5 scale)
    for (let rIdx = 0; rIdx < previewRowLimit; rIdx++) {
      const raw = rows[rIdx][col];
      if (raw === '' || raw === null || raw === undefined) continue;
      const num = Number(raw);
      if (isMostlyNumeric && (Number.isNaN(num) || typeof raw === 'boolean')) {
        dataCellErrors.push({
          rowIndex: rIdx,
          caseNumber: rIdx + 1,
          colName: col,
          rawValue: String(raw),
          errorType: 'non_numeric_text',
          message: `Non-numeric text "${String(raw)}" inside numeric column "${col}" (Case #${rIdx + 1})`,
          messageNe: `संख्या लेख्नुपर्ने कोठामा अक्षर "${String(raw)}" लेखिएको छ (Row ${rIdx + 1})`,
          fixTip: `Replace "${String(raw)}" with its numeric value (e.g., 26) in Data View.`,
        });
      } else if (isLikelyLikert && !Number.isNaN(num) && (num > 7 || num < 1)) {
        dataCellErrors.push({
          rowIndex: rIdx,
          caseNumber: rIdx + 1,
          colName: col,
          rawValue: String(raw),
          errorType: 'out_of_range_outlier',
          message: `Out-of-range Likert value "${num}" in "${col}" (Case #${rIdx + 1}). Expected 1–5 scale!`,
          messageNe: `गलत वा अत्यधिक मान "${num}" भेटियो (Row ${rIdx + 1}) — १ देखि ५ को स्केल भित्र हुनुपर्छ।`,
          fixTip: `Verify Case #${rIdx + 1} questionnaire: fix typo or register ${num} as a Missing Value in Variable View.`,
        });
      }
    }

    const humanLabel = col
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    variableRows.push({
      index: cIdx + 1,
      name: col,
      type: detectedType,
      width: detectedType === 'String' ? 14 : 8,
      decimals: detectedType === 'String' ? 0 : isIdCol || isGenderOrCatCol || isAgeOrContinuous ? 0 : 0,
      label: humanLabel,
      values: isLikelyLikert ? '{1, Strongly Disagree}...' : 'None',
      missing: 'None',
      align: detectedType === 'String' ? 'Left' : 'Right',
      measure,
      role: 'Input',
      errors: varErrors,
    });
  }

  const previewRows: Record<string, string>[] = rows.slice(0, previewRowLimit).map((r) => {
    const out: Record<string, string> = {};
    for (const col of previewColumns) {
      const v = r[col];
      out[col] = v === null || v === undefined ? '' : String(v);
    }
    return out;
  });

  const editorAudit: SpssEditorAudit = {
    variableRows,
    previewColumns,
    previewRows,
    dataCellErrors,
    totalVariableErrors: variableRows.reduce((sum, vr) => sum + vr.errors.length, 0),
    totalDataCellErrors: dataCellErrors.length,
  };

  return {
    fileName,
    fileFormat: ext,
    rowCount: rows.length,
    columnCount: allCols.length,
    numericVariables,
    cronbachAlpha,
    correlations,
    crossCheckFindings,
    missingDataTotal,
    editorAudit,
  };
}
