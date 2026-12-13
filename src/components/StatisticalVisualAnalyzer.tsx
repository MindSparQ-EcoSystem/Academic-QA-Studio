import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  BarChart3,
  CheckCircle2,
  GitBranch,
  Image as ImageIcon,
  Layers,
  LineChart as LineChartIcon,
  Maximize2,
  Minimize2,
  PieChart as PieChartIcon,
  SlidersHorizontal,
  Sparkles,
  Table as TableIcon,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  AuditSummary,
  DocFlowchartBlock,
  DocImageBlock,
  DocTableBlock,
  DocumentBlock,
  StatisticalChartPoint,
  StatisticalHighlightItem,
  ValidationIssue,
} from '../types';
import type { Lang } from '../shared/academicRules';

interface StatisticalVisualAnalyzerProps {
  lang: Lang;
  blocks: DocumentBlock[];
  plainText: string;
  auditSummary: AuditSummary;
  issues: ValidationIssue[];
  onRunAudit: () => void;
  onOpenSpssTab: () => void;
  auditing: boolean;
}

type CellFlagStatus = 'pass' | 'warning' | 'error' | 'neutral';

interface CellAuditResult {
  status: CellFlagStatus;
  reasonEn?: string;
  reasonNe?: string;
}

interface ParsedTableAudit {
  id: string;
  title: string;
  block: DocTableBlock;
  headers: string[];
  rows: string[][];
  cellAudits: CellAuditResult[][];
  errorCount: number;
  warningCount: number;
  passCount: number;
  summaryIssuesEn: string[];
  summaryIssuesNe: string[];
  derivedChart: StatisticalHighlightItem | null;
}

function getParagraphText(p: { runs: { text: string }[] }): string {
  return p.runs.map((r) => r.text).join('').trim();
}

function parseNumericCell(raw: string): number | null {
  const cleaned = raw
    .replace(/,/g, '')
    .replace(/%$/g, '')
    .replace(/[*†‡]+$/g, '')
    .replace(/^[<>≤≥=≈]\s*/g, '')
    .trim();
  if (!cleaned || !/^-?\d*(\.\d+)?$/.test(cleaned) || cleaned === '.' || cleaned === '-') {
    return null;
  }
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function detectColumnMetricType(header: string): string {
  const h = header.toLowerCase();
  if (/(cronbach|alpha|α|reliability)/.test(h)) return 'alpha';
  if (/(composite|rho_c|rho_a|\bcr\b)/.test(h)) return 'cr';
  if (/(\bave\b|average variance)/.test(h)) return 'ave';
  if (/(loading|factor|outer)/.test(h)) return 'loading';
  if (/(\bvif\b|collinearity)/.test(h)) return 'vif';
  if (/(\bp\b|p-val|sig\.|significance)/.test(h)) return 'pvalue';
  if (/(percent|%|\bpct\b)/.test(h)) return 'percent';
  if (/(mean|\bm\b|avg|average)/.test(h)) return 'mean';
  if (/(\bsd\b|std\.?\s*dev|deviation)/.test(h)) return 'sd';
  if (/(beta|β|path|coeff|\bb\b)/.test(h)) return 'beta';
  if (/(r2|r²|r-square|r square)/.test(h)) return 'r2';
  if (/(\br\b|corr|pearson)/.test(h)) return 'corr';
  if (/(freq|count|\bn\b|respondents|sample)/.test(h)) return 'freq';
  return 'generic';
}

function auditSingleCell(raw: string, metricType: string): CellAuditResult {
  const trimmed = raw.trim();
  if (!trimmed) return { status: 'neutral' };
  const num = parseNumericCell(trimmed);

  // APA 7 p = .000 error detection even if column header is generic
  if (
    metricType === 'pvalue' &&
    (/^\.?000$/.test(trimmed.replace(/^0/, '')) || trimmed === '0.000' || trimmed === '.000')
  ) {
    return {
      status: 'warning',
      reasonEn: 'APA 7 error: never report p = .000 — write p < .001 instead.',
      reasonNe: 'APA 7 त्रुटि: p = .000 नलेख्नुहोस् — p < .001 लेख्नुपर्छ।',
    };
  }

  if (num === null) return { status: 'neutral' };

  if (metricType === 'alpha' || metricType === 'cr') {
    if (num > 1 || num < 0) {
      return {
        status: 'error',
        reasonEn: `Invalid reliability (${num}) — must be between 0 and 1.`,
        reasonNe: `गलत मान (${num}) — Reliability ० देखि १ भित्र हुनुपर्छ।`,
      };
    }
    if (num < 0.7) {
      return {
        status: 'error',
        reasonEn: `Low reliability (${num} < 0.70 threshold). Check weak items in SPSS/SmartPLS.`,
        reasonNe: `कम Reliability (${num} < 0.70)। कमजोर प्रश्न (item) हटाएर पुनः जाँच गर्नुहोस्।`,
      };
    }
    return {
      status: 'pass',
      reasonEn: `Good reliability (${num} ≥ 0.70).`,
      reasonNe: `राम्रो Reliability (${num} ≥ 0.70)।`,
    };
  }

  if (metricType === 'ave') {
    if (num < 0.5) {
      return {
        status: 'error',
        reasonEn: `AVE = ${num} fails convergent validity (< 0.50). Remove lowest outer loading item.`,
        reasonNe: `AVE = ${num} (< 0.50 असफल)। सबैभन्दा कम लोडिङ भएको आइटम हटाउनुहोस्।`,
      };
    }
    return {
      status: 'pass',
      reasonEn: `AVE = ${num} passes convergent validity (≥ 0.50).`,
      reasonNe: `AVE = ${num} (≥ 0.50 सफल)।`,
    };
  }

  if (metricType === 'loading') {
    if (num < 0.7) {
      return {
        status: 'error',
        reasonEn: `Low factor/outer loading (${num} < 0.70). Consider deleting this indicator.`,
        reasonNe: `कम Outer Loading (${num} < 0.70)। यो आइटम हटाउने विचार गर्नुहोस्।`,
      };
    }
    return {
      status: 'pass',
      reasonEn: `Strong loading (${num} ≥ 0.70).`,
      reasonNe: `बलियो Loading (${num} ≥ 0.70)।`,
    };
  }

  if (metricType === 'vif') {
    if (num >= 5.0) {
      return {
        status: 'error',
        reasonEn: `Severe multicollinearity (VIF = ${num} ≥ 5.0)!`,
        reasonNe: `उच्च Multicollinearity समस्या (VIF = ${num} ≥ 5.0)!`,
      };
    }
    if (num >= 3.0) {
      return {
        status: 'warning',
        reasonEn: `Moderate VIF (${num}). SmartPLS ideal threshold is < 3.0.`,
        reasonNe: `मध्यम VIF (${num})। SmartPLS मा < 3.0 हुनु राम्रो मानिन्छ।`,
      };
    }
    return {
      status: 'pass',
      reasonEn: `No collinearity issue (VIF = ${num} < 3.0).`,
      reasonNe: `कुनै Collinearity समस्या छैन (VIF = ${num})।`,
    };
  }

  if (metricType === 'pvalue') {
    if (num > 1 || num < 0) {
      return {
        status: 'error',
        reasonEn: `Impossible p-value (${num}). Must be 0 to 1.`,
        reasonNe: `असम्भव p-value (${num})। ० देखि १ बीच हुनुपर्छ।`,
      };
    }
    if (num <= 0.05) {
      return {
        status: 'pass',
        reasonEn: `Statistically significant (p = ${num} ≤ 0.05).`,
        reasonNe: `तथ्याङ्कीय रूपमा सार्थक / Significant (p = ${num} ≤ 0.05)।`,
      };
    }
    return {
      status: 'warning',
      reasonEn: `Not significant (p = ${num} > 0.05) — report hypothesis as Not Supported.`,
      reasonNe: `Insignificant (p = ${num} > 0.05) — Hypothesis Not Supported भनी स्पष्ट लेख्नुहोस्।`,
    };
  }

  if (metricType === 'corr') {
    if (Math.abs(num) > 1.0) {
      return {
        status: 'error',
        reasonEn: `Correlation r = ${num} cannot exceed ±1.00!`,
        reasonNe: `Correlation r = ${num} कहिल्यै ±1.00 भन्दा बढी हुँदैन!`,
      };
    }
  }

  return { status: 'neutral' };
}

function analyzeThesisTables(blocks: DocumentBlock[]): ParsedTableAudit[] {
  const results: ParsedTableAudit[] = [];

  blocks.forEach((block, blockIdx) => {
    if (block.type !== 'table' || block.rows.length < 2) return;

    // Look for nearest previous paragraph as Table Title (e.g. "Table 4.1 ...")
    let title = `Table ${results.length + 1}`;
    for (let pIdx = blockIdx - 1; pIdx >= Math.max(0, blockIdx - 3); pIdx--) {
      const prev = blocks[pIdx];
      if (prev.type === 'paragraph') {
        const txt = getParagraphText(prev);
        if (txt.length >= 4 && txt.length <= 160) {
          title = txt;
          break;
        }
      }
    }

    const matrix = block.rows.map((r) =>
      r.map((c) => c.paragraphs.map((p) => getParagraphText(p)).join(' ').trim())
    );
    const headers = matrix[0] || [];
    const bodyRows = matrix.slice(1);
    const colTypes = headers.map((h) => detectColumnMetricType(h));

    const cellAudits: CellAuditResult[][] = [
      headers.map(() => ({ status: 'neutral' })),
      ...bodyRows.map((row) =>
        row.map((cell, cIdx) => auditSingleCell(cell, colTypes[cIdx] || 'generic'))
      ),
    ];

    const summaryIssuesEn: string[] = [];
    const summaryIssuesNe: string[] = [];

    // Check percentage column sums (excluding "Total" row)
    colTypes.forEach((ct, cIdx) => {
      if (ct === 'percent') {
        let sum = 0;
        let count = 0;
        bodyRows.forEach((row) => {
          const firstCell = (row[0] || '').toLowerCase();
          if (/^(total|sum|overall)/.test(firstCell)) return;
          const v = parseNumericCell(row[cIdx] || '');
          if (v !== null) {
            sum += v;
            count++;
          }
        });
        if (count >= 2 && Math.abs(sum - 100) > 1.2) {
          summaryIssuesEn.push(
            `Column "${headers[cIdx]}" percentages sum to ${sum.toFixed(1)}% instead of 100.0%.`
          );
          summaryIssuesNe.push(
            `"${headers[cIdx]}" कोलमको प्रतिशत जम्मा ${sum.toFixed(1)}% भयो (१००.०% हुनुपर्छ)।`
          );
        }
      }
    });

    // Check SD > Mean anomaly on Likert-style tables
    const meanCol = colTypes.indexOf('mean');
    const sdCol = colTypes.indexOf('sd');
    if (meanCol !== -1 && sdCol !== -1) {
      bodyRows.forEach((row, rIdx) => {
        const mVal = parseNumericCell(row[meanCol] || '');
        const sdVal = parseNumericCell(row[sdCol] || '');
        if (mVal !== null && sdVal !== null && mVal > 0 && sdVal > mVal) {
          cellAudits[rIdx + 1][sdCol] = {
            status: 'warning',
            reasonEn: `SD (${sdVal}) is larger than Mean (${mVal}) — check for skewed data or outliers.`,
            reasonNe: `SD (${sdVal}) Mean (${mVal}) भन्दा ठूलो छ — डाटामा Outlier वा त्रुटि छ कि जाँच गर्नुहोस्।`,
          };
        }
      });
    }

    let errorCount = 0;
    let warningCount = 0;
    let passCount = 0;
    cellAudits.forEach((row) =>
      row.forEach((c) => {
        if (c.status === 'error') errorCount++;
        else if (c.status === 'warning') warningCount++;
        else if (c.status === 'pass') passCount++;
      })
    );

    if (errorCount > 0) {
      summaryIssuesEn.push(`${errorCount} cell(s) fail statistical thresholds (highlighted in red).`);
      summaryIssuesNe.push(`${errorCount} वटा मान स्टाटिस्टिकल मापदण्डभन्दा बाहिर छन् (रातो हाइलाइट हेर्नुहोस्)।`);
    }
    if (warningCount > 0) {
      summaryIssuesEn.push(`${warningCount} cell(s) need APA 7 or borderline attention (highlighted in amber).`);
      summaryIssuesNe.push(`${warningCount} वटा मानमा APA 7 वा सिमान्त सुधार आवश्यक छ (पहेँलो हाइलाइट हेर्नुहोस्)।`);
    }

    // Build an automatic visual chart from the first strong numeric column!
    let chartColIdx = -1;
    const priorityOrder = ['alpha', 'ave', 'loading', 'vif', 'beta', 'mean', 'percent', 'freq', 'r2', 'corr', 'generic'];
    for (const targetType of priorityOrder) {
      const idx = colTypes.findIndex((ct, i) => {
        if (i === 0) return false;
        if (ct !== targetType) return false;
        const validNums = bodyRows.filter((r) => parseNumericCell(r[i] || '') !== null).length;
        return validNums >= 2;
      });
      if (idx !== -1) {
        chartColIdx = idx;
        break;
      }
    }

    let derivedChart: StatisticalHighlightItem | null = null;
    if (chartColIdx !== -1) {
      const metricType = colTypes[chartColIdx];
      const points: StatisticalChartPoint[] = [];
      bodyRows.forEach((row, rIdx) => {
        const label = (row[0] || `Row ${rIdx + 1}`).trim();
        if (/^(total|sum)$/i.test(label)) return;
        const val = parseNumericCell(row[chartColIdx] || '');
        if (val === null) return;
        const audit = cellAudits[rIdx + 1]?.[chartColIdx];
        points.push({
          label: label.length > 26 ? `${label.slice(0, 24)}…` : label,
          value: val,
          secondaryValue:
            metricType === 'mean' && sdCol !== -1
              ? parseNumericCell(row[sdCol] || '') ?? undefined
              : undefined,
          status: audit?.status === 'neutral' ? 'pass' : audit?.status || 'pass',
          note: audit?.reasonEn,
        });
      });

      if (points.length >= 2) {
        let thresholdValue: number | undefined;
        let thresholdLabel: string | undefined;
        if (metricType === 'alpha' || metricType === 'cr' || metricType === 'loading') {
          thresholdValue = 0.7;
          thresholdLabel = 'Min Standard (0.70)';
        } else if (metricType === 'ave') {
          thresholdValue = 0.5;
          thresholdLabel = 'AVE Threshold (0.50)';
        } else if (metricType === 'vif') {
          thresholdValue = 5.0;
          thresholdLabel = 'Max VIF Limit (5.0)';
        } else if (metricType === 'mean') {
          const maxV = Math.max(...points.map((p) => p.value));
          if (maxV <= 5.5) {
            thresholdValue = 3.0;
            thresholdLabel = 'Neutral Midpoint (3.0)';
          }
        }

        const chartType: StatisticalHighlightItem['chartType'] =
          metricType === 'percent' && points.length <= 7
            ? 'pie'
            : points.length > 6
              ? 'horizontal_bar'
              : 'bar';

        derivedChart = {
          id: `table-chart-${results.length + 1}`,
          title: `${title} — ${headers[chartColIdx] || 'Values'}`,
          sectionName: title,
          chartType,
          metricLabel: headers[chartColIdx] || 'Value',
          status: errorCount > 0 ? 'error' : warningCount > 0 ? 'warning' : 'pass',
          thresholdLabel,
          thresholdValue,
          explanation:
            summaryIssuesEn[0] ||
            `Visual chart generated directly from "${title}" (${points.length} items plotted for instant inspection).`,
          explanationNe:
            summaryIssuesNe[0] ||
            `"${title}" बाट सिधै तयार पारिएको भिजुअल ग्राफ (${points.length} वटा मान तुलना गरिएको छ)।`,
          fixGuide:
            errorCount > 0
              ? 'Inspect the red-highlighted bars/cells above, verify the calculation in IBM SPSS or SmartPLS, and update both the table and Chapter 4 interpretation.'
              : 'Verify APA 7 italics (M, SD, N, p, α), 2-decimal rounding, and clear horizontal-only borders before final export.',
          fixGuideNe:
            errorCount > 0
              ? 'रातो रङमा हाइलाइट भएका बार र सेलहरू IBM SPSS वा SmartPLS मा पुनः जाँच गरी टेबल र Chapter 4 व्याख्या दुवै सच्याउनुहोस्।'
              : 'APA 7 अनुसार M, SD, N, p, α इटालिकमा र दशमलवपछि २ अङ्क मिलेको यकिन गर्नुहोस्।',
          dataPoints: points.slice(0, 14),
        };
      }
    }

    results.push({
      id: block.id || `tbl-${results.length + 1}`,
      title,
      block,
      headers,
      rows: bodyRows,
      cellAudits,
      errorCount,
      warningCount,
      passCount,
      summaryIssuesEn,
      summaryIssuesNe,
      derivedChart,
    });
  });

  return results;
}

// Fallback extractor: scans thesis prose for reported statistical metrics (Alpha, AVE, VIF, Beta, R2, Mean)
function extractProseStatCharts(plainText: string): StatisticalHighlightItem[] {
  if (!plainText) return [];
  const charts: StatisticalHighlightItem[] = [];

  const alphaPoints: StatisticalChartPoint[] = [];
  const alphaRegex = /([A-Za-z][A-Za-z\s]{2,28})[:\-–]?\s*(?:cronbach'?s\s*)?(?:alpha|α)\s*(?:=|of|is)?\s*(0?\.\d{2,4})/gi;
  let m: RegExpExecArray | null;
  while ((m = alphaRegex.exec(plainText)) !== null && alphaPoints.length < 10) {
    const label = m[1].trim().split(/\s+/).slice(-3).join(' ');
    const val = Number(m[2]);
    if (Number.isFinite(val) && val > 0 && val <= 1) {
      alphaPoints.push({
        label,
        value: val,
        status: val < 0.7 ? 'error' : 'pass',
        note: val < 0.7 ? 'Below 0.70 reliability cutoff' : 'Acceptable reliability',
      });
    }
  }
  if (alphaPoints.length >= 2) {
    const hasErr = alphaPoints.some((p) => p.status === 'error');
    charts.push({
      id: 'prose-alpha',
      title: "Extracted Cronbach's Alpha (α) Values from Manuscript",
      sectionName: 'Reliability Analysis',
      chartType: 'bar',
      metricLabel: "Cronbach's α",
      status: hasErr ? 'error' : 'pass',
      thresholdLabel: 'Minimum Standard (0.70)',
      thresholdValue: 0.7,
      explanation: hasErr
        ? 'One or more reliability values detected in text fall below the 0.70 academic standard.'
        : 'All detected reliability coefficients meet or exceed the 0.70 threshold.',
      explanationNe: hasErr
        ? 'थेसिसमा भेटिएका केही Cronbach’s Alpha मान ०.७० भन्दा कम छन् — रातो बार हेर्नुहोस्।'
        : 'भेटिएका सबै Cronbach’s Alpha मान ०.७० वा सोभन्दा माथि छन्।',
      fixGuide:
        'In IBM SPSS: Analyze → Scale → Reliability Analysis → Statistics → check "Scale if item deleted".',
      fixGuideNe:
        'IBM SPSS मा Analyze → Scale → Reliability Analysis → "Scale if item deleted" बाट कमजोर प्रश्न पत्ता लगाउनुहोस्।',
      dataPoints: alphaPoints,
    });
  }

  const meanPoints: StatisticalChartPoint[] = [];
  const meanRegex = /([A-Za-z][A-Za-z\s]{2,28})\s*\(\s*(?:M|Mean)\s*=\s*(\d+\.\d{1,3})\s*(?:,\s*(?:SD)\s*=\s*(\d+\.\d{1,3}))?\s*\)/gi;
  while ((m = meanRegex.exec(plainText)) !== null && meanPoints.length < 10) {
    const label = m[1].trim().split(/\s+/).slice(-3).join(' ');
    const val = Number(m[2]);
    const sd = m[3] ? Number(m[3]) : undefined;
    if (Number.isFinite(val)) {
      meanPoints.push({
        label,
        value: val,
        secondaryValue: sd,
        status: sd !== undefined && sd > val ? 'warning' : 'pass',
        note: sd !== undefined ? `M = ${val}, SD = ${sd}` : `M = ${val}`,
      });
    }
  }
  if (meanPoints.length >= 2) {
    charts.push({
      id: 'prose-means',
      title: 'Descriptive Means (M & SD) Reported in Text',
      sectionName: 'Descriptive Statistics',
      chartType: 'bar',
      metricLabel: 'Mean Score',
      status: meanPoints.some((p) => p.status === 'warning') ? 'warning' : 'pass',
      thresholdLabel: Math.max(...meanPoints.map((p) => p.value)) <= 5.5 ? 'Neutral (3.0)' : undefined,
      thresholdValue: Math.max(...meanPoints.map((p) => p.value)) <= 5.5 ? 3.0 : undefined,
      explanation: 'Extracted descriptive Mean & SD values reported across your thesis chapters.',
      explanationNe: 'तपाईंको थेसिसमा उल्लेख गरिएका Mean र SD मानहरूको तुलनात्मक बार डाइग्राम।',
      fixGuide: 'Ensure all reported Mean & SD values match your SPSS Descriptive Statistics table exactly.',
      fixGuideNe: 'यी सबै Mean र SD मानहरू SPSS आउटपुट टेबलसँग ठ्याक्कै मिलेको यकिन गर्नुहोस्।',
      dataPoints: meanPoints,
    });
  }

  return charts;
}

const PIE_COLORS = [
  '#1E3A5F',
  '#0F766E',
  '#D97706',
  '#2563EB',
  '#7C3AED',
  '#059669',
  '#DC2626',
  '#475569',
];

interface InteractiveChartCardProps {
  lang: Lang;
  item: StatisticalHighlightItem;
  defaultHeight: number;
  globalFullWidth: boolean;
}

const InteractiveChartCard: React.FC<InteractiveChartCardProps> = ({
  lang,
  item,
  defaultHeight,
  globalFullWidth,
}) => {
  const [chartType, setChartType] = useState<StatisticalHighlightItem['chartType']>(item.chartType);
  const [heightOffset, setHeightOffset] = useState<number>(0);
  const [expanded, setExpanded] = useState<boolean>(false);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const chartHeight = Math.max(200, Math.min(540, defaultHeight + heightOffset));
  const isFullWidth = globalFullWidth || expanded;
  const points = item.dataPoints || [];
  const maxVal = Math.max(
    ...points.map((p) => Math.abs(p.value)),
    item.thresholdValue ?? 0,
    1
  );
  const yMax = maxVal * 1.18;

  const getPointColor = (p: StatisticalChartPoint, idx: number) => {
    if (p.status === 'error') return '#DC2626';
    if (p.status === 'warning') return '#D97706';
    if (chartType === 'pie') return PIE_COLORS[idx % PIE_COLORS.length];
    return '#1E3A5F';
  };

  const activePoint = hoveredIdx !== null ? points[hoveredIdx] : null;
  const totalPie = points.reduce((acc, p) => acc + Math.max(0, p.value), 0) || 1;

  return (
    <div
      className={`bg-white border rounded-xl overflow-hidden shadow-xs flex flex-col ${
        isFullWidth ? 'lg:col-span-2' : ''
      } ${
        item.status === 'error'
          ? 'border-red-300'
          : item.status === 'warning'
            ? 'border-amber-300'
            : 'border-slate-200'
      }`}
    >
      {/* Header + Chart Type Switcher + Resizer Controls */}
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded border ${
                item.status === 'error'
                  ? 'bg-red-50 text-red-800 border-red-200'
                  : item.status === 'warning'
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : 'bg-emerald-50 text-emerald-800 border-emerald-200'
              }`}
            >
              {item.status === 'error' ? (
                <XCircle className="w-3 h-3" />
              ) : item.status === 'warning' ? (
                <AlertTriangle className="w-3 h-3" />
              ) : (
                <CheckCircle2 className="w-3 h-3" />
              )}
              {item.status === 'error'
                ? lang === 'ne'
                  ? 'गल्ती भेटियो'
                  : 'Issue Flagged'
                : item.status === 'warning'
                  ? lang === 'ne'
                    ? 'ध्यान दिनुहोस्'
                    : 'Check Needed'
                  : lang === 'ne'
                    ? 'मापदण्ड मिल्यो'
                    : 'Verified'}
            </span>
            <span className="text-[11px] text-slate-500 truncate">{item.sectionName}</span>
          </div>
          <h4 className="text-sm font-semibold text-slate-900 mt-1 leading-snug">{item.title}</h4>
        </div>

        {/* Chart Type + Size Resizer Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex p-0.5 bg-slate-200/80 rounded-md">
            {(
              [
                { id: 'bar', icon: BarChart3, label: 'Bar' },
                { id: 'horizontal_bar', icon: Layers, label: 'H-Bar' },
                { id: 'line', icon: LineChartIcon, label: 'Line' },
                { id: 'pie', icon: PieChartIcon, label: 'Pie' },
              ] as const
            ).map((btn) => {
              const Icon = btn.icon;
              return (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => setChartType(btn.id)}
                  title={btn.label}
                  className={`px-2 py-1 text-[11px] font-medium rounded inline-flex items-center gap-1 transition-colors ${
                    chartType === btn.id
                      ? 'bg-white text-[#1E3A5F] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-3 h-3" />
                  <span className="hidden sm:inline">{btn.label}</span>
                </button>
              );
            })}
          </div>

          <div className="inline-flex items-center border border-slate-300 rounded-md bg-white overflow-hidden">
            <button
              type="button"
              onClick={() => setHeightOffset((h) => Math.max(-100, h - 50))}
              className="px-1.5 py-1 text-slate-600 hover:bg-slate-100"
              title={lang === 'ne' ? 'सानो बनाउनुहोस्' : 'Make chart smaller'}
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-1.5 text-[10px] font-mono text-slate-600 border-x border-slate-200">
              {chartHeight}px
            </span>
            <button
              type="button"
              onClick={() => setHeightOffset((h) => Math.min(240, h + 50))}
              className="px-1.5 py-1 text-slate-600 hover:bg-slate-100"
              title={lang === 'ne' ? 'ठूलो बनाउनुहोस्' : 'Make chart larger'}
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="p-1.5 text-slate-600 bg-white border border-slate-300 rounded-md hover:bg-slate-100"
            title={expanded ? 'Compact Width' : 'Full Width'}
          >
            {expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Interactive SVG Visualization Area */}
      <div className="p-4 bg-white">
        {chartType === 'bar' && (
          <div style={{ height: `${chartHeight}px` }} className="w-full relative">
            <svg
              viewBox={`0 0 ${Math.max(460, points.length * 76)} ${chartHeight}`}
              className="w-full h-full overflow-visible"
              role="img"
              aria-label={item.title}
            >
              {/* Horizontal Grid Lines */}
              {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                const topPad = 24;
                const botPad = 52;
                const plotH = chartHeight - topPad - botPad;
                const y = topPad + plotH * (1 - frac);
                const val = yMax * frac;
                return (
                  <g key={frac}>
                    <line
                      x1={44}
                      x2={Math.max(460, points.length * 76) - 16}
                      y1={y}
                      y2={y}
                      stroke="#E2E8F0"
                      strokeDasharray={frac === 0 ? undefined : '3 3'}
                    />
                    <text x={38} y={y + 3} textAnchor="end" fontSize={10} fill="#64748B">
                      {val >= 10 ? val.toFixed(0) : val.toFixed(2)}
                    </text>
                  </g>
                );
              })}

              {/* Threshold Reference Line (e.g., Alpha 0.70, AVE 0.50, VIF 5.0) */}
              {item.thresholdValue !== undefined && item.thresholdValue <= yMax && (() => {
                const topPad = 24;
                const botPad = 52;
                const plotH = chartHeight - topPad - botPad;
                const ty = topPad + plotH * (1 - item.thresholdValue / yMax);
                const svgW = Math.max(460, points.length * 76);
                return (
                  <g>
                    <line
                      x1={44}
                      x2={svgW - 16}
                      y1={ty}
                      y2={ty}
                      stroke="#DC2626"
                      strokeWidth={1.5}
                      strokeDasharray="6 4"
                    />
                    <rect x={svgW - 150} y={ty - 16} width={132} height={15} rx={3} fill="#FEF2F2" stroke="#FCA5A5" />
                    <text x={svgW - 84} y={ty - 5} textAnchor="middle" fontSize={9.5} fontWeight={700} fill="#B91C1C">
                      {item.thresholdLabel || `Threshold: ${item.thresholdValue}`}
                    </text>
                  </g>
                );
              })()}

              {/* Bars */}
              {points.map((pt, idx) => {
                const svgW = Math.max(460, points.length * 76);
                const plotW = svgW - 64;
                const topPad = 24;
                const botPad = 52;
                const plotH = chartHeight - topPad - botPad;
                const slotW = plotW / Math.max(1, points.length);
                const barW = Math.min(46, Math.max(20, slotW * 0.56));
                const x = 48 + idx * slotW + (slotW - barW) / 2;
                const barH = Math.max(4, (Math.abs(pt.value) / yMax) * plotH);
                const y = topPad + plotH - barH;
                const fill = getPointColor(pt, idx);
                const isHov = hoveredIdx === idx;

                return (
                  <g
                    key={idx}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={x}
                      y={y}
                      width={barW}
                      height={barH}
                      rx={4}
                      fill={fill}
                      opacity={isHov ? 1 : 0.88}
                      stroke={isHov ? '#0F172A' : 'none'}
                      strokeWidth={isHov ? 1.5 : 0}
                    />
                    <text
                      x={x + barW / 2}
                      y={y - 6}
                      textAnchor="middle"
                      fontSize={10.5}
                      fontWeight={700}
                      fill={pt.status === 'error' ? '#B91C1C' : '#0F172A'}
                    >
                      {pt.value}
                      {pt.status === 'error' ? ' ✗' : ''}
                    </text>
                    <text
                      x={x + barW / 2}
                      y={topPad + plotH + 16}
                      textAnchor="middle"
                      fontSize={10}
                      fill="#334155"
                    >
                      {pt.label.length > 13 ? `${pt.label.slice(0, 12)}…` : pt.label}
                    </text>
                    {pt.secondaryValue !== undefined && (
                      <text
                        x={x + barW / 2}
                        y={topPad + plotH + 30}
                        textAnchor="middle"
                        fontSize={9}
                        fill="#64748B"
                      >
                        SD {pt.secondaryValue}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        )}

        {chartType === 'horizontal_bar' && (
          <div
            style={{ minHeight: `${chartHeight}px` }}
            className="space-y-2.5 flex flex-col justify-center"
          >
            {points.map((pt, idx) => {
              const pct = Math.min(100, Math.max(3, (Math.abs(pt.value) / yMax) * 100));
              const fill = getPointColor(pt, idx);
              return (
                <div
                  key={idx}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  className={`p-1.5 rounded-md transition-colors ${
                    hoveredIdx === idx ? 'bg-slate-50' : ''
                  }`}
                >
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-medium text-slate-800 truncate pr-2">{pt.label}</span>
                    <span
                      className={`font-mono font-bold shrink-0 ${
                        pt.status === 'error'
                          ? 'text-red-700'
                          : pt.status === 'warning'
                            ? 'text-amber-700'
                            : 'text-slate-900'
                      }`}
                    >
                      {pt.value}
                      {pt.secondaryValue !== undefined ? ` (SD ${pt.secondaryValue})` : ''}
                      {pt.status === 'error' ? ' ✗' : pt.status === 'pass' ? ' ✓' : ''}
                    </span>
                  </div>
                  <div className="h-4 bg-slate-100 rounded-md overflow-hidden relative">
                    <div
                      className="h-full rounded-md transition-all duration-300"
                      style={{ width: `${pct}%`, backgroundColor: fill }}
                    />
                    {item.thresholdValue !== undefined && item.thresholdValue <= yMax && (
                      <div
                        className="absolute top-0 bottom-0 border-r-2 border-dashed border-red-600"
                        style={{ left: `${(item.thresholdValue / yMax) * 100}%` }}
                        title={item.thresholdLabel}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {chartType === 'line' && (
          <div style={{ height: `${chartHeight}px` }} className="w-full">
            <svg
              viewBox={`0 0 ${Math.max(460, points.length * 76)} ${chartHeight}`}
              className="w-full h-full overflow-visible"
            >
              {(() => {
                const svgW = Math.max(460, points.length * 76);
                const topPad = 24;
                const botPad = 48;
                const plotH = chartHeight - topPad - botPad;
                const plotW = svgW - 72;
                const coords = points.map((pt, idx) => {
                  const x =
                    48 +
                    (points.length === 1 ? plotW / 2 : (idx / (points.length - 1)) * plotW);
                  const y = topPad + plotH - (Math.abs(pt.value) / yMax) * plotH;
                  return { x, y, pt, idx };
                });
                const polylinePoints = coords.map((c) => `${c.x},${c.y}`).join(' ');

                return (
                  <>
                    {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                      const y = topPad + plotH * (1 - frac);
                      const val = yMax * frac;
                      return (
                        <g key={frac}>
                          <line
                            x1={44}
                            x2={svgW - 16}
                            y1={y}
                            y2={y}
                            stroke="#E2E8F0"
                            strokeDasharray="3 3"
                          />
                          <text x={38} y={y + 3} textAnchor="end" fontSize={10} fill="#64748B">
                            {val >= 10 ? val.toFixed(0) : val.toFixed(2)}
                          </text>
                        </g>
                      );
                    })}

                    {item.thresholdValue !== undefined && item.thresholdValue <= yMax && (
                      <line
                        x1={44}
                        x2={svgW - 16}
                        y1={topPad + plotH * (1 - item.thresholdValue / yMax)}
                        y2={topPad + plotH * (1 - item.thresholdValue / yMax)}
                        stroke="#DC2626"
                        strokeWidth={1.5}
                        strokeDasharray="6 4"
                      />
                    )}

                    <polyline
                      fill="none"
                      stroke="#1E3A5F"
                      strokeWidth={2.5}
                      points={polylinePoints}
                    />

                    {coords.map(({ x, y, pt, idx }) => (
                      <g
                        key={idx}
                        onMouseEnter={() => setHoveredIdx(idx)}
                        onMouseLeave={() => setHoveredIdx(null)}
                        className="cursor-pointer"
                      >
                        <circle
                          cx={x}
                          cy={y}
                          r={hoveredIdx === idx ? 7 : 5}
                          fill={getPointColor(pt, idx)}
                          stroke="#FFFFFF"
                          strokeWidth={2}
                        />
                        <text
                          x={x}
                          y={y - 10}
                          textAnchor="middle"
                          fontSize={10.5}
                          fontWeight={700}
                          fill={pt.status === 'error' ? '#B91C1C' : '#0F172A'}
                        >
                          {pt.value}
                        </text>
                        <text
                          x={x}
                          y={topPad + plotH + 18}
                          textAnchor="middle"
                          fontSize={10}
                          fill="#334155"
                        >
                          {pt.label.length > 12 ? `${pt.label.slice(0, 11)}…` : pt.label}
                        </text>
                      </g>
                    ))}
                  </>
                );
              })()}
            </svg>
          </div>
        )}

        {chartType === 'pie' && (
          <div
            style={{ minHeight: `${chartHeight}px` }}
            className="flex flex-col sm:flex-row items-center justify-center gap-6"
          >
            <svg
              width={Math.min(240, chartHeight - 20)}
              height={Math.min(240, chartHeight - 20)}
              viewBox="0 0 200 200"
              className="shrink-0"
            >
              {(() => {
                let startAngle = -Math.PI / 2;
                return points.map((pt, idx) => {
                  const val = Math.max(0, pt.value);
                  const sliceAngle = (val / totalPie) * Math.PI * 2;
                  const endAngle = startAngle + sliceAngle;
                  const r = hoveredIdx === idx ? 86 : 80;
                  const x1 = 100 + r * Math.cos(startAngle);
                  const y1 = 100 + r * Math.sin(startAngle);
                  const x2 = 100 + r * Math.cos(endAngle);
                  const y2 = 100 + r * Math.sin(endAngle);
                  const largeArc = sliceAngle > Math.PI ? 1 : 0;
                  const pathD =
                    points.length === 1
                      ? 'M 100 20 A 80 80 0 1 1 99.9 20 Z'
                      : `M 100 100 L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`;
                  startAngle = endAngle;
                  return (
                    <path
                      key={idx}
                      d={pathD}
                      fill={getPointColor(pt, idx)}
                      stroke="#FFFFFF"
                      strokeWidth={2}
                      onMouseEnter={() => setHoveredIdx(idx)}
                      onMouseLeave={() => setHoveredIdx(null)}
                      className="cursor-pointer transition-all"
                    />
                  );
                });
              })()}
              <circle cx={100} cy={100} r={38} fill="#FFFFFF" />
              <text x={100} y={96} textAnchor="middle" fontSize={11} fontWeight={700} fill="#1E3A5F">
                {activePoint ? activePoint.value : totalPie.toFixed(1)}
              </text>
              <text x={100} y={110} textAnchor="middle" fontSize={8.5} fill="#64748B">
                {activePoint ? activePoint.label.slice(0, 10) : 'Total'}
              </text>
            </svg>

            <div className="space-y-1.5 text-xs flex-1 max-w-xs">
              {points.map((pt, idx) => {
                const share = ((Math.max(0, pt.value) / totalPie) * 100).toFixed(1);
                return (
                  <div
                    key={idx}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    className={`flex items-center justify-between gap-2 px-2 py-1 rounded ${
                      hoveredIdx === idx ? 'bg-slate-100' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-3 h-3 rounded-xs shrink-0"
                        style={{ backgroundColor: getPointColor(pt, idx) }}
                      />
                      <span className="truncate text-slate-800 font-medium">{pt.label}</span>
                    </div>
                    <span className="font-mono text-slate-700 shrink-0">
                      {pt.value} ({share}%)
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Active Hover Tooltip Strip */}
        {activePoint && (
          <div className="mt-2 px-3 py-1.5 rounded-md bg-slate-900 text-white text-xs flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">
              {activePoint.label}: <span className="font-mono">{activePoint.value}</span>
              {activePoint.secondaryValue !== undefined ? ` (SD: ${activePoint.secondaryValue})` : ''}
            </span>
            {activePoint.note && <span className="text-sky-200">{activePoint.note}</span>}
          </div>
        )}
      </div>

      {/* Plain-Language Bilingual Explanation & Fix Guide Footer */}
      <div
        className={`px-4 py-3 border-t text-xs space-y-1.5 mt-auto ${
          item.status === 'error'
            ? 'bg-red-50/70 border-red-200 text-red-950'
            : item.status === 'warning'
              ? 'bg-amber-50/70 border-amber-200 text-amber-950'
              : 'bg-slate-50 border-slate-200 text-slate-800'
        }`}
      >
        <p className="leading-relaxed">
          <strong>{lang === 'ne' ? 'विश्लेषण: ' : 'Analysis: '}</strong>
          {lang === 'ne' && item.explanationNe ? item.explanationNe : item.explanation}
        </p>
        <p className="leading-relaxed">
          <strong>{lang === 'ne' ? 'सुधार कसरी गर्ने: ' : 'How to Fix / Verify: '}</strong>
          {lang === 'ne' && item.fixGuideNe ? item.fixGuideNe : item.fixGuide}
        </p>
      </div>
    </div>
  );
};

export const StatisticalVisualAnalyzer: React.FC<StatisticalVisualAnalyzerProps> = ({
  lang,
  blocks,
  plainText,
  auditSummary,
  issues,
  onRunAudit,
  onOpenSpssTab,
  auditing,
}) => {
  const [globalChartHeight, setGlobalChartHeight] = useState<number>(280);
  const [globalTableScale, setGlobalTableScale] = useState<number>(100);
  const [globalFullWidth, setGlobalFullWidth] = useState<boolean>(false);
  const [tableScales, setTableScales] = useState<Record<string, number>>({});
  const [figureScales, setFigureScales] = useState<Record<string, number>>({});

  const parsedTables = useMemo(() => analyzeThesisTables(blocks), [blocks]);

  const embeddedImages = useMemo(
    () => blocks.filter((b): b is DocImageBlock => b.type === 'image'),
    [blocks]
  );

  const embeddedFlowcharts = useMemo(
    () => blocks.filter((b): b is DocFlowchartBlock => b.type === 'flowchart'),
    [blocks]
  );

  // Merge AI statisticalHighlights + table-derived charts + prose-extracted statistical charts
  const allVisualCharts: StatisticalHighlightItem[] = useMemo(() => {
    const merged: StatisticalHighlightItem[] = [];
    const seenTitles = new Set<string>();

    for (const aiItem of auditSummary.statisticalHighlights || []) {
      if (aiItem.dataPoints && aiItem.dataPoints.length >= 2) {
        merged.push(aiItem);
        seenTitles.add(aiItem.title.toLowerCase());
      }
    }
    for (const tbl of parsedTables) {
      if (tbl.derivedChart && !seenTitles.has(tbl.derivedChart.title.toLowerCase())) {
        merged.push(tbl.derivedChart);
        seenTitles.add(tbl.derivedChart.title.toLowerCase());
      }
    }
    if (merged.length === 0) {
      for (const proseChart of extractProseStatCharts(plainText)) {
        merged.push(proseChart);
      }
    }
    return merged;
  }, [auditSummary.statisticalHighlights, parsedTables, plainText]);

  const statIssues = useMemo(
    () =>
      issues.filter(
        (i) =>
          i.category === 'spss' ||
          i.category === 'consistency' ||
          /(table|chart|graph|alpha|ave|vif|beta|mean|sd|p-value|spss|smartpls)/i.test(
            `${i.ruleTitle} ${i.sectionName} ${i.problemExplanation}`
          )
      ),
    [issues]
  );

  const totalFlaggedCells = parsedTables.reduce(
    (sum, t) => sum + t.errorCount + t.warningCount,
    0
  );

  return (
    <div className="space-y-5">
      {/* Top Hero Banner & Master Size Controller ("सानो ठूलो बनाउन मिलोस्") */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        <div className="bg-gradient-to-r from-[#1E3A5F] to-[#164E63] text-white px-5 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-medium text-sky-200">
              <BarChart3 className="w-4 h-4" />
              <span>
                {lang === 'ne'
                  ? 'स्टाटिस्टिकल टेबल, बार डाइग्राम, ग्राफ र चार्टको विस्तृत हाइलाइटेड विश्लेषण'
                  : 'Integrated Statistical Tables, Bar Diagrams, Graphs & Charts Audit'}
              </span>
            </div>
            <h2 className="text-base font-semibold">
              {lang === 'ne'
                ? 'थेसिसको सम्पूर्ण स्टाटिस्टिकल कन्टेन्ट — जस्ताको तस्तै हाइलाइट र रिसाइजेबल चार्टसहित'
                : 'Exact Thesis Statistical Tables & Interactive Resizable Charts'}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="bg-white/15 border border-white/25 rounded-lg px-3 py-1.5 text-center">
              <div className="text-[10px] text-sky-100">{lang === 'ne' ? 'टेबलहरू' : 'Tables'}</div>
              <div className="text-lg font-mono font-bold leading-tight">{parsedTables.length}</div>
            </div>
            <div className="bg-white/15 border border-white/25 rounded-lg px-3 py-1.5 text-center">
              <div className="text-[10px] text-sky-100">{lang === 'ne' ? 'ग्राफ / चार्ट' : 'Charts'}</div>
              <div className="text-lg font-mono font-bold leading-tight">{allVisualCharts.length}</div>
            </div>
            <div className="bg-white/15 border border-white/25 rounded-lg px-3 py-1.5 text-center">
              <div className="text-[10px] text-sky-100">{lang === 'ne' ? 'हाइलाइट गल्ती' : 'Flagged Cells'}</div>
              <div className="text-lg font-mono font-bold leading-tight">{totalFlaggedCells}</div>
            </div>
          </div>
        </div>

        {/* Master Resizer Bar for Charts, Graphs, Tables & Figures */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2 font-semibold text-slate-800">
              <SlidersHorizontal className="w-4 h-4 text-[#1E3A5F]" />
              <span>{lang === 'ne' ? 'साइज सानो / ठूलो बनाउनुहोस्:' : 'Resize Charts & Tables:'}</span>
            </div>

            <label className="inline-flex items-center gap-2 text-slate-700">
              <span>{lang === 'ne' ? 'चार्ट उचाइ' : 'Chart Height'}:</span>
              <input
                type="range"
                min={200}
                max={480}
                step={20}
                value={globalChartHeight}
                onChange={(e) => setGlobalChartHeight(Number(e.target.value))}
                className="w-24 accent-[#1E3A5F]"
              />
              <span className="font-mono font-semibold w-10">{globalChartHeight}px</span>
            </label>

            <label className="inline-flex items-center gap-2 text-slate-700">
              <span>{lang === 'ne' ? 'टेबल साइज' : 'Table Scale'}:</span>
              <input
                type="range"
                min={80}
                max={135}
                step={5}
                value={globalTableScale}
                onChange={(e) => setGlobalTableScale(Number(e.target.value))}
                className="w-24 accent-[#1E3A5F]"
              />
              <span className="font-mono font-semibold w-10">{globalTableScale}%</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex p-0.5 bg-slate-200/80 rounded-md">
              <button
                type="button"
                onClick={() => setGlobalFullWidth(false)}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded ${
                  !globalFullWidth ? 'bg-white text-[#1E3A5F] shadow-xs' : 'text-slate-600'
                }`}
              >
                {lang === 'ne' ? '२ कोलम (Grid)' : '2-Column Grid'}
              </button>
              <button
                type="button"
                onClick={() => setGlobalFullWidth(true)}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded ${
                  globalFullWidth ? 'bg-white text-[#1E3A5F] shadow-xs' : 'text-slate-600'
                }`}
              >
                {lang === 'ne' ? 'ठूलो पूरा चौडाइ' : 'Full Large Width'}
              </button>
            </div>

            <button
              type="button"
              onClick={onOpenSpssTab}
              className="px-3 py-1.5 text-xs font-semibold bg-[#1E3A5F] text-white rounded-md hover:bg-[#162C49]"
            >
              {lang === 'ne' ? 'SPSS / SmartPLS ल्याब खोल्नुहोस् →' : 'Open SPSS / SmartPLS Lab →'}
            </button>
          </div>
        </div>
      </div>

      {/* SECTION 1: INTERACTIVE RESIZABLE BAR DIAGRAMS, GRAPHS & CHARTS */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#1E3A5F]" />
            {lang === 'ne'
              ? `१. इन्टर्याक्टिभ बार डाइग्राम, ग्राफ र चार्ट विश्लेषण (${allVisualCharts.length})`
              : `1. Interactive Bar Diagrams, Graphs & Charts (${allVisualCharts.length})`}
          </h3>
          <div className="flex items-center gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1 text-emerald-800">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#1E3A5F]" /> {lang === 'ne' ? 'सही मान' : 'Pass'}
            </span>
            <span className="inline-flex items-center gap-1 text-amber-800">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-600" /> {lang === 'ne' ? 'ध्यान दिनुहोस्' : 'Warning'}
            </span>
            <span className="inline-flex items-center gap-1 text-red-800">
              <span className="w-2.5 h-2.5 rounded-xs bg-red-600" /> {lang === 'ne' ? 'त्रुटि हाइलाइट' : 'Error Highlight'}
            </span>
          </div>
        </div>

        {allVisualCharts.length > 0 ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {allVisualCharts.map((chartItem, idx) => (
              <InteractiveChartCard
                key={`${chartItem.id}-${idx}`}
                lang={lang}
                item={chartItem}
                defaultHeight={globalChartHeight}
                globalFullWidth={globalFullWidth}
              />
            ))}
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl p-6 text-center space-y-3">
            <p className="text-sm text-slate-700">
              {lang === 'ne'
                ? 'अहिलेको थेसिसमा स्वतः स्टाटिस्टिकल चार्ट निकाल्न "Run Full Audit" थिच्नुहोस् वा SPSS/SmartPLS ल्याबमा Excel/CSV डाटा अपलोड गर्नुहोस्।'
                : 'Run the Full Audit to extract deep statistical charts from your manuscript, or upload your Excel/CSV dataset in the SPSS & SmartPLS Lab.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={onRunAudit}
                disabled={auditing}
                className="px-4 py-2 text-xs font-semibold bg-[#1E3A5F] text-white rounded-lg hover:bg-[#162C49] inline-flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {lang === 'ne' ? 'स्टाटिस्टिकल अडीट चलाउनुहोस्' : 'Run Statistical Audit'}
              </button>
              <button
                type="button"
                onClick={onOpenSpssTab}
                className="px-4 py-2 text-xs font-semibold bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50"
              >
                {lang === 'ne' ? 'SPSS / SmartPLS डाटा अपलोड गर्नुहोस्' : 'Upload SPSS / SmartPLS Data'}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* SECTION 2: EXACT THESIS TABLES PRESERVED AS-IS WITH CELL-BY-CELL HIGHLIGHTING */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <TableIcon className="w-4 h-4 text-[#1E3A5F]" />
            {lang === 'ne'
              ? `२. थेसिसका एक्ज्याक्ट टेबलहरू — सेल-बाइ-सेल हाइलाइटेड जाँच (${parsedTables.length})`
              : `2. Exact Thesis Tables — Cell-by-Cell Highlighted Audit (${parsedTables.length})`}
          </h3>
          <span className="text-xs text-slate-500">
            {lang === 'ne'
              ? 'रातो/पहेँलो सेलमा माउस लैजानुहोस् वा तलको गाइड पढ्नुहोस्'
              : 'Hover over highlighted cells for instant statistical diagnostics'}
          </span>
        </div>

        {parsedTables.length > 0 ? (
          <div className="space-y-4">
            {parsedTables.map((tbl, tIdx) => {
              const localScale = tableScales[tbl.id] ?? globalTableScale;
              return (
                <div
                  key={tbl.id}
                  className={`bg-white border rounded-xl overflow-hidden shadow-xs ${
                    tbl.errorCount > 0
                      ? 'border-red-300'
                      : tbl.warningCount > 0
                        ? 'border-amber-300'
                        : 'border-slate-200'
                  }`}
                >
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        {lang === 'ne' ? `टेबल ${tIdx + 1} (जस्ताको तस्तै)` : `Table ${tIdx + 1} (Exact Content Preserved)`}
                      </div>
                      <h4 className="text-sm font-semibold text-slate-900">{tbl.title}</h4>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {tbl.errorCount > 0 && (
                        <span className="px-2 py-0.5 text-[11px] font-semibold bg-red-100 text-red-800 border border-red-200 rounded">
                          {tbl.errorCount} {lang === 'ne' ? 'त्रुटि' : 'Errors'}
                        </span>
                      )}
                      {tbl.warningCount > 0 && (
                        <span className="px-2 py-0.5 text-[11px] font-semibold bg-amber-100 text-amber-800 border border-amber-200 rounded">
                          {tbl.warningCount} {lang === 'ne' ? 'चेतावनी' : 'Warnings'}
                        </span>
                      )}
                      {tbl.errorCount === 0 && tbl.warningCount === 0 && (
                        <span className="px-2 py-0.5 text-[11px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200 rounded">
                          {lang === 'ne' ? 'कुनै गणितीय त्रुटि भेटिएन ✓' : 'No Math Errors Detected ✓'}
                        </span>
                      )}

                      {/* Individual Table Scale Resizer */}
                      <div className="inline-flex items-center border border-slate-300 rounded-md bg-white overflow-hidden">
                        <button
                          type="button"
                          onClick={() =>
                            setTableScales((prev) => ({
                              ...prev,
                              [tbl.id]: Math.max(75, (prev[tbl.id] ?? globalTableScale) - 10),
                            }))
                          }
                          className="px-1.5 py-1 text-slate-600 hover:bg-slate-100"
                          title="Smaller table"
                        >
                          <ZoomOut className="w-3.5 h-3.5" />
                        </button>
                        <span className="px-1.5 text-[10px] font-mono text-slate-700 border-x border-slate-200">
                          {localScale}%
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setTableScales((prev) => ({
                              ...prev,
                              [tbl.id]: Math.min(145, (prev[tbl.id] ?? globalTableScale) + 10),
                            }))
                          }
                          className="px-1.5 py-1 text-slate-600 hover:bg-slate-100"
                          title="Larger table"
                        >
                          <ZoomIn className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Exact Preserved APA-Style Table with Cell Highlighting */}
                  <div className="p-4 overflow-x-auto bg-white">
                    <table
                      className="w-full border-collapse border-t-2 border-b-2 border-slate-900 thesis-paper-tnr"
                      style={{ fontSize: `${(12 * localScale) / 100}pt` }}
                    >
                      <thead>
                        <tr className="border-b border-slate-900 bg-slate-50/70">
                          {(tbl.block.rows[0] || []).map((cell, cIdx) => (
                            <th
                              key={cIdx}
                              colSpan={cell.colSpan}
                              className="px-3 py-2 text-left font-bold text-slate-900 align-bottom"
                            >
                              {cell.paragraphs.map((p, pIdx) => (
                                <div key={pIdx}>
                                  {p.runs.map((r, rIdx) => (
                                    <span
                                      key={rIdx}
                                      className={`${r.bold ? 'font-bold' : ''} ${r.italic ? 'italic' : ''} ${
                                        r.underline ? 'underline' : ''
                                      }`}
                                    >
                                      {r.text}
                                    </span>
                                  ))}
                                </div>
                              ))}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {tbl.block.rows.slice(1).map((row, rIdx) => (
                          <tr
                            key={rIdx}
                            className="border-b border-slate-200 last:border-b-0 hover:bg-slate-50/50"
                          >
                            {row.map((cell, cIdx) => {
                              const audit = tbl.cellAudits[rIdx + 1]?.[cIdx];
                              const cellBg =
                                audit?.status === 'error'
                                  ? 'bg-red-100/90 text-red-950 font-semibold ring-1 ring-inset ring-red-400'
                                  : audit?.status === 'warning'
                                    ? 'bg-amber-100/80 text-amber-950 ring-1 ring-inset ring-amber-400'
                                    : audit?.status === 'pass'
                                      ? 'bg-emerald-50/60 text-emerald-950'
                                      : 'text-slate-900';
                              return (
                                <td
                                  key={cIdx}
                                  colSpan={cell.colSpan}
                                  title={
                                    lang === 'ne'
                                      ? audit?.reasonNe || audit?.reasonEn
                                      : audit?.reasonEn
                                  }
                                  className={`px-3 py-2 align-top transition-colors ${cellBg}`}
                                >
                                  {cell.paragraphs.map((p, pIdx) => (
                                    <div key={pIdx}>
                                      {p.runs.map((r, runIdx) => (
                                        <span
                                          key={runIdx}
                                          className={`${r.bold ? 'font-bold' : ''} ${r.italic ? 'italic' : ''} ${
                                            r.underline ? 'underline' : ''
                                          }`}
                                        >
                                          {r.text}
                                        </span>
                                      ))}
                                    </div>
                                  ))}
                                  {(audit?.status === 'error' || audit?.status === 'warning') && (
                                    <div className="mt-1 font-sans text-[10px] leading-tight font-medium">
                                      {audit.status === 'error' ? '✗ ' : '⚠ '}
                                      {lang === 'ne' && audit.reasonNe
                                        ? audit.reasonNe
                                        : audit.reasonEn}
                                    </div>
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Table Audit Findings Footer */}
                  {(tbl.summaryIssuesEn.length > 0 || tbl.summaryIssuesNe.length > 0) && (
                    <div className="px-4 py-2.5 bg-amber-50/60 border-t border-amber-200 text-xs text-amber-950 space-y-1">
                      {(lang === 'ne' ? tbl.summaryIssuesNe : tbl.summaryIssuesEn).map((msg, mIdx) => (
                        <div key={mIdx} className="flex items-start gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                          <span>{msg}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl p-5 text-sm text-slate-600">
            {lang === 'ne'
              ? 'यस डकुमेन्टमा वर्ड टेबल ब्लक भेटिएन। यदि टेबलहरू छन् भने .docx फाइल अपलोड गर्नुहोस् — प्रणालीले प्रत्येक सेल स्वतः हाइलाइट गर्नेछ।'
              : 'No native Word table blocks were detected in this draft. Upload your .docx manuscript containing Chapter 4 tables to unlock automatic cell-by-cell highlighting.'}
          </div>
        )}
      </section>

      {/* SECTION 3: EMBEDDED THESIS FIGURES, CHARTS & CONCEPTUAL FLOWCHARTS (RESIZABLE) */}
      {(embeddedImages.length > 0 || embeddedFlowcharts.length > 0) && (
        <section className="space-y-3">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-[#1E3A5F]" />
            {lang === 'ne'
              ? `३. थेसिसभित्रका चार्ट, फिगर र फ्लोचार्टहरू (${embeddedImages.length + embeddedFlowcharts.length})`
              : `3. Embedded Thesis Figures, Charts & Flowcharts (${embeddedImages.length + embeddedFlowcharts.length})`}
          </h3>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {embeddedImages.map((img, iIdx) => {
              const scale = figureScales[img.id] ?? 100;
              return (
                <div
                  key={img.id}
                  className={`bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs ${
                    globalFullWidth || scale > 110 ? 'lg:col-span-2' : ''
                  }`}
                >
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-900">
                      {img.alt || `Figure ${iIdx + 1}`}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-slate-500">{lang === 'ne' ? 'साइज:' : 'Size:'}</span>
                      <input
                        type="range"
                        min={50}
                        max={150}
                        step={10}
                        value={scale}
                        onChange={(e) =>
                          setFigureScales((prev) => ({
                            ...prev,
                            [img.id]: Number(e.target.value),
                          }))
                        }
                        className="w-24 accent-[#1E3A5F]"
                      />
                      <span className="font-mono font-semibold w-10">{scale}%</span>
                    </div>
                  </div>
                  <div className="p-4 flex justify-center overflow-auto bg-white">
                    <img
                      src={img.dataUrl}
                      alt={img.alt || `Embedded Figure ${iIdx + 1}`}
                      style={{ width: `${scale}%`, maxWidth: 'none' }}
                      className="border border-slate-200 rounded transition-all"
                    />
                  </div>
                  <div className="px-4 py-2 bg-sky-50/60 border-t border-sky-200 text-xs text-slate-700">
                    {lang === 'ne'
                      ? 'APA 7 जाँच: फिगरको माथि Bold "Figure X" र मुनि Italic शीर्षक राख्नुहोस् तथा पाठमा स्पष्ट व्याख्या गर्नुहोस्।'
                      : 'APA 7 Check: Place bold "Figure X" above with an italic title, clear axis labels, and discuss the figure explicitly in the body paragraph.'}
                  </div>
                </div>
              );
            })}

            {embeddedFlowcharts.map((fc) => {
              const scale = figureScales[fc.id] ?? 100;
              return (
                <div
                  key={fc.id}
                  className={`bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs ${
                    globalFullWidth ? 'lg:col-span-2' : ''
                  }`}
                >
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-900 inline-flex items-center gap-1.5">
                      <GitBranch className="w-3.5 h-3.5 text-[#1E3A5F]" />
                      {fc.title || 'Conceptual Framework / Flowchart'}
                    </span>
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={75}
                        max={140}
                        step={5}
                        value={scale}
                        onChange={(e) =>
                          setFigureScales((prev) => ({
                            ...prev,
                            [fc.id]: Number(e.target.value),
                          }))
                        }
                        className="w-20 accent-[#1E3A5F]"
                      />
                      <span className="font-mono font-semibold w-10">{scale}%</span>
                    </div>
                  </div>
                  <div className="p-5 overflow-auto">
                    <div
                      className="flex flex-wrap items-center justify-center gap-2.5"
                      style={{ fontSize: `${(12 * scale) / 100}px` }}
                    >
                      {fc.nodes.map((node, nIdx) => (
                        <React.Fragment key={nIdx}>
                          <div className="px-4 py-2.5 bg-white border-2 border-[#1E3A5F] rounded-lg text-center font-serif font-semibold text-slate-900 shadow-xs">
                            {node}
                          </div>
                          {nIdx < fc.nodes.length - 1 && (
                            <ArrowDown className="w-4 h-4 text-[#1E3A5F] sm:-rotate-90 shrink-0" />
                          )}
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* SECTION 4: STATISTICAL AUDIT FINDINGS LINKED FROM AI EXAMINER */}
      {statIssues.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
          <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              {lang === 'ne'
                ? `४. स्टाटिस्टिकल र टेबल सम्बन्धी मुख्य सुधार बुँदाहरू (${statIssues.length})`
                : `4. Flagged Statistical & Table Issues (${statIssues.length})`}
            </h3>
          </div>
          <div className="divide-y divide-slate-100">
            {statIssues.map((iss) => (
              <div key={iss.id} className="p-4 space-y-1.5 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold text-[#1E3A5F]">{iss.issueCode}</span>
                  <span className="font-semibold text-slate-900">{iss.ruleTitle}</span>
                  <span className="text-slate-500">· {iss.sectionName}</span>
                </div>
                <p className="text-slate-700 leading-relaxed">
                  {lang === 'ne' && iss.problemExplanationNe
                    ? iss.problemExplanationNe
                    : iss.problemExplanation}
                </p>
                {iss.spssSteps && (
                  <p className="text-[#1E3A5F] bg-sky-50 border border-sky-200 rounded px-2.5 py-1.5">
                    <strong>SPSS / SmartPLS:</strong> {iss.spssSteps}
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
