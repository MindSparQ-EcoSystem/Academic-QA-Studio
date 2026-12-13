import React, { useEffect, useState } from 'react';
import { Plus, Trash2, Globe, Loader2, ExternalLink } from 'lucide-react';
import {
  AcademicRuleDef,
  LINCOLN_APA7_RULES,
  Lang,
} from '../shared/academicRules';
import { ByokSettings, CustomRuleRecord } from '../types';
import { apiFetch } from '../lib/api';

interface RulesEnginePanelProps {
  lang: Lang;
  byok: ByokSettings;
}

export const RulesEnginePanel: React.FC<RulesEnginePanelProps> = ({ lang, byok }) => {
  const [customRules, setCustomRules] = useState<CustomRuleRecord[]>([]);
  const [selectedLevel, setSelectedLevel] = useState<string>('all');
  const [expandedRuleId, setExpandedRuleId] = useState<string>(
    LINCOLN_APA7_RULES[0].ruleId
  );

  // Add custom rule form
  const [ruleName, setRuleName] = useState('');
  const [expectedValue, setExpectedValue] = useState('');
  const [level, setLevel] = useState('university');
  const [category, setCategory] = useState('formatting');
  const [severity, setSeverity] = useState('major');
  const [saving, setSaving] = useState(false);

  // Grounded Citation / Rule verifier
  const [verifyQuery, setVerifyQuery] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<{
    verificationText: string;
    sources: { uri: string; title?: string }[];
  } | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch<{ builtInRules: AcademicRuleDef[]; customRules: CustomRuleRecord[] }>(
      '/api/rules',
      {},
      byok
    )
      .then((res) => setCustomRules(res.customRules || []))
      .catch(() => {});
  }, []);

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleName.trim() || !expectedValue.trim()) return;
    setSaving(true);
    setError('');
    try {
      const res = await apiFetch<{ rule: CustomRuleRecord }>(
        '/api/rules',
        {
          method: 'POST',
          body: JSON.stringify({
            ruleName,
            expectedValue,
            level,
            category,
            severity,
            autoFixAllowed: category === 'formatting',
          }),
        },
        byok
      );
      setCustomRules((prev) => [res.rule, ...prev]);
      setRuleName('');
      setExpectedValue('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save rule.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRule = async (id: number) => {
    try {
      await apiFetch(`/api/rules/${id}`, { method: 'DELETE' }, byok);
      setCustomRules((prev) => prev.filter((r) => r.id !== id));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleVerifyCitation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyQuery.trim()) return;
    setVerifying(true);
    setError('');
    try {
      const res = await apiFetch<{
        verificationText: string;
        sources: { uri: string; title?: string }[];
      }>(
        '/api/research/verify',
        {
          method: 'POST',
          body: JSON.stringify({ query: verifyQuery }),
        },
        byok
      );
      setVerifyResult(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setVerifying(false);
    }
  };

  const filteredBuiltIn = LINCOLN_APA7_RULES.filter(
    (r) => selectedLevel === 'all' || r.level === selectedLevel
  );

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-2">
        <h1 className="text-lg font-semibold text-slate-900">
          {lang === 'ne'
            ? 'लिन्कन युनिभर्सिटी र APA 7th Edition नियम इन्जिन'
            : 'Lincoln University & APA 7th Edition Rules Engine'}
        </h1>
        <p className="text-xs text-slate-600 leading-relaxed max-w-3xl">
          {lang === 'ne'
            ? 'प्रत्येक त्रुटि अनुमानको आधारमा होइन, प्रमाणित नियमको आधारमा जाँचिन्छ। युनिभर्सिटी गाइडलाइनले सामान्य APA 7 सँग बाझिएमा युनिभर्सिटी नियमलाई प्राथमिकता दिइन्छ।'
            : 'Every audit finding is backed by a documented five-tier rule hierarchy: Level 1 University Requirements (highest priority) -> Level 2 APA 7th Edition -> Level 3 Research Methodology & SPSS -> Level 4 Ethics & Integrity -> Level 5 Custom Institutional Rules.'}
        </p>

        <div className="flex flex-wrap items-center gap-1.5 pt-2">
          {[
            { id: 'all', label: 'All Tiers' },
            { id: 'university', label: 'L1 · Lincoln University' },
            { id: 'apa7', label: 'L2 · APA 7th Edition' },
            { id: 'methodology', label: 'L3 · Methodology & SPSS' },
            { id: 'ethics', label: 'L4 · Ethics & Originality' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSelectedLevel(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                selectedLevel === tab.id
                  ? 'bg-[#1E3A5F] text-white border-[#1E3A5F]'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-md px-4 py-3">
          {error}
        </div>
      )}

      {/* Grounded Citation, DOI & APA 7 Rule Live Verifier */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Live Citation, DOI &amp; APA 7 Verification (Google Search Grounded)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Verify whether a journal article, DOI, author year, or Lincoln University guideline requirement is authentic before citing.
          </p>
        </div>

        <form onSubmit={handleVerifyCitation} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={verifyQuery}
            onChange={(e) => setVerifyQuery(e.target.value)}
            placeholder="Paste a reference, DOI (e.g. 10.1016/...), or ask an APA 7 / Lincoln rule question..."
            className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-[#1E3A5F]"
          />
          <button
            type="submit"
            disabled={verifying || !verifyQuery.trim()}
            className="px-4 py-2 text-xs font-medium bg-[#1E3A5F] text-white rounded-md hover:bg-[#162C49] inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50"
          >
            {verifying ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Globe className="w-3.5 h-3.5" />
            )}
            Verify Source
          </button>
        </form>

        {verifyResult && (
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-md space-y-3 text-xs">
            <div className="text-slate-800 whitespace-pre-wrap leading-relaxed">
              {verifyResult.verificationText}
            </div>
            {verifyResult.sources.length > 0 && (
              <div className="pt-2 border-t border-slate-200 space-y-1">
                <div className="font-medium text-slate-600">Grounded Sources</div>
                {verifyResult.sources.slice(0, 6).map((s, idx) => (
                  <a
                    key={idx}
                    href={s.uri}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1.5 text-[#1E3A5F] hover:underline truncate"
                  >
                    <ExternalLink className="w-3 h-3 shrink-0" />
                    <span className="truncate">{s.title || s.uri}</span>
                  </a>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Built-in Rules Library with Google Docs & MS Word Step Guides */}
      <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200 overflow-hidden">
        {filteredBuiltIn.map((rule) => {
          const isOpen = expandedRuleId === rule.ruleId;
          return (
            <div key={rule.ruleId} className="p-5">
              <button
                type="button"
                onClick={() => setExpandedRuleId(isOpen ? '' : rule.ruleId)}
                className="w-full text-left flex flex-wrap items-start justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-500">
                    <span className="font-semibold text-slate-900">{rule.ruleId}</span>
                    <span aria-hidden="true">·</span>
                    <span>{rule.standard}</span>
                    <span aria-hidden="true">·</span>
                    <span className="uppercase">{rule.severity}</span>
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    {lang === 'ne' ? `${rule.ruleName} — ${rule.ruleNameNe}` : rule.ruleName}
                  </h3>
                </div>
                <span className="text-xs text-[#1E3A5F] font-medium">
                  {isOpen ? 'Hide Guide' : 'Inspect Standard & Fix Steps'}
                </span>
              </button>

              {isOpen && (
                <div className="mt-4 pt-4 border-t border-slate-100 space-y-4 text-xs">
                  <div>
                    <div className="font-semibold text-slate-700 mb-1">
                      Required Standard Specification
                    </div>
                    <p className="text-slate-800 leading-relaxed">{rule.expectedValue}</p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md space-y-1.5">
                      <div className="font-semibold text-slate-900">
                        Google Docs Step-by-Step Fix
                      </div>
                      <p className="whitespace-pre-wrap text-slate-700 leading-relaxed">
                        {rule.googleDocsGuide}
                      </p>
                    </div>
                    <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md space-y-1.5">
                      <div className="font-semibold text-slate-900">
                        Microsoft Word Step-by-Step Fix
                      </div>
                      <p className="whitespace-pre-wrap text-slate-700 leading-relaxed">
                        {rule.msWordGuide}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>Edition: {rule.version}</span>
                    {rule.sourceUrl && (
                      <a
                        href={rule.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[#1E3A5F] hover:underline inline-flex items-center gap-1"
                      >
                        Official Reference <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Level 5: Custom Faculty / University Rules persisted to PostgreSQL */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Level 5 · Custom University / Supervisor Rules
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Add specific rules from your faculty handbook (e.g., 1.5 line spacing instead of 2.0, specific margin rules, or Nepal ethics committee disclosure). These are automatically enforced during every AI audit.
          </p>
        </div>

        <form onSubmit={handleAddRule} className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs">
          <input
            type="text"
            value={ruleName}
            onChange={(e) => setRuleName(e.target.value)}
            placeholder="Rule Name (e.g. Faculty Abstract Word Limit)"
            className="md:col-span-4 px-3 py-2 border border-slate-300 rounded-md"
            required
          />
          <input
            type="text"
            value={expectedValue}
            onChange={(e) => setExpectedValue(e.target.value)}
            placeholder="Expected Value / Condition (e.g. Abstract must be <= 300 words, single paragraph)"
            className="md:col-span-5 px-3 py-2 border border-slate-300 rounded-md"
            required
          />
          <select
            value={severity}
            onChange={(e) => setSeverity(e.target.value)}
            className="md:col-span-1 px-2 py-2 border border-slate-300 rounded-md bg-white"
          >
            <option value="critical">Critical</option>
            <option value="major">Major</option>
            <option value="minor">Minor</option>
          </select>
          <button
            type="submit"
            disabled={saving}
            className="md:col-span-2 px-3 py-2 bg-[#1E3A5F] text-white font-medium rounded-md hover:bg-[#162C49] inline-flex items-center justify-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Rule
          </button>
        </form>

        {customRules.length > 0 && (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-md">
            {customRules.map((cr) => (
              <div
                key={cr.id}
                className="px-4 py-3 flex items-center justify-between gap-4 text-xs"
              >
                <div>
                  <div className="font-mono text-[11px] text-slate-500">
                    {cr.ruleCode} · {cr.level} · {cr.severity.toUpperCase()}
                  </div>
                  <div className="font-medium text-slate-900 mt-0.5">{cr.ruleName}</div>
                  <div className="text-slate-600 mt-0.5">{cr.expectedValue}</div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteRule(cr.id)}
                  className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                  aria-label="Delete custom rule"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
