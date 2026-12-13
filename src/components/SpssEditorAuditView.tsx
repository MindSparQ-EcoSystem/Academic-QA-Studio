import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  XCircle,
} from 'lucide-react';
import type { SpssEditorAudit } from '../types';
import type { Lang } from '../shared/academicRules';

interface SpssEditorAuditViewProps {
  lang: Lang;
  editorAudit: SpssEditorAudit;
  fileName: string;
  spssVersion: string;
}

export const SpssEditorAuditView: React.FC<SpssEditorAuditViewProps> = ({
  lang,
  editorAudit,
  fileName,
  spssVersion,
}) => {
  const [selectedTip, setSelectedTip] = useState<{
    title: string;
    message: string;
    fixTip: string;
  } | null>(null);

  const cellErrorMap = useMemo(() => {
    const map = new Map<string, (typeof editorAudit.dataCellErrors)[number]>();
    for (const err of editorAudit.dataCellErrors) {
      map.set(`${err.rowIndex}::${err.colName}`, err);
    }
    return map;
  }, [editorAudit.dataCellErrors]);

  const allVarErrors = useMemo(
    () =>
      editorAudit.variableRows.flatMap((vr) =>
        vr.errors.map((e) => ({
          varName: vr.name,
          ...e,
        }))
      ),
    [editorAudit.variableRows]
  );

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
      {/* IBM SPSS Statistics Window Header */}
      <div className="bg-[#1B3A5C] text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded bg-sky-500/20 border border-sky-300/30 flex items-center justify-center">
            <Database className="w-4 h-4 text-sky-200" />
          </div>
          <div>
            <h2 className="text-sm font-bold tracking-wide">
              {lang === 'ne'
                ? `IBM SPSS Statistics v${spssVersion} — Variable View र Data View त्रुटि जाँच`
                : `IBM SPSS STATISTICS v${spssVersion} — VARIABLE VIEW & DATA VIEW AUDIT`}
            </h2>
            <p className="text-[11px] text-sky-200">
              {fileName} ·{' '}
              {lang === 'ne'
                ? 'रातो बक्समा क्लिक गरी ठ्याक्क कुन कोठामा के गल्ती भयो र कसरी सच्याउने हेर्नुहोस्'
                : 'Click any red highlighted SPSS cell to see the exact error and fix'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
          <span
            className={`px-2.5 py-1 rounded border ${
              editorAudit.totalVariableErrors > 0
                ? 'bg-red-500/25 border-red-300/50 text-white'
                : 'bg-emerald-500/25 border-emerald-300/50 text-white'
            }`}
          >
            Variable View: {editorAudit.totalVariableErrors} error(s)
          </span>
          <span
            className={`px-2.5 py-1 rounded border ${
              editorAudit.totalDataCellErrors > 0
                ? 'bg-red-500/25 border-red-300/50 text-white'
                : 'bg-emerald-500/25 border-emerald-300/50 text-white'
            }`}
          >
            Data View: {editorAudit.totalDataCellErrors} cell issue(s)
          </span>
        </div>
      </div>

      <div className="p-5 space-y-6 bg-[#F8FAFC]">
        {/* Interactive Selected Error Banner */}
        {selectedTip && (
          <div className="p-4 rounded-lg bg-red-50 border-2 border-red-300 text-xs flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1 max-w-3xl">
              <div className="font-bold text-red-900 flex items-center gap-1.5">
                <XCircle className="w-4 h-4 text-red-600 shrink-0" />
                <span>{selectedTip.title}</span>
              </div>
              <p className="text-red-950">{selectedTip.message}</p>
              <p className="text-slate-800 font-medium pt-0.5">
                <strong>FIX:</strong> {selectedTip.fixTip}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedTip(null)}
              className="text-[11px] underline text-slate-600"
            >
              Close
            </button>
          </div>
        )}

        {/* SECTION 1: IBM SPSS VARIABLE VIEW */}
        <div className="bg-white border border-slate-300 rounded-lg overflow-hidden shadow-xs">
          <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-300 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 text-[11px] font-bold bg-[#1E3A5F] text-white rounded">
                1. VARIABLE VIEW
              </span>
              <span className="text-xs font-semibold text-slate-800">
                {lang === 'ne'
                  ? 'भेरिएबल नाम, डाटा टाइप, Value Labels र Measure जाँच'
                  : 'Variable Naming, Data Type, Value Labels & Measure Check'}
              </span>
            </div>
            <span className="text-[11px] text-slate-500">
              {editorAudit.variableRows.length} variables inspected
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-300 text-slate-700 font-semibold">
                  <th className="px-2.5 py-2 border-r border-slate-200 text-center w-8">#</th>
                  <th className="px-3 py-2 border-r border-slate-200">Name</th>
                  <th className="px-3 py-2 border-r border-slate-200">Type</th>
                  <th className="px-2.5 py-2 border-r border-slate-200 text-right">Width</th>
                  <th className="px-2.5 py-2 border-r border-slate-200 text-right">Decimals</th>
                  <th className="px-3 py-2 border-r border-slate-200">Label</th>
                  <th className="px-3 py-2 border-r border-slate-200">Values</th>
                  <th className="px-3 py-2 border-r border-slate-200">Missing</th>
                  <th className="px-3 py-2 border-r border-slate-200">Measure</th>
                  <th className="px-3 py-2">Audit Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 font-mono">
                {editorAudit.variableRows.map((vr) => {
                  const nameErr = vr.errors.find((e) => e.field === 'name');
                  const typeErr = vr.errors.find((e) => e.field === 'type');
                  const valuesErr = vr.errors.find((e) => e.field === 'values');
                  const measureErr = vr.errors.find((e) => e.field === 'measure');

                  return (
                    <tr key={vr.index} className="hover:bg-slate-50/70">
                      <td className="px-2.5 py-2 border-r border-slate-200 text-center bg-slate-50 text-slate-500">
                        {vr.index}
                      </td>
                      <td
                        onClick={() =>
                          nameErr &&
                          setSelectedTip({
                            title: `Variable Name Error: "${vr.name}"`,
                            message: lang === 'ne' ? nameErr.messageNe : nameErr.message,
                            fixTip: nameErr.fixTip,
                          })
                        }
                        className={`px-3 py-2 border-r border-slate-200 font-semibold ${
                          nameErr
                            ? 'bg-red-100 text-red-900 ring-2 ring-inset ring-red-500 cursor-pointer'
                            : 'text-slate-900'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1">
                          {vr.name}
                          {nameErr && <XCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />}
                        </span>
                      </td>
                      <td
                        onClick={() =>
                          typeErr &&
                          setSelectedTip({
                            title: `Wrong Data Type in "${vr.name}"`,
                            message: lang === 'ne' ? typeErr.messageNe : typeErr.message,
                            fixTip: typeErr.fixTip,
                          })
                        }
                        className={`px-3 py-2 border-r border-slate-200 ${
                          typeErr
                            ? 'bg-red-100 text-red-900 font-bold ring-2 ring-inset ring-red-500 cursor-pointer'
                            : 'text-slate-700'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1">
                          {vr.type}
                          {typeErr && <XCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />}
                        </span>
                      </td>
                      <td className="px-2.5 py-2 border-r border-slate-200 text-right text-slate-600">
                        {vr.width}
                      </td>
                      <td className="px-2.5 py-2 border-r border-slate-200 text-right text-slate-600">
                        {vr.decimals}
                      </td>
                      <td className="px-3 py-2 border-r border-slate-200 font-sans text-slate-700">
                        {vr.label}
                      </td>
                      <td
                        onClick={() =>
                          valuesErr &&
                          setSelectedTip({
                            title: `Missing Value Labels for "${vr.name}"`,
                            message: lang === 'ne' ? valuesErr.messageNe : valuesErr.message,
                            fixTip: valuesErr.fixTip,
                          })
                        }
                        className={`px-3 py-2 border-r border-slate-200 font-sans ${
                          valuesErr
                            ? 'bg-amber-100 text-amber-950 font-bold ring-2 ring-inset ring-amber-500 cursor-pointer'
                            : 'text-slate-600'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1">
                          {vr.values}
                          {valuesErr && (
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          )}
                        </span>
                      </td>
                      <td className="px-3 py-2 border-r border-slate-200 font-sans text-slate-600">
                        {vr.missing}
                      </td>
                      <td
                        onClick={() =>
                          measureErr &&
                          setSelectedTip({
                            title: `Wrong Measure Level on "${vr.name}"`,
                            message: lang === 'ne' ? measureErr.messageNe : measureErr.message,
                            fixTip: measureErr.fixTip,
                          })
                        }
                        className={`px-3 py-2 border-r border-slate-200 font-sans ${
                          measureErr
                            ? 'bg-red-100 text-red-900 font-bold ring-2 ring-inset ring-red-500 cursor-pointer'
                            : 'text-slate-700'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1">
                          {vr.measure}
                          {measureErr && <XCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />}
                        </span>
                      </td>
                      <td className="px-3 py-2 font-sans">
                        {vr.errors.length === 0 ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            OK
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-red-700 font-semibold">
                            <XCircle className="w-3.5 h-3.5" />
                            {vr.errors.length} Fix Needed
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Inline Variable View Error Callouts */}
          {allVarErrors.length > 0 && (
            <div className="p-3.5 bg-red-50/50 border-t border-red-200 grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
              {allVarErrors.map((err, idx) => (
                <div
                  key={idx}
                  className="p-2.5 bg-white border border-red-200 rounded-md space-y-1"
                >
                  <div className="font-bold text-red-800">
                    ✕ {err.varName} ({err.field.toUpperCase()})
                  </div>
                  <p className="text-slate-800">
                    {lang === 'ne' ? err.messageNe : err.message}
                  </p>
                  <p className="text-[11px] text-emerald-800 font-medium">
                    → {err.fixTip}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* SECTION 2: IBM SPSS DATA VIEW */}
        <div className="bg-white border border-slate-300 rounded-lg overflow-hidden shadow-xs">
          <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-300 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 text-[11px] font-bold bg-[#1E3A5F] text-white rounded">
                2. DATA VIEW
              </span>
              <span className="text-xs font-semibold text-slate-800">
                {lang === 'ne'
                  ? 'प्रत्येक कोठाको डाटा जाँच (अक्षर, खाली कोठा, वा ९९ जस्तो गलत मान)'
                  : 'Cell-Level Data Entry Audit (Text in Numeric, Missing Blanks & Outliers)'}
              </span>
            </div>
            <span className="text-[11px] text-slate-500">
              Showing first {editorAudit.previewRows.length} rows
            </span>
          </div>

          <div className="overflow-x-auto max-h-[320px] overflow-y-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="sticky top-0 z-10">
                <tr className="bg-slate-50 border-b border-slate-300 text-slate-700 font-semibold">
                  <th className="px-2.5 py-2 border-r border-slate-200 text-center w-10 bg-slate-100">
                    Case
                  </th>
                  {editorAudit.previewColumns.map((col) => (
                    <th
                      key={col}
                      className="px-3 py-2 border-r border-slate-200 whitespace-nowrap"
                    >
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 font-mono">
                {editorAudit.previewRows.map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-slate-50/70">
                    <td className="px-2.5 py-1.5 border-r border-slate-200 text-center bg-slate-50 text-slate-500 font-semibold">
                      {rIdx + 1}
                    </td>
                    {editorAudit.previewColumns.map((col) => {
                      const val = row[col] ?? '';
                      const cellErr = cellErrorMap.get(`${rIdx}::${col}`);
                      return (
                        <td
                          key={col}
                          onClick={() =>
                            cellErr &&
                            setSelectedTip({
                              title: `Data View Cell Error · Row ${cellErr.caseNumber}, "${cellErr.colName}"`,
                              message: lang === 'ne' ? cellErr.messageNe : cellErr.message,
                              fixTip: cellErr.fixTip,
                            })
                          }
                          className={`px-3 py-1.5 border-r border-slate-200 whitespace-nowrap ${
                            cellErr
                              ? 'bg-red-100 text-red-900 font-bold ring-2 ring-inset ring-red-500 cursor-pointer'
                              : 'text-slate-800'
                          }`}
                        >
                          {cellErr ? (
                            <span className="inline-flex items-center gap-1">
                              <span>{val === '' ? '[Missing]' : val}</span>
                              <XCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                            </span>
                          ) : (
                            val
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Inline Data View Cell Error Explanations */}
          {editorAudit.dataCellErrors.length > 0 && (
            <div className="p-3.5 bg-red-50/50 border-t border-red-200 grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
              {editorAudit.dataCellErrors.slice(0, 6).map((err, idx) => (
                <div
                  key={idx}
                  className="p-2.5 bg-white border border-red-200 rounded-md space-y-1"
                >
                  <div className="font-bold text-red-800">
                    ✕ Row {err.caseNumber} · {err.colName} (
                    {err.rawValue === '' ? 'Blank' : `"${err.rawValue}"`})
                  </div>
                  <p className="text-slate-800">
                    {lang === 'ne' ? err.messageNe : err.message}
                  </p>
                  <p className="text-[11px] text-emerald-800 font-medium">
                    → {err.fixTip}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 4-Step IBM SPSS Data Cleaning & Fix Guide (Matching Reference Image 3) */}
      <div className="border-t border-slate-200 bg-slate-50/70 p-5">
        <div className="text-xs font-bold uppercase tracking-wide text-[#1E3A5F] mb-3">
          {lang === 'ne'
            ? `SPSS v${spssVersion} मा डाटा सफा गर्ने ४ सजिला चरणहरू (Step-by-Step Guide)`
            : `Step-by-Step IBM SPSS v${spssVersion} Data Setup & Cleaning Guide`}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          {[
            {
              step: 'STEP 1',
              title: lang === 'ne' ? 'Variable View नाम र Type मिलाउने' : 'Fix Variable Names & Types',
              body: 'Click Variable View tab → remove spaces in Name (use underscore e.g. Sat_2) → ensure numeric fields are Type: Numeric.',
            },
            {
              step: 'STEP 2',
              title: lang === 'ne' ? 'Value Labels सेट गर्ने' : 'Define Categorical Value Labels',
              body: 'In Variable View → Values column → click "..." → assign 1=Male, 2=Female (or 1=Strongly Disagree … 5=Strongly Agree) → OK.',
            },
            {
              step: 'STEP 3',
              title: lang === 'ne' ? 'सही Measure छान्ने' : 'Verify Measurement Levels',
              body: 'Set Measure correctly: Nominal for categories (Gender), Ordinal for Likert items, Scale for continuous scores/Age.',
            },
            {
              step: 'STEP 4',
              title: lang === 'ne' ? 'Data View त्रुटि र Outliers सफा गर्ने' : 'Clean Data View & Outliers',
              body: 'Switch to Data View → replace text typos ("twenty-six" → 26), fill/code blanks, and run Analyze → Descriptive Statistics → Frequencies to catch 99 outliers.',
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
