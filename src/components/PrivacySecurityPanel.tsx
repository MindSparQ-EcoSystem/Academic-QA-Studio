import React, { useEffect, useState } from 'react';
import { ShieldCheck, KeyRound, Trash2, Lock, Eraser } from 'lucide-react';
import { AuditLogRecord, ByokSettings, ThesisProject } from '../types';
import { Lang } from '../shared/academicRules';
import { apiFetch } from '../lib/api';

interface PrivacySecurityPanelProps {
  lang: Lang;
  byok: ByokSettings;
  onByokChange: (next: ByokSettings) => void;
  projects: ThesisProject[];
  onDeleteProject: (projectId: number) => Promise<void>;
}

export const PrivacySecurityPanel: React.FC<PrivacySecurityPanelProps> = ({
  lang,
  byok,
  onByokChange,
  projects,
  onDeleteProject,
}) => {
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [savedBanner, setSavedBanner] = useState('');

  useEffect(() => {
    apiFetch<{ logs: AuditLogRecord[] }>('/api/audit-logs', {}, byok)
      .then((res) => setLogs(res.logs || []))
      .catch(() => {});
  }, []);

  const handleWipeKey = () => {
    onByokChange({ provider: 'managed', apiKey: '', model: '' });
    setSavedBanner('Session key wiped from memory. Reverted to Private Server Proxy.');
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-2">
        <h1 className="text-lg font-semibold text-slate-900">
          {lang === 'ne'
            ? 'डाटा गोपनीयता, सुरक्षा र ब्रिंग योर ओन की (BYOK)'
            : 'Data Privacy, Isolation & Bring Your Own Key (BYOK)'}
        </h1>
        <p className="text-xs text-slate-600 leading-relaxed max-w-3xl">
          {lang === 'ne'
            ? 'तपाईंको थेसिस र SPSS डाटा सार्वजनिक डाटाबेसमा राखिँदैन। प्रत्येक डकुमेन्ट तपाईंको निजी अकाउन्टमा मात्र सीमित हुन्छ र चाहेको बेला स्थायी रूपमा मेटाउन सकिन्छ।'
            : 'Your uploaded theses, SPSS datasets, and audit reports are strictly isolated to your authenticated Google account. Documents are never published or indexed publicly, and you retain full deletion control.'}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Bring Your Own Key (Memory-Only Private Session Vault) */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#1E3A5F]" />
              AI Provider &amp; Bring Your Own Key (Session-Only)
            </h2>
            {byok.provider !== 'managed' && byok.apiKey && (
              <button
                type="button"
                onClick={handleWipeKey}
                className="text-xs text-red-700 hover:underline inline-flex items-center gap-1"
              >
                <Eraser className="w-3.5 h-3.5" /> Wipe Key
              </button>
            )}
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">
            By default, Academic QA Studio routes requests through the private server proxy. If you prefer to use your personal <strong>Gemini</strong> or <strong>OpenRouter</strong> key for this session, enter it below. Keys are kept <strong>exclusively in temporary browser memory</strong> (never saved to localStorage, never stored in the database, and never shared with other users).
          </p>

          <div className="space-y-3 text-xs">
            <div className="space-y-1">
              <label className="font-medium text-slate-700 block">Routing Mode</label>
              <select
                value={byok.provider}
                onChange={(e) => {
                  const provider = e.target.value as ByokSettings['provider'];
                  onByokChange({
                    provider,
                    apiKey: provider === 'managed' ? '' : byok.apiKey,
                    model:
                      provider === 'openrouter'
                        ? 'google/gemini-2.5-flash'
                        : provider === 'gemini'
                        ? 'gemini-4-hydrogen'
                        : '',
                  });
                  setSavedBanner('');
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
              >
                <option value="managed">Default · Private Server Proxy (No key required)</option>
                <option value="gemini">BYOK · Personal Gemini API Key (Memory-only)</option>
                <option value="openrouter">BYOK · Personal OpenRouter API Key (Memory-only)</option>
              </select>
            </div>

            {byok.provider !== 'managed' && (
              <>
                <div className="space-y-1">
                  <label className="font-medium text-slate-700 block">
                    {byok.provider === 'openrouter' ? 'OpenRouter API Key' : 'Gemini API Key'}
                  </label>
                  <input
                    type="password"
                    autoComplete="off"
                    value={byok.apiKey}
                    onChange={(e) => {
                      onByokChange({ ...byok, apiKey: e.target.value });
                      setSavedBanner('Active in temporary session memory only.');
                    }}
                    placeholder={
                      byok.provider === 'openrouter' ? 'sk-or-v1-...' : 'AIza...'
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-medium text-slate-700 block">Model Identifier</label>
                  <input
                    type="text"
                    value={byok.model}
                    onChange={(e) => onByokChange({ ...byok, model: e.target.value })}
                    placeholder={
                      byok.provider === 'openrouter'
                        ? 'google/gemini-2.5-flash or anthropic/claude-3.5-sonnet'
                        : 'gemini-4-hydrogen'
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                  />
                </div>
              </>
            )}

            {savedBanner && (
              <div className="text-emerald-800 bg-emerald-50 border border-emerald-200 rounded p-2.5">
                {savedBanner}
              </div>
            )}
          </div>
        </div>

        {/* Privacy Guarantees + Permanent Document Deletion */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-700" />
            Data Governance &amp; Permanent Deletion
          </h2>

          <ul className="space-y-2 text-xs text-slate-700">
            <li className="flex items-start gap-2">
              <Lock className="w-3.5 h-3.5 text-slate-500 mt-0.5 shrink-0" />
              <span>
                <strong>Per-User Isolation:</strong> Every PostgreSQL query and Firestore document verifies your Firebase Auth UID before reading or modifying records.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <Lock className="w-3.5 h-3.5 text-slate-500 mt-0.5 shrink-0" />
              <span>
                <strong>Original Document Protection:</strong> AI edits never overwrite V1. Every version is snapshot-isolated with one-click rollback.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <Lock className="w-3.5 h-3.5 text-slate-500 mt-0.5 shrink-0" />
              <span>
                <strong>Honest Similarity Notice:</strong> External similarity databases (like Turnitin student repositories) require institutional licensing. Academic QA Studio focuses on verifiable attribution, citation checking, and originality preservation.
              </span>
            </li>
          </ul>

          <div className="pt-3 border-t border-slate-200 space-y-2">
            <div className="text-xs font-semibold text-slate-800">
              Your Stored Thesis Manuscripts ({projects.length})
            </div>
            {projects.length === 0 ? (
              <p className="text-xs text-slate-500">No manuscripts currently stored.</p>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-md max-h-48 overflow-y-auto">
                {projects.map((p) => (
                  <div
                    key={p.id}
                    className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 truncate">{p.fileName}</div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        V{p.versionNumber} · {p.wordCount} words
                      </div>
                    </div>
                    {confirmDeleteId === p.id ? (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeleteProject(p.id);
                            setConfirmDeleteId(null);
                          }}
                          className="px-2 py-1 text-[11px] font-medium bg-red-600 text-white rounded"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1 text-[11px] text-slate-600"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(p.id)}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                        aria-label="Delete project permanently"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Private Audit Trail */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70">
          <h2 className="text-xs font-semibold text-slate-900">
            Private Security &amp; Edit Audit Trail
          </h2>
        </div>
        {logs.length === 0 ? (
          <div className="p-5 text-xs text-slate-500">
            Actions such as document uploads, audits, version approvals, and deletions are logged privately here.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {logs.map((log) => (
              <div
                key={log.id}
                className="px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono text-[11px] font-semibold text-slate-700 shrink-0">
                    {log.action}
                  </span>
                  <span className="text-slate-600 truncate">{log.details}</span>
                </div>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                  {new Date(log.createdAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
