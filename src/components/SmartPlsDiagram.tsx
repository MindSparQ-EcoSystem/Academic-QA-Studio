import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Network,
  XCircle,
} from 'lucide-react';
import type {
  SmartPlsAnalysisResult,
  SmartPlsConstructMetrics,
  SmartPlsPathResult,
} from '../types';
import type { Lang } from '../shared/academicRules';

interface SmartPlsDiagramProps {
  lang: Lang;
  smartPls: SmartPlsAnalysisResult;
  fileName: string;
}

interface PlacedConstruct {
  metric: SmartPlsConstructMetrics;
  cx: number;
  cy: number;
  side: 'left' | 'top' | 'right';
}

export const SmartPlsDiagram: React.FC<SmartPlsDiagramProps> = ({
  lang,
  smartPls,
  fileName,
}) => {
  const [selectedNote, setSelectedNote] = useState<{
    title: string;
    detail: string;
    fix: string;
    isError: boolean;
  } | null>(null);

  // Lay out constructs cleanly like SmartPLS 4 canvas:
  // Exogenous on Left, Mediator (or middle construct) on Top-Center, Endogenous on Right
  const placed: PlacedConstruct[] = useMemo(() => {
    const list = smartPls.measurementModel;
    const exog = list.filter((c) => c.role === 'exogenous');
    const meds = list.filter((c) => c.role === 'mediator');
    const endo = list.filter((c) => c.role === 'endogenous');

    // If user has 3 constructs with 2 exogenous + 1 endogenous and 0 mediators, put 2nd exogenous at top-center for clean triangle like SmartPLS 4!
    let leftGroup = [...exog];
    let topGroup = [...meds];
    let rightGroup = [...endo];

    if (topGroup.length === 0 && leftGroup.length === 2 && rightGroup.length === 1) {
      topGroup = [leftGroup[1]];
      leftGroup = [leftGroup[0]];
    }
    if (rightGroup.length === 0 && list.length >= 2) {
      rightGroup = [list[list.length - 1]];
      leftGroup = leftGroup.filter((c) => c.id !== rightGroup[0].id);
      topGroup = topGroup.filter((c) => c.id !== rightGroup[0].id);
    }

    const result: PlacedConstruct[] = [];

    // Left column (x = 240)
    leftGroup.forEach((m, i) => {
      const total = leftGroup.length;
      const cy = total === 1 ? 310 : 190 + (i * 220) / Math.max(1, total - 1);
      result.push({ metric: m, cx: 245, cy, side: 'left' });
    });

    // Top-center row (y = 165)
    topGroup.forEach((m, i) => {
      const total = topGroup.length;
      const cx = total === 1 ? 500 : 380 + (i * 240) / Math.max(1, total - 1);
      result.push({ metric: m, cx, cy: 170, side: 'top' });
    });

    // Right column (x = 755)
    rightGroup.forEach((m, i) => {
      const total = rightGroup.length;
      const cy = total === 1 ? 310 : 190 + (i * 220) / Math.max(1, total - 1);
      result.push({ metric: m, cx: 755, cy, side: 'right' });
    });

    return result;
  }, [smartPls.measurementModel]);

  const placedByName = useMemo(() => {
    const map = new Map<string, PlacedConstruct>();
    placed.forEach((p) => map.set(p.metric.name, p));
    return map;
  }, [placed]);

  const lowLoadings = useMemo(() => {
    const items: { construct: string; indicator: string; loading: number }[] = [];
    smartPls.measurementModel.forEach((m) => {
      m.indicators.forEach((ind) => {
        if (ind.loading < 0.7) {
          items.push({ construct: m.name, indicator: ind.indicator, loading: ind.loading });
        }
      });
    });
    return items;
  }, [smartPls.measurementModel]);

  const highVifPaths = useMemo(
    () => smartPls.structuralPaths.filter((p) => p.innerVif > 5.0),
    [smartPls.structuralPaths]
  );

  const insignificantPaths = useMemo(
    () => smartPls.structuralPaths.filter((p) => !p.supported),
    [smartPls.structuralPaths]
  );

  const shortName = (name: string) =>
    name.length > 18 ? `${name.slice(0, 16)}…` : name;

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
      {/* SmartPLS 4 Style Window Title Bar */}
      <div className="bg-[#1B3A5C] text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded bg-sky-500/20 border border-sky-300/30 flex items-center justify-center">
            <Network className="w-4 h-4 text-sky-200" />
          </div>
          <div>
            <h2 className="text-sm font-bold tracking-wide">
              {lang === 'ne'
                ? `SMARTPLS ${smartPls.smartPlsVersion} SEM मोडेल भिजुअल अडिट (Path Diagram)`
                : `SMARTPLS ${smartPls.smartPlsVersion} SEM MODEL VISUAL AUDIT`}
            </h2>
            <p className="text-[11px] text-sky-200">
              {fileName} · N = {smartPls.sampleSize} ·{' '}
              {lang === 'ne'
                ? 'कुनै पनि गोला, बक्स वा बाणमा क्लिक गरी समस्या र समाधान हेर्नुहोस्'
                : 'Click any construct circle, indicator box, or path arrow to inspect diagnostics'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
          <span className="px-2.5 py-1 rounded bg-white/10 border border-white/20">
            SRMR: {smartPls.modelFit.srmr.toFixed(3)} ({smartPls.modelFit.status})
          </span>
          <span className="px-2.5 py-1 rounded bg-white/10 border border-white/20">
            {smartPls.structuralPaths.filter((p) => p.supported).length}/
            {smartPls.structuralPaths.length} Paths Supported
          </span>
        </div>
      </div>

      {/* Diagnostic Callout Strip (Auto-Surfacing Real Red Errors Like Reference Image 2) */}
      {(lowLoadings.length > 0 || highVifPaths.length > 0 || insignificantPaths.length > 0) && (
        <div className="px-5 py-3 bg-red-50/70 border-b border-red-200 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          {lowLoadings.length > 0 && (
            <div className="p-2.5 bg-white border border-red-300 rounded-lg space-y-1">
              <div className="font-bold text-red-700 flex items-center gap-1.5">
                <XCircle className="w-4 h-4 shrink-0" />
                <span>LOW OUTER LOADING (&lt; 0.70)</span>
              </div>
              <p className="text-slate-700">
                {lowLoadings
                  .slice(0, 3)
                  .map((l) => `${l.indicator} = ${l.loading.toFixed(2)}`)
                  .join(', ')}{' '}
                — {lang === 'ne' ? 'यी आइटम हटाएर पुनः रन गर्नुहोस्।' : 'Right-click & Delete weak item(s) in SmartPLS.'}
              </p>
            </div>
          )}

          {highVifPaths.length > 0 && (
            <div className="p-2.5 bg-white border border-red-300 rounded-lg space-y-1">
              <div className="font-bold text-red-700 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>COLLINEARITY ISSUE (VIF &gt; 5.0)</span>
              </div>
              <p className="text-slate-700">
                {highVifPaths
                  .slice(0, 2)
                  .map((p) => `${p.from} → ${p.to} (VIF ${p.innerVif.toFixed(2)})`)
                  .join('; ')}
              </p>
            </div>
          )}

          {insignificantPaths.length > 0 && (
            <div className="p-2.5 bg-white border border-amber-300 rounded-lg space-y-1">
              <div className="font-bold text-amber-800 flex items-center gap-1.5">
                <XCircle className="w-4 h-4 shrink-0 text-amber-600" />
                <span>INSIGNIFICANT PATH (p &gt; 0.05)</span>
              </div>
              <p className="text-slate-700">
                {insignificantPaths
                  .slice(0, 2)
                  .map((p) => `${p.from} → ${p.to} (p = ${p.pValue.toFixed(3)})`)
                  .join('; ')}{' '}
                — {lang === 'ne' ? 'हाइपोथेसिस अस्वीकृत (Not Supported)।' : 'Report honestly as Not Supported.'}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Interactive SmartPLS 4 SEM Canvas (SVG) */}
      <div className="p-4 bg-[#F8FAFC] overflow-x-auto">
        <svg
          viewBox="0 0 1000 470"
          className="w-full min-w-[780px] h-auto bg-white border border-slate-300 rounded-lg shadow-inner"
          role="img"
          aria-label="SmartPLS Structural Equation Model Path Diagram"
        >
          <defs>
            <marker
              id="arrow-dark"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#1E3A5F" />
            </marker>
            <marker
              id="arrow-red"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#DC2626" />
            </marker>
            <marker
              id="arrow-ind"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="5"
              markerHeight="5"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#334155" />
            </marker>
          </defs>

          {/* Subtle SmartPLS Canvas Grid */}
          <pattern id="pls-grid" width="24" height="24" patternUnits="userSpaceOnUse">
            <path
              d="M 24 0 L 0 0 0 24"
              fill="none"
              stroke="#F1F5F9"
              strokeWidth="1"
            />
          </pattern>
          <rect width="1000" height="470" fill="url(#pls-grid)" />

          {/* 1. Structural Path Arrows Between Latent Constructs */}
          {smartPls.structuralPaths.map((path: SmartPlsPathResult, pIdx: number) => {
            const fromNode = placedByName.get(path.from);
            const toNode = placedByName.get(path.to);
            if (!fromNode || !toNode) return null;

            const dx = toNode.cx - fromNode.cx;
            const dy = toNode.cy - fromNode.cy;
            const dist = Math.hypot(dx, dy) || 1;
            const r = 56;
            const x1 = fromNode.cx + (dx / dist) * r;
            const y1 = fromNode.cy + (dy / dist) * r;
            const x2 = toNode.cx - (dx / dist) * (r + 5);
            const y2 = toNode.cy - (dy / dist) * (r + 5);

            const midX = (x1 + x2) / 2;
            const midY = (y1 + y2) / 2 + (Math.abs(dy) < 20 ? 18 : -8);
            const isBad = !path.supported || path.innerVif > 5.0;

            return (
              <g
                key={`path-${pIdx}`}
                className="cursor-pointer"
                onClick={() =>
                  setSelectedNote({
                    title: `H${pIdx + 1}: ${path.from} → ${path.to}`,
                    detail: `β = ${path.beta.toFixed(3)}, t = ${path.tStat.toFixed(2)}, p = ${path.pValue < 0.001 ? '< .001' : path.pValue.toFixed(3)}, f² = ${path.fSquared.toFixed(3)}, Inner VIF = ${path.innerVif.toFixed(2)}.`,
                    fix: !path.supported
                      ? 'Hypothesis is statistically insignificant (p ≥ 0.05). Do NOT manipulate data — report transparently as Not Supported and discuss theoretical reasons in Chapter 5.'
                      : path.innerVif > 5.0
                        ? 'High collinearity detected (Inner VIF > 5.0). Check whether these two constructs overlap conceptually or remove redundant indicators.'
                        : 'Path is statistically significant and free of collinearity. Report β, t, p, and 95% bias-corrected CI in your APA 7 structural model table.',
                    isError: isBad,
                  })
                }
              >
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={isBad ? '#DC2626' : '#1E3A5F'}
                  strokeWidth={isBad ? 2.5 : 3}
                  strokeDasharray={path.innerVif > 5.0 ? '6,4' : undefined}
                  markerEnd={isBad ? 'url(#arrow-red)' : 'url(#arrow-dark)'}
                />
                <rect
                  x={midX - 78}
                  y={midY - 22}
                  width={156}
                  height={42}
                  rx={6}
                  fill={isBad ? '#FEF2F2' : '#FFFFFF'}
                  stroke={isBad ? '#DC2626' : '#CBD5E1'}
                  strokeWidth={1.2}
                />
                <text
                  x={midX}
                  y={midY - 6}
                  textAnchor="middle"
                  className="font-mono text-[11px] font-bold"
                  fill="#0F172A"
                >
                  β = {path.beta.toFixed(2)} | p {path.pValue < 0.001 ? '< .001' : `= ${path.pValue.toFixed(3)}`}
                </text>
                <text
                  x={midX}
                  y={midY + 11}
                  textAnchor="middle"
                  className="font-sans text-[10px] font-bold"
                  fill={path.supported ? '#047857' : '#B91C1C'}
                >
                  {path.supported ? `H${pIdx + 1} Supported ✓` : `H${pIdx + 1} Insignificant ✕`}
                  {path.innerVif > 5 ? ` · VIF ${path.innerVif.toFixed(1)}` : ''}
                </text>
              </g>
            );
          })}

          {/* 2. Construct Circles + Indicator Rectangles + Reliability Cards */}
          {placed.map((node) => {
            const { metric, cx, cy, side } = node;
            const alphaOk = metric.cronbachAlpha >= 0.7;
            const aveOk = metric.ave >= 0.5;
            const constructOk = alphaOk && aveOk;
            const visibleInds = metric.indicators.slice(0, 5);

            return (
              <g key={metric.id}>
                {/* Indicators */}
                {visibleInds.map((ind, iIdx) => {
                  const count = visibleInds.length;
                  let bx = 0;
                  let by = 0;
                  let lx = 0;
                  let ly = 0;

                  if (side === 'left') {
                    bx = 34;
                    by = cy - ((count - 1) * 44) / 2 + iIdx * 44 - 14;
                    lx = bx + 98;
                    ly = by + 14;
                  } else if (side === 'right') {
                    bx = 870;
                    by = cy - ((count - 1) * 44) / 2 + iIdx * 44 - 14;
                    lx = bx;
                    ly = by + 14;
                  } else {
                    // top
                    const span = Math.min(320, (count - 1) * 105);
                    bx = cx - span / 2 + iIdx * (count > 1 ? span / (count - 1) : 0) - 46;
                    by = 28;
                    lx = bx + 46;
                    ly = by + 28;
                  }

                  const low = ind.loading < 0.7;
                  const dx = lx - cx;
                  const dy = ly - cy;
                  const d = Math.hypot(dx, dy) || 1;
                  const startX = cx + (dx / d) * 53;
                  const startY = cy + (dy / d) * 53;
                  const endX = lx - (dx / d) * 4;
                  const endY = ly - (dy / d) * 4;
                  const labelX = (startX + endX) / 2;
                  const labelY = (startY + endY) / 2 - 4;

                  return (
                    <g
                      key={ind.indicator}
                      className="cursor-pointer"
                      onClick={() =>
                        setSelectedNote({
                          title: `Indicator ${ind.indicator} (${metric.name})`,
                          detail: `Outer Loading = ${ind.loading.toFixed(3)} · Outer VIF = ${ind.outerVif.toFixed(2)}.`,
                          fix: low
                            ? `Outer loading is below Hair et al. (2022) threshold (0.708). In SmartPLS ${smartPls.smartPlsVersion}, right-click "${ind.indicator}" → Delete → re-run PLS-SEM Algorithm to boost AVE.`
                            : 'Indicator reliability is strong (≥ 0.708). Retain this item in your measurement model.',
                          isError: low,
                        })
                      }
                    >
                      <line
                        x1={startX}
                        y1={startY}
                        x2={endX}
                        y2={endY}
                        stroke={low ? '#DC2626' : '#475569'}
                        strokeWidth={low ? 2 : 1.5}
                        markerEnd={low ? 'url(#arrow-red)' : 'url(#arrow-ind)'}
                      />
                      <rect
                        x={bx}
                        y={by}
                        width={94}
                        height={28}
                        rx={4}
                        fill={low ? '#FEE2E2' : '#EFF6FF'}
                        stroke={low ? '#DC2626' : '#334155'}
                        strokeWidth={low ? 2 : 1.3}
                      />
                      <text
                        x={bx + 47}
                        y={by + 18}
                        textAnchor="middle"
                        className="font-mono text-[10px] font-semibold"
                        fill={low ? '#991B1B' : '#0F172A'}
                      >
                        {ind.indicator.slice(0, 12)}
                      </text>
                      <text
                        x={labelX}
                        y={labelY}
                        textAnchor="middle"
                        className="font-mono text-[10px] font-bold"
                        fill={low ? '#DC2626' : '#1E293B'}
                      >
                        {ind.loading.toFixed(2)} {low ? '✕' : ''}
                      </text>
                    </g>
                  );
                })}

                {/* Latent Construct Circle */}
                <g
                  className="cursor-pointer"
                  onClick={() =>
                    setSelectedNote({
                      title: `${metric.name} (${metric.role.toUpperCase()})`,
                      detail: `Cronbach's α = ${metric.cronbachAlpha.toFixed(3)} · CR (rho_c) = ${metric.compositeReliability.toFixed(3)} · AVE = ${metric.ave.toFixed(3)}${metric.rSquared !== null ? ` · R² = ${metric.rSquared.toFixed(3)}` : ''}.`,
                      fix: constructOk
                        ? 'Construct meets all convergent validity & internal consistency criteria (α ≥ 0.70, AVE ≥ 0.50).'
                        : 'Convergent validity or reliability is below threshold. Remove lowest-loading indicator(s) (< 0.70) and re-run PLS-SEM Algorithm.',
                      isError: !constructOk,
                    })
                  }
                >
                  <circle
                    cx={cx}
                    cy={cy}
                    r={52}
                    fill={constructOk ? '#EFF6FF' : '#FEF2F2'}
                    stroke={constructOk ? '#1E3A5F' : '#DC2626'}
                    strokeWidth={3}
                  />
                  <text
                    x={cx}
                    y={cy - 4}
                    textAnchor="middle"
                    className="font-sans text-[11px] font-bold"
                    fill="#0F172A"
                  >
                    {shortName(metric.name)}
                  </text>
                  <text
                    x={cx}
                    y={cy + 13}
                    textAnchor="middle"
                    className="font-mono text-[9px] uppercase"
                    fill="#475569"
                  >
                    {metric.role === 'endogenous' && metric.rSquared !== null
                      ? `R² = ${metric.rSquared.toFixed(2)}`
                      : metric.role}
                  </text>

                  {/* Green/Red Reliability Badge Card Below Construct */}
                  <rect
                    x={cx - 88}
                    y={cy + 62}
                    width={176}
                    height={36}
                    rx={6}
                    fill={constructOk ? '#ECFDF5' : '#FEF2F2'}
                    stroke={constructOk ? '#059669' : '#DC2626'}
                    strokeWidth={1.3}
                  />
                  <text
                    x={cx}
                    y={cy + 77}
                    textAnchor="middle"
                    className="font-mono text-[10px] font-bold"
                    fill={constructOk ? '#065F46' : '#991B1B'}
                  >
                    α = {metric.cronbachAlpha.toFixed(2)} {alphaOk ? '✓' : '✕'} | AVE ={' '}
                    {metric.ave.toFixed(2)} {aveOk ? '✓' : '✕'}
                  </text>
                  <text
                    x={cx}
                    y={cy + 91}
                    textAnchor="middle"
                    className="font-sans text-[9px] font-semibold"
                    fill={constructOk ? '#047857' : '#B91C1C'}
                  >
                    {constructOk ? 'Reliability & Validity Passed' : 'FAIL (Needs α ≥ .70 & AVE ≥ .50)'}
                  </text>
                </g>
              </g>
            );
          })}
        </svg>

        {/* Clicked Node / Path Inspector */}
        {selectedNote && (
          <div
            className={`mt-3 p-3.5 rounded-lg border text-xs flex flex-wrap items-start justify-between gap-3 ${
              selectedNote.isError
                ? 'bg-red-50 border-red-300 text-red-950'
                : 'bg-emerald-50 border-emerald-300 text-emerald-950'
            }`}
          >
            <div className="space-y-1 max-w-3xl">
              <div className="font-bold flex items-center gap-1.5">
                {selectedNote.isError ? (
                  <XCircle className="w-4 h-4 text-red-600" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                )}
                <span>{selectedNote.title}</span>
              </div>
              <p className="font-mono text-[11px]">{selectedNote.detail}</p>
              <p className="leading-relaxed">{selectedNote.fix}</p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedNote(null)}
              className="text-[11px] underline text-slate-600"
            >
              Close
            </button>
          </div>
        )}
      </div>

      {/* 5-Step SmartPLS Diagnostic & Fix Guide (Matching User Reference Image 2) */}
      <div className="border-t border-slate-200 bg-slate-50/70 p-5">
        <div className="text-xs font-bold uppercase tracking-wide text-[#1E3A5F] mb-3">
          {lang === 'ne'
            ? `SmartPLS ${smartPls.smartPlsVersion} सुधार गर्ने ५ सजिला चरणहरू (Step-by-Step Fix Guide)`
            : `Step-by-Step SmartPLS ${smartPls.smartPlsVersion} Diagnostic & Fix Guide`}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          {[
            {
              step: 'STEP 1',
              title: lang === 'ne' ? 'PLS-SEM Algorithm चलाउने' : 'Run PLS-SEM Algorithm',
              body: 'Calculate → PLS-SEM Algorithm → Select "Path" → Click "Start calculation".',
            },
            {
              step: 'STEP 2',
              title: lang === 'ne' ? 'कम Outer Loading सच्याउने' : 'Fix Low Outer Loadings',
              body: 'Open Report → Outer Loadings. Find items < 0.70 → Right-click item → Delete → Re-run.',
            },
            {
              step: 'STEP 3',
              title: lang === 'ne' ? 'Reliability र AVE जाँच' : 'Check Reliability & AVE',
              body: 'Quality Criteria → Construct Reliability & Validity: Verify α ≥ 0.70, CR ≥ 0.70, AVE ≥ 0.50.',
            },
            {
              step: 'STEP 4',
              title: lang === 'ne' ? 'Multicollinearity (VIF) जाँच' : 'Check Collinearity (VIF)',
              body: 'Quality Criteria → Collinearity Statistics (VIF): Ensure Outer & Inner VIF < 5.0 (ideally < 3.0).',
            },
            {
              step: 'STEP 5',
              title: lang === 'ne' ? 'Bootstrapping (p-value) जाँच' : 'Run Bootstrapping (p-values)',
              body: 'Calculate → Bootstrapping → Set 5,000/10,000 subsamples → Verify p < 0.05 for hypotheses.',
            },
          ].map((s) => (
            <div
              key={s.step}
              className="p-3 bg-white border border-slate-200 rounded-lg space-y-1"
            >
              <div className="text-[10px] font-mono font-bold text-[#1E3A5F]">{s.step}</div>
              <div className="font-semibold text-slate-900">{s.title}</div>
              <p className="text-[11px] text-slate-600 leading-relaxed">{s.body}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
