import React, { useEffect, useState } from 'react';
import {
  Upload,
  Loader2,
  BarChart3,
  AlertTriangle,
  CheckCircle2,
  Network,
  Play,
  Plus,
  Trash2,
  Copy,
  Check,
} from 'lucide-react';
import {
  ByokSettings,
  SmartPlsConstructDef,
  SpssDatasetRecord,
  ThesisProject,
} from '../types';
import {
  getSmartPlsVersionGuide,
  getSpssVersionGuide,
  Lang,
  SmartPlsProcedure,
} from '../shared/academicRules';
import { apiFetch } from '../lib/api';
import { SpssEditorAuditView } from './SpssEditorAuditView';
import { SmartPlsDiagram } from './SmartPlsDiagram';

interface SpssDataPanelProps {
  lang: Lang;
  project: ThesisProject | null;
  datasets: SpssDatasetRecord[];
  byok: ByokSettings;
  onDatasetUploaded: (dataset: SpssDatasetRecord) => void;
  onDatasetUpdated: (dataset: SpssDatasetRecord) => void;
  onSpssVersionChange: (version: string) => void;
}

const SPSS_TESTS: {
  id:
    | 'descriptives'
    | 'reliability'
    | 'correlation'
    | 'regression'
    | 'normality'
    | 'missing'
    | 'ttest'
    | 'anova';
  label: string;
}[] = [
  { id: 'descriptives', label: 'Descriptives (N, Mean, SD)' },
  { id: 'reliability', label: "Reliability (Cronbach's α)" },
  { id: 'correlation', label: 'Pearson Correlation (r, p)' },
  { id: 'regression', label: 'Multiple Linear Regression' },
  { id: 'normality', label: 'Normality & Outliers' },
  { id: 'missing', label: 'Missing Values Audit' },
  { id: 'ttest', label: 'Independent T-Test' },
  { id: 'anova', label: 'One-Way ANOVA' },
];

const SMARTPLS_PROCEDURES: { id: SmartPlsProcedure; label: string }[] = [
  { id: 'measurement', label: 'Measurement Model (Loadings, CR, AVE)' },
  { id: 'discriminant', label: 'Discriminant Validity (HTMT & F-L)' },
  { id: 'bootstrapping', label: 'Structural Model & Bootstrapping' },
  { id: 'collinearity', label: 'Collinearity (Outer & Inner VIF)' },
  { id: 'r2_f2', label: 'Explanatory Power (R² & f²)' },
  { id: 'plspredict', label: 'Predictive Power (PLSpredict / Q²)' },
  { id: 'mediation', label: 'Mediation (Indirect Effects)' },
  { id: 'moderation', label: 'Moderation (Two-Stage & Slope)' },
];

export const SpssDataPanel: React.FC<SpssDataPanelProps> = ({
  lang,
  project,
  datasets,
  byok,
  onDatasetUploaded,
  onDatasetUpdated,
  onSpssVersionChange,
}) => {
  const [labMode, setLabMode] = useState<'spss' | 'smartpls'>('spss');
  const [selectedTest, setSelectedTest] =
    useState<(typeof SPSS_TESTS)[number]['id']>('descriptives');
  const [smartPlsVersion, setSmartPlsVersion] = useState<'4' | '3'>('4');
  const [selectedPlsProc, setSelectedPlsProc] = useState<SmartPlsProcedure>('measurement');
  const [uploading, setUploading] = useState(false);
  const [runningPls, setRunningPls] = useState(false);
  const [copiedApa, setCopiedApa] = useState(false);
  const [error, setError] = useState('');
  const [activeDatasetIdx, setActiveDatasetIdx] = useState(0);

  const spssVersion = project?.spssVersion || '29';
  const activeDataset = datasets[activeDatasetIdx] || datasets[0] || null;
  const smartPls = activeDataset?.computedStats?.smartPls || null;
  const numericColumns = activeDataset?.computedStats?.numericColumns || [];

  const [editableConstructs, setEditableConstructs] = useState<SmartPlsConstructDef[]>([]);
  const [showMapper, setShowMapper] = useState(false);

  useEffect(() => {
    if (smartPls?.constructs) {
      setEditableConstructs(smartPls.constructs);
      setSmartPlsVersion(smartPls.smartPlsVersion === '3' ? '3' : '4');
    } else {
      setEditableConstructs([]);
    }
  }, [activeDataset?.id, smartPls?.constructs?.length]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !project) return;
    setUploading(true);
    setError('');
    try {
      const formData = new FormData();
      formData.append('dataFile', file);
      formData.append('spssVersion', spssVersion);
      formData.append('smartPlsVersion', smartPlsVersion);

      const res = await apiFetch<{ dataset: SpssDatasetRecord }>(
        `/api/projects/${project.id}/spss-upload`,
        {
          method: 'POST',
          body: formData,
        },
        byok
      );
      onDatasetUploaded(res.dataset);
      setActiveDatasetIdx(0);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to analyze dataset.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleRunSmartPls = async (customConstructs?: SmartPlsConstructDef[], verOverride?: '4' | '3') => {
    if (!project || !activeDataset) return;
    setRunningPls(true);
    setError('');
    try {
      const res = await apiFetch<{ dataset: SpssDatasetRecord }>(
        `/api/projects/${project.id}/smartpls-run`,
        {
          method: 'POST',
          body: JSON.stringify({
            datasetId: activeDataset.id,
            smartPlsVersion: verOverride || smartPlsVersion,
            constructs: customConstructs ?? editableConstructs,
          }),
        },
        byok
      );
      onDatasetUpdated(res.dataset);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'SmartPLS model computation failed.');
    } finally {
      setRunningPls(false);
    }
  };

  const toggleIndicator = (constructIdx: number, colName: string) => {
    setEditableConstructs((prev) =>
      prev.map((c, idx) => {
        if (idx !== constructIdx) return c;
        const exists = c.indicators.includes(colName);
        return {
          ...c,
          indicators: exists
            ? c.indicators.filter((i) => i !== colName)
            : [...c.indicators, colName],
        };
      })
    );
  };

  const addConstruct = () => {
    const nextIdx = editableConstructs.length + 1;
    setEditableConstructs((prev) => [
      ...prev,
      {
        id: `C${nextIdx}`,
        name: `Construct_${nextIdx}`,
        role: 'exogenous',
        indicators: [],
      },
    ]);
  };

  const removeConstruct = (idx: number) => {
    setEditableConstructs((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleCopyApaSummary = async () => {
    if (!smartPls?.apaSummary) return;
    try {
      await navigator.clipboard.writeText(smartPls.apaSummary);
      setCopiedApa(true);
      setTimeout(() => setCopiedApa(false), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Software Switcher (SPSS | SmartPLS) + Upload */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <h1 className="text-lg font-semibold text-slate-900">
              {lang === 'ne'
                ? 'SPSS र SmartPLS (PLS-SEM) सांख्यिकीय प्रमाणीकरण ल्याब'
                : 'SPSS & SmartPLS (PLS-SEM) Statistical Verification Lab'}
            </h1>
            <p className="text-xs text-slate-600 leading-relaxed">
              {lang === 'ne'
                ? 'तपाईंको Excel (.xlsx), CSV (.csv), वा SPSS (.sav) डाटा अपलोड गर्नुहोस्। प्रणालीले IBM SPSS (Descriptives, Cronbach’s α, Correlation) र SmartPLS (Outer Loadings, CR, AVE, HTMT, Fornell-Larcker, Inner VIF, R², f², Bootstrapping) दुवै गणना गरी थेसिससँग क्रस-चेक गर्छ।'
                : 'Upload raw research survey data (.xlsx, .csv, or .sav) to run both IBM SPSS checks (Descriptives, Cronbach’s α, Correlations) and SmartPLS PLS-SEM validation (Outer Loadings, CR, AVE, HTMT, Fornell–Larcker, Inner VIF, R², f², SRMR, and Bootstrapping).'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {labMode === 'spss' ? (
              <div className="flex items-center gap-2 text-xs">
                <label htmlFor="spss-ver-select" className="text-slate-600 font-medium">
                  {lang === 'ne' ? 'SPSS भर्सन:' : 'IBM SPSS:'}
                </label>
                <select
                  id="spss-ver-select"
                  value={spssVersion}
                  onChange={(e) => onSpssVersionChange(e.target.value)}
                  className="px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-md font-medium text-slate-900"
                >
                  <option value="29">SPSS Statistics 29</option>
                  <option value="28">SPSS Statistics 28</option>
                  <option value="27">SPSS Statistics 27</option>
                  <option value="26">SPSS Statistics 26</option>
                  <option value="25">SPSS Statistics 25</option>
                </select>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-xs">
                <label htmlFor="smartpls-ver-select" className="text-slate-600 font-medium">
                  {lang === 'ne' ? 'SmartPLS भर्सन:' : 'SmartPLS:'}
                </label>
                <select
                  id="smartpls-ver-select"
                  value={smartPlsVersion}
                  onChange={(e) => {
                    const nextVer = e.target.value === '3' ? '3' : '4';
                    setSmartPlsVersion(nextVer);
                    if (activeDataset && smartPls) {
                      void handleRunSmartPls(editableConstructs, nextVer);
                    }
                  }}
                  className="px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-md font-medium text-slate-900"
                >
                  <option value="4">SmartPLS 4 (PLSpredict &amp; 10k Bootstrapping)</option>
                  <option value="3">SmartPLS 3 (Blindfolding &amp; 5k Bootstrapping)</option>
                </select>
              </div>
            )}

            <label
              className={`px-4 py-2 text-xs font-medium rounded-md inline-flex items-center gap-2 cursor-pointer transition-colors ${
                project
                  ? 'bg-[#1E3A5F] text-white hover:bg-[#162C49]'
                  : 'bg-slate-200 text-slate-500 cursor-not-allowed'
              }`}
            >
              {uploading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Upload className="w-3.5 h-3.5" />
              )}
              {uploading
                ? 'Computing SPSS & PLS-SEM...'
                : lang === 'ne'
                  ? 'डाटा अपलोड (.xlsx / .csv / .sav)'
                  : 'Upload Dataset (.xlsx / .csv / .sav)'}
              <input
                type="file"
                accept=".xlsx,.xls,.csv,.sav"
                disabled={!project || uploading}
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
          </div>
        </div>

        {/* Mode Tabs: IBM SPSS vs SmartPLS (PLS-SEM) */}
        <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex border border-slate-300 rounded-md overflow-hidden bg-slate-50">
            <button
              type="button"
              onClick={() => setLabMode('spss')}
              className={`px-4 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                labMode === 'spss'
                  ? 'bg-[#1E3A5F] text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              IBM SPSS Statistics (v{spssVersion})
            </button>
            <button
              type="button"
              onClick={() => setLabMode('smartpls')}
              className={`px-4 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                labMode === 'smartpls'
                  ? 'bg-[#1E3A5F] text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Network className="w-3.5 h-3.5" />
              SmartPLS {smartPlsVersion} (PLS-SEM)
            </button>
          </div>

          {datasets.length > 1 && (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-500">Dataset:</span>
              <select
                value={activeDatasetIdx}
                onChange={(e) => setActiveDatasetIdx(Number(e.target.value))}
                className="px-2.5 py-1 bg-white border border-slate-300 rounded text-xs text-slate-800"
              >
                {datasets.map((d, idx) => (
                  <option key={d.id} value={idx}>
                    {d.fileName} (N={d.rowCount})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-md px-4 py-3">
          {error}
        </div>
      )}

      {/* ==================== MODE 1: IBM SPSS STATISTICS ==================== */}
      {labMode === 'spss' && (
        <>
          {/* Interactive Version-Specific IBM SPSS Step-by-Step Guide */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">
                Step-by-Step IBM SPSS Statistics v{spssVersion} Menu Navigator
              </h2>
              <span className="text-xs text-slate-500">
                Select a test to see exact click paths for SPSS v{spssVersion}
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {SPSS_TESTS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedTest(item.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                    selectedTest === item.id
                      ? 'bg-[#1E3A5F] text-white border-[#1E3A5F]'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="p-4 bg-slate-50 border border-slate-200 rounded-md font-mono text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
              {getSpssVersionGuide(spssVersion, selectedTest)}
            </div>
          </div>

          {!activeDataset ? (
            <div className="bg-white border border-slate-200 rounded-lg p-8 text-center space-y-2">
              <BarChart3 className="w-6 h-6 text-slate-400 mx-auto" />
              <h3 className="text-sm font-semibold text-slate-900">No Raw Dataset Linked Yet</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Upload your questionnaire Excel (.xlsx), CSV (.csv), or SPSS (.sav) file above to
                cross-validate sample size, reliability (Cronbach’s Alpha), Pearson correlations,
                and SmartPLS PLS-SEM metrics against your thesis chapters.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Visual IBM SPSS Variable View & Data View Cell-Level Error Auditor */}
              {activeDataset.computedStats.editorAudit && (
                <SpssEditorAuditView
                  lang={lang}
                  editorAudit={activeDataset.computedStats.editorAudit}
                  fileName={activeDataset.fileName}
                  spssVersion={spssVersion}
                />
              )}

              {/* Cross-Check Flags vs Thesis */}
              <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Raw Data vs. Thesis Cross-Check ({activeDataset.fileName})
                  </h2>
                  <div className="text-xs font-mono text-slate-500 tabular-nums">
                    {activeDataset.rowCount} cases · {activeDataset.columnCount} columns ·{' '}
                    {activeDataset.computedStats.missingDataTotal ?? 0} missing cells
                  </div>
                </div>

                {activeDataset.crossCheckFindings.length === 0 ? (
                  <div className="flex items-center gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md p-3">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    No sample-size or Cronbach’s Alpha discrepancies detected between this dataset
                    and the active thesis manuscript.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-md">
                    {activeDataset.crossCheckFindings.map((flag) => (
                      <div key={flag.id} className="p-4 space-y-2 text-xs">
                        <div className="flex items-center gap-2">
                          <AlertTriangle
                            className={`w-4 h-4 shrink-0 ${
                              flag.severity === 'critical' ? 'text-red-600' : 'text-amber-600'
                            }`}
                          />
                          <span className="font-semibold text-slate-900">{flag.title}</span>
                          <span className="font-mono text-[11px] text-slate-500">
                            · {flag.severity.toUpperCase()}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-slate-700">
                          <div className="bg-slate-50 p-2.5 rounded border border-slate-200">
                            <span className="text-slate-500">Thesis Claim: </span>
                            {flag.thesisClaim}
                          </div>
                          <div className="bg-slate-50 p-2.5 rounded border border-slate-200 font-mono">
                            <span className="text-slate-500 font-sans">Dataset Value: </span>
                            {flag.datasetValue}
                          </div>
                        </div>
                        <p className="text-slate-600 leading-relaxed">{flag.explanation}</p>
                        <details className="pt-1">
                          <summary className="cursor-pointer text-[#1E3A5F] font-medium">
                            Show IBM SPSS v{spssVersion} Fix Steps
                          </summary>
                          <pre className="mt-2 p-3 bg-slate-50 border border-slate-200 rounded font-mono text-[11px] whitespace-pre-wrap text-slate-800">
                            {flag.spssSteps}
                          </pre>
                        </details>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Cronbach's Alpha + Descriptive Statistics Table */}
              {activeDataset.computedStats.cronbachAlpha && (
                <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-xs text-slate-500">
                      Reliability Analysis (Overall Scale)
                    </div>
                    <div className="text-lg font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                      Cronbach’s α ={' '}
                      {activeDataset.computedStats.cronbachAlpha.alpha !== null
                        ? activeDataset.computedStats.cronbachAlpha.alpha.toFixed(3)
                        : 'N/A'}
                    </div>
                  </div>
                  <div className="text-xs text-slate-600 space-y-0.5 text-right font-mono tabular-nums">
                    <div>
                      Items: {activeDataset.computedStats.cronbachAlpha.itemCount} · Valid Cases:{' '}
                      {activeDataset.computedStats.cronbachAlpha.validCases}
                    </div>
                    <div className="font-sans text-slate-700">
                      {activeDataset.computedStats.cronbachAlpha.interpretation}
                    </div>
                  </div>
                </div>
              )}

              {activeDataset.computedStats.numericVariables &&
                activeDataset.computedStats.numericVariables.length > 0 && (
                  <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                    <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70">
                      <h3 className="text-xs font-semibold text-slate-900">
                        Computed Descriptive Statistics (APA 7 Reference Values)
                      </h3>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500 bg-slate-50/40">
                            <th className="px-4 py-2.5 font-medium">Variable</th>
                            <th className="px-3 py-2.5 font-medium text-right">Valid N</th>
                            <th className="px-3 py-2.5 font-medium text-right">Missing</th>
                            <th className="px-3 py-2.5 font-medium text-right">Mean (M)</th>
                            <th className="px-3 py-2.5 font-medium text-right">Median</th>
                            <th className="px-3 py-2.5 font-medium text-right">SD</th>
                            <th className="px-3 py-2.5 font-medium text-right">Min / Max</th>
                            <th className="px-3 py-2.5 font-medium text-right">Skew</th>
                            <th className="px-4 py-2.5 font-medium text-right">Outliers</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                          {activeDataset.computedStats.numericVariables.map((v) => (
                            <tr key={v.name} className="hover:bg-slate-50/80">
                              <td className="px-4 py-2.5 font-sans font-medium text-slate-900">
                                {v.name}
                              </td>
                              <td className="px-3 py-2.5 text-right text-slate-700">{v.validN}</td>
                              <td className="px-3 py-2.5 text-right text-slate-500">
                                {v.missingN}
                              </td>
                              <td className="px-3 py-2.5 text-right text-slate-900 font-medium">
                                {v.mean.toFixed(3)}
                              </td>
                              <td className="px-3 py-2.5 text-right text-slate-700">
                                {v.median.toFixed(3)}
                              </td>
                              <td className="px-3 py-2.5 text-right text-slate-700">
                                {v.stdDev.toFixed(3)}
                              </td>
                              <td className="px-3 py-2.5 text-right text-slate-600">
                                {v.min} – {v.max}
                              </td>
                              <td className="px-3 py-2.5 text-right text-slate-600">
                                {v.skewness.toFixed(2)}
                              </td>
                              <td className="px-4 py-2.5 text-right text-slate-700">
                                {v.outlierCount}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

              {activeDataset.computedStats.correlations &&
                activeDataset.computedStats.correlations.length > 0 && (
                  <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                    <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70">
                      <h3 className="text-xs font-semibold text-slate-900">
                        Bivariate Pearson Correlations (r &amp; Two-Tailed p)
                      </h3>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500 bg-slate-50/40">
                            <th className="px-4 py-2.5 font-medium">Variable Pair</th>
                            <th className="px-3 py-2.5 font-medium text-right">N</th>
                            <th className="px-3 py-2.5 font-medium text-right">Pearson r</th>
                            <th className="px-3 py-2.5 font-medium text-right">Approx. p</th>
                            <th className="px-4 py-2.5 font-medium text-right">APA 7 Format</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                          {activeDataset.computedStats.correlations.slice(0, 12).map((c, idx) => (
                            <tr key={idx} className="hover:bg-slate-50/80">
                              <td className="px-4 py-2.5 font-sans text-slate-900">
                                {c.varA} × {c.varB}
                              </td>
                              <td className="px-3 py-2.5 text-right text-slate-600">{c.n}</td>
                              <td className="px-3 py-2.5 text-right font-medium text-slate-900">
                                {c.r.toFixed(3)}
                              </td>
                              <td className="px-3 py-2.5 text-right text-slate-700">
                                {c.approxP < 0.001
                                  ? '< .001'
                                  : c.approxP.toFixed(3).replace(/^0/, '')}
                              </td>
                              <td className="px-4 py-2.5 text-right text-slate-700">
                                r({c.n - 2}) = {c.r.toFixed(2).replace(/^0/, '')}, p{' '}
                                {c.approxP < 0.001
                                  ? '< .001'
                                  : `= ${c.approxP.toFixed(3).replace(/^0/, '')}`}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
            </div>
          )}
        </>
      )}

      {/* ==================== MODE 2: SMARTPLS (PLS-SEM) ==================== */}
      {labMode === 'smartpls' && (
        <>
          {/* Step-by-Step SmartPLS 4 / SmartPLS 3 Menu Navigator */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">
                Step-by-Step SmartPLS {smartPlsVersion} (PLS-SEM) Workflow Navigator
              </h2>
              <span className="text-xs text-slate-500">
                Hair et al. (2022) &amp; APA 7th Edition reporting paths for SmartPLS{' '}
                {smartPlsVersion}
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {SMARTPLS_PROCEDURES.map((proc) => (
                <button
                  key={proc.id}
                  type="button"
                  onClick={() => setSelectedPlsProc(proc.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                    selectedPlsProc === proc.id
                      ? 'bg-[#1E3A5F] text-white border-[#1E3A5F]'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {proc.label}
                </button>
              ))}
            </div>

            <div className="p-4 bg-slate-50 border border-slate-200 rounded-md font-mono text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
              {getSmartPlsVersionGuide(smartPlsVersion, selectedPlsProc)}
            </div>
          </div>

          {!activeDataset || !smartPls ? (
            <div className="bg-white border border-slate-200 rounded-lg p-8 text-center space-y-2">
              <Network className="w-6 h-6 text-slate-400 mx-auto" />
              <h3 className="text-sm font-semibold text-slate-900">
                No SmartPLS Dataset Computed Yet
              </h3>
              <p className="text-xs text-slate-500 max-w-lg mx-auto">
                Upload a survey Excel (.xlsx) or CSV (.csv) dataset with multi-item Likert columns
                (e.g., <span className="font-mono">Motivation_1, Motivation_2, Motivation_3</span>)
                to compute Reflective Measurement Model (Loadings, CR, AVE), Discriminant Validity
                (HTMT &amp; Fornell–Larcker), Inner VIF, R², f², SRMR, and Bootstrapped Structural
                Paths.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Visual Interactive SmartPLS 4 SEM Model Path Diagram */}
              <SmartPlsDiagram
                lang={lang}
                smartPls={smartPls}
                fileName={activeDataset.fileName}
              />

              {/* Interactive Latent Construct & Structural Model Mapper */}
              <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      PLS-SEM Latent Construct &amp; Structural Path Model ({activeDataset.fileName})
                    </h2>
                    <p className="text-xs text-slate-500">
                      Auto-grouped from your dataset indicators. Edit construct roles (Exogenous IV
                      / Mediator / Endogenous DV) or reassign indicators and re-run bootstrapping.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowMapper((v) => !v)}
                      className="px-3 py-1.5 text-xs font-medium border border-slate-300 text-slate-700 rounded-md hover:bg-slate-50"
                    >
                      {showMapper ? 'Hide Construct Editor' : 'Edit Constructs & Paths'}
                    </button>
                    <button
                      type="button"
                      disabled={runningPls}
                      onClick={() => void handleRunSmartPls(editableConstructs, smartPlsVersion)}
                      className="px-3.5 py-1.5 text-xs font-semibold bg-[#1E3A5F] text-white rounded-md hover:bg-[#162C49] inline-flex items-center gap-1.5 disabled:opacity-60"
                    >
                      {runningPls ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Play className="w-3.5 h-3.5" />
                      )}
                      Run SmartPLS {smartPlsVersion} Analysis
                    </button>
                  </div>
                </div>

                {/* Key Model Summary Strip */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-3 border-t border-slate-100 text-xs">
                  <div>
                    <div className="text-slate-500">Sample Size &amp; Bootstrapping</div>
                    <div className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                      N = {smartPls.sampleSize} · {smartPls.bootstrapSubsamples} resamples
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Constructs &amp; Structural Paths</div>
                    <div className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                      {smartPls.measurementModel.length} constructs ·{' '}
                      {smartPls.structuralPaths.length} paths
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Model Fit (Approx. SRMR)</div>
                    <div
                      className={`font-mono font-semibold tabular-nums mt-0.5 ${
                        smartPls.modelFit.status === 'good'
                          ? 'text-emerald-700'
                          : smartPls.modelFit.status === 'acceptable'
                            ? 'text-amber-700'
                            : 'text-red-700'
                      }`}
                    >
                      SRMR = {smartPls.modelFit.srmr.toFixed(3)} ({smartPls.modelFit.status})
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Quality &amp; Validity Alerts</div>
                    <div
                      className={`font-mono font-semibold tabular-nums mt-0.5 ${
                        smartPls.crossCheckFlags.length === 0
                          ? 'text-emerald-700'
                          : 'text-amber-700'
                      }`}
                    >
                      {smartPls.crossCheckFlags.length === 0
                        ? 'All Core Thresholds Passed'
                        : `${smartPls.crossCheckFlags.length} Flag(s) to Review`}
                    </div>
                  </div>
                </div>

                {/* Editable Latent Construct Builder */}
                {showMapper && (
                  <div className="pt-4 border-t border-slate-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-800">
                        Assign Numeric Indicators to Latent Constructs
                      </span>
                      <button
                        type="button"
                        onClick={addConstruct}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#1E3A5F] hover:underline"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add Construct
                      </button>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                      {editableConstructs.map((c, idx) => (
                        <div
                          key={`${c.id}-${idx}`}
                          className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-2.5"
                        >
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={c.name}
                              onChange={(e) =>
                                setEditableConstructs((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, name: e.target.value } : item
                                  )
                                )
                              }
                              className="flex-1 px-2 py-1 text-xs font-medium bg-white border border-slate-300 rounded"
                              placeholder="Construct Name"
                            />
                            <select
                              value={c.role}
                              onChange={(e) =>
                                setEditableConstructs((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? {
                                          ...item,
                                          role: e.target.value as
                                            | 'exogenous'
                                            | 'mediator'
                                            | 'endogenous',
                                        }
                                      : item
                                  )
                                )
                              }
                              className="px-2 py-1 text-[11px] bg-white border border-slate-300 rounded text-slate-700"
                            >
                              <option value="exogenous">Exogenous (IV)</option>
                              <option value="mediator">Mediator (M)</option>
                              <option value="endogenous">Endogenous (DV)</option>
                            </select>
                            {editableConstructs.length > 2 && (
                              <button
                                type="button"
                                onClick={() => removeConstruct(idx)}
                                className="text-slate-400 hover:text-red-600"
                                title="Remove construct"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {numericColumns.map((col) => {
                              const selected = c.indicators.includes(col);
                              return (
                                <button
                                  key={col}
                                  type="button"
                                  onClick={() => toggleIndicator(idx, col)}
                                  className={`px-2 py-0.5 text-[11px] font-mono rounded border ${
                                    selected
                                      ? 'bg-[#1E3A5F] text-white border-[#1E3A5F]'
                                      : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                                  }`}
                                >
                                  {col}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* SmartPLS Quality Threshold & Thesis Cross-Check Flags */}
              {smartPls.crossCheckFlags.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900">
                    SmartPLS Quality Criteria &amp; Thesis Cross-Check Findings
                  </h3>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-md">
                    {smartPls.crossCheckFlags.map((flag) => (
                      <div key={flag.id} className="p-4 space-y-2 text-xs">
                        <div className="flex items-center gap-2">
                          <AlertTriangle
                            className={`w-4 h-4 shrink-0 ${
                              flag.severity === 'critical' ? 'text-red-600' : 'text-amber-600'
                            }`}
                          />
                          <span className="font-semibold text-slate-900">{flag.title}</span>
                          <span className="font-mono text-[11px] text-slate-500">
                            · {flag.severity.toUpperCase()} · {flag.computedValue}
                          </span>
                        </div>
                        <p className="text-slate-600 leading-relaxed">{flag.explanation}</p>
                        <details>
                          <summary className="cursor-pointer text-[#1E3A5F] font-medium">
                            Show SmartPLS {smartPlsVersion} Step-by-Step Resolution
                          </summary>
                          <pre className="mt-2 p-3 bg-slate-50 border border-slate-200 rounded font-mono text-[11px] whitespace-pre-wrap text-slate-800">
                            {flag.smartPlsSteps}
                          </pre>
                        </details>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Table 1: Reflective Measurement Model (Outer Model) */}
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-900">
                    Table 1 · Measurement Model Assessment (Outer Loadings, α, rho_A, CR, AVE, R²)
                  </h3>
                  <span className="text-[11px] text-slate-500 font-mono">
                    Hair et al. (2022): Loading ≥ .708 · α/CR ≥ .70 · AVE ≥ .50
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 bg-slate-50/40">
                        <th className="px-4 py-2.5 font-medium">Latent Construct</th>
                        <th className="px-3 py-2.5 font-medium">Indicators (Loading / Outer VIF)</th>
                        <th className="px-3 py-2.5 font-medium text-right">α</th>
                        <th className="px-3 py-2.5 font-medium text-right">rho_A</th>
                        <th className="px-3 py-2.5 font-medium text-right">CR (rho_c)</th>
                        <th className="px-3 py-2.5 font-medium text-right">AVE</th>
                        <th className="px-3 py-2.5 font-medium text-right">R² / Adj R²</th>
                        <th className="px-4 py-2.5 font-medium text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                      {smartPls.measurementModel.map((m) => (
                        <tr key={m.id} className="hover:bg-slate-50/80 align-top">
                          <td className="px-4 py-3 font-sans">
                            <div className="font-semibold text-slate-900">{m.name}</div>
                            <div className="text-[11px] text-slate-500 uppercase">{m.role}</div>
                          </td>
                          <td className="px-3 py-3 text-[11px] space-y-1">
                            {m.indicators.map((ind) => (
                              <div key={ind.indicator} className="flex items-center gap-2">
                                <span className="text-slate-800">{ind.indicator}:</span>
                                <span
                                  className={
                                    ind.status === 'retain'
                                      ? 'text-emerald-700 font-medium'
                                      : ind.status === 'borderline'
                                        ? 'text-amber-700 font-medium'
                                        : 'text-red-700 font-semibold'
                                  }
                                >
                                  {ind.loading.toFixed(3)}
                                </span>
                                <span className="text-slate-400">
                                  (VIF {ind.outerVif.toFixed(2)})
                                </span>
                              </div>
                            ))}
                          </td>
                          <td className="px-3 py-3 text-right text-slate-700">
                            {m.cronbachAlpha.toFixed(3)}
                          </td>
                          <td className="px-3 py-3 text-right text-slate-700">
                            {m.rhoA.toFixed(3)}
                          </td>
                          <td
                            className={`px-3 py-3 text-right font-medium ${
                              m.compositeReliability >= 0.7 ? 'text-slate-900' : 'text-red-700'
                            }`}
                          >
                            {m.compositeReliability.toFixed(3)}
                          </td>
                          <td
                            className={`px-3 py-3 text-right font-semibold ${
                              m.ave >= 0.5 ? 'text-emerald-700' : 'text-red-700'
                            }`}
                          >
                            {m.ave.toFixed(3)}
                          </td>
                          <td className="px-3 py-3 text-right text-slate-700">
                            {m.rSquared !== null
                              ? `${m.rSquared.toFixed(3)} / ${m.adjRSquared?.toFixed(3)}`
                              : '—'}
                          </td>
                          <td className="px-4 py-3 text-right font-sans">
                            <span
                              className={`text-xs font-semibold ${
                                m.convergentStatus === 'pass'
                                  ? 'text-emerald-700'
                                  : m.convergentStatus === 'warning'
                                    ? 'text-amber-700'
                                    : 'text-red-700'
                              }`}
                            >
                              {m.convergentStatus === 'pass'
                                ? 'Valid'
                                : m.convergentStatus === 'warning'
                                  ? 'Borderline'
                                  : 'Low AVE/CR'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Table 2 & 3: Discriminant Validity (HTMT & Fornell-Larcker Side-by-Side) */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* HTMT Ratio Matrix */}
                <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-slate-900">
                      Table 2A · Discriminant Validity (HTMT Matrix)
                    </h3>
                    <span className="text-[11px] font-mono text-slate-500">
                      Threshold &lt; 0.85 (max 0.90)
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500 bg-slate-50/40">
                          <th className="px-4 py-2 font-medium">Construct</th>
                          {smartPls.htmtMatrix.constructs.map((c) => (
                            <th key={c} className="px-3 py-2 font-medium text-right">
                              {c}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                        {smartPls.htmtMatrix.constructs.map((rowName, rIdx) => (
                          <tr key={rowName}>
                            <td className="px-4 py-2 font-sans font-medium text-slate-900">
                              {rowName}
                            </td>
                            {smartPls.htmtMatrix.values[rIdx].map((val, cIdx) => (
                              <td
                                key={cIdx}
                                className={`px-3 py-2 text-right ${
                                  val === null
                                    ? 'text-slate-300'
                                    : val >= 0.9
                                      ? 'text-red-700 font-semibold'
                                      : val >= 0.85
                                        ? 'text-amber-700 font-semibold'
                                        : 'text-emerald-700'
                                }`}
                              >
                                {val === null ? '—' : val.toFixed(3)}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Fornell-Larcker Matrix */}
                <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-slate-900">
                      Table 2B · Fornell–Larcker Criterion (Diagonal = √AVE)
                    </h3>
                    <span className="text-[11px] font-mono text-slate-500">
                      √AVE &gt; inter-construct r
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500 bg-slate-50/40">
                          <th className="px-4 py-2 font-medium">Construct</th>
                          {smartPls.fornellLarcker.constructs.map((c) => (
                            <th key={c} className="px-3 py-2 font-medium text-right">
                              {c}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                        {smartPls.fornellLarcker.constructs.map((rowName, rIdx) => (
                          <tr key={rowName}>
                            <td className="px-4 py-2 font-sans font-medium text-slate-900">
                              {rowName}
                            </td>
                            {smartPls.fornellLarcker.values[rIdx].map((val, cIdx) => (
                              <td
                                key={cIdx}
                                className={`px-3 py-2 text-right ${
                                  rIdx === cIdx
                                    ? 'font-bold text-[#1E3A5F] bg-slate-50/70'
                                    : val === null
                                      ? 'text-slate-300'
                                      : 'text-slate-700'
                                }`}
                              >
                                {val === null ? '—' : val.toFixed(3)}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* Table 3: Structural Model & Bootstrapping Path Coefficients */}
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-900">
                    Table 3 · Structural Model &amp; Bootstrapping Path Coefficients (Two-Tailed α =
                    .05)
                  </h3>
                  <span className="text-[11px] font-mono text-slate-500">
                    Supported when |t| ≥ 1.96 &amp; p &lt; .05 · Inner VIF &lt; 3.3 ideal
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 bg-slate-50/40">
                        <th className="px-4 py-2.5 font-medium">Structural Path</th>
                        <th className="px-3 py-2.5 font-medium text-right">Original β</th>
                        <th className="px-3 py-2.5 font-medium text-right">SE</th>
                        <th className="px-3 py-2.5 font-medium text-right">t-stat</th>
                        <th className="px-3 py-2.5 font-medium text-right">p-value</th>
                        <th className="px-3 py-2.5 font-medium text-right">95% CI [LL, UL]</th>
                        <th className="px-3 py-2.5 font-medium text-right">Inner VIF</th>
                        <th className="px-3 py-2.5 font-medium text-right">f²</th>
                        <th className="px-4 py-2.5 font-medium text-right">Decision</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                      {smartPls.structuralPaths.map((p, idx) => (
                        <tr key={idx} className="hover:bg-slate-50/80">
                          <td className="px-4 py-2.5 font-sans font-medium text-slate-900">
                            {p.from} → {p.to}
                          </td>
                          <td className="px-3 py-2.5 text-right font-semibold text-slate-900">
                            {p.beta.toFixed(3)}
                          </td>
                          <td className="px-3 py-2.5 text-right text-slate-600">
                            {p.stdError.toFixed(3)}
                          </td>
                          <td className="px-3 py-2.5 text-right text-slate-800">
                            {p.tStat.toFixed(2)}
                          </td>
                          <td className="px-3 py-2.5 text-right text-slate-800">
                            {p.pValue < 0.001
                              ? '< .001'
                              : p.pValue.toFixed(3).replace(/^0/, '')}
                          </td>
                          <td className="px-3 py-2.5 text-right text-slate-600">
                            [{p.ciLower.toFixed(3)}, {p.ciUpper.toFixed(3)}]
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right ${
                              p.innerVif >= 5
                                ? 'text-red-700 font-semibold'
                                : p.innerVif >= 3.3
                                  ? 'text-amber-700 font-semibold'
                                  : 'text-slate-700'
                            }`}
                          >
                            {p.innerVif.toFixed(2)}
                          </td>
                          <td className="px-3 py-2.5 text-right text-slate-700">
                            {p.fSquared.toFixed(3)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-sans">
                            <span
                              className={`text-xs font-semibold ${
                                p.supported ? 'text-emerald-700' : 'text-slate-500'
                              }`}
                            >
                              {p.supported ? 'Supported' : 'Not Supported'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* APA 7 / Hair et al. (2022) Ready-to-Cite Chapter 4 Reporting Prose */}
              <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-slate-900">
                      APA 7th Edition &amp; Hair et al. (2022) Chapter 4 Reporting Reference
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      {smartPls.modelFit.interpretation}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyApaSummary}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 text-slate-700 rounded-md hover:bg-slate-50"
                  >
                    {copiedApa ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-700" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" /> Copy Summary
                      </>
                    )}
                  </button>
                </div>
                <pre className="p-4 bg-slate-50 border border-slate-200 rounded-md font-serif text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                  {smartPls.apaSummary}
                </pre>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
