import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpenCheck,
  Check,
  CheckCheck,
  ClipboardCheck,
  Copy,
  Download,
  ExternalLink,
  EyeOff,
  FileSearch,
  FileText,
  Globe,
  History,
  Layers,
  Loader2,
  Maximize2,
  Mic,
  Minimize2,
  Pencil,
  Play,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import {
  AuditSummary,
  ByokSettings,
  DocumentBlock,
  DocumentVersion,
  ParagraphReviewItem,
  ThesisProject,
  ValidationIssue,
} from '../types';
import { Lang, UI_COPY } from '../shared/academicRules';
import { apiFetch, downloadProtectedFile } from '../lib/api';
import { ThesisDocumentViewer } from './ThesisDocumentViewer';
import { ParagraphCoachView } from './ParagraphCoachView';
import { StatisticalVisualAnalyzer } from './StatisticalVisualAnalyzer';
import { PageByPageWalkthrough } from './PageByPageWalkthrough';
import { MsDocsDittoPreviewModal } from './MsDocsDittoPreviewModal';
import { IconTooltipButton } from './IconTooltipButton';

interface ReviewWorkspaceProps {
  lang: Lang;
  project: ThesisProject;
  issues: ValidationIssue[];
  versions: DocumentVersion[];
  byok: ByokSettings;
  onProjectChange: (project: ThesisProject) => void;
  onIssuesChange: (issues: ValidationIssue[]) => void;
  onVersionsChange: (versions: DocumentVersion[]) => void;
  onOpenVoiceMentor: (issue: ValidationIssue | null) => void;
  onOpenUploadModal: () => void;
  onOpenSpssTab: () => void;
}

const SEVERITY_STYLES: Record<string, string> = {
  critical: 'bg-red-100 text-red-800 border-red-200',
  major: 'bg-amber-100 text-amber-800 border-amber-200',
  minor: 'bg-sky-100 text-sky-800 border-sky-200',
  suggestion: 'bg-slate-100 text-slate-700 border-slate-200',
};

export const ReviewWorkspace: React.FC<ReviewWorkspaceProps> = ({
  lang,
  project,
  issues,
  versions,
  byok,
  onProjectChange,
  onIssuesChange,
  onVersionsChange,
  onOpenVoiceMentor,
  onOpenUploadModal,
  onOpenSpssTab,
}) => {
  const t = UI_COPY[lang];

  // Student-friendly primary view modes: Page-by-Page (Start -> Ch.1) | Paragraph Coach | Statistical Charts | Visual A4 Page
  const [workspaceMode, setWorkspaceMode] = useState<
    'page_by_page' | 'paragraph_coach' | 'stat_visual' | 'a4_visual'
  >('page_by_page');
  const [showDittoPreview, setShowDittoPreview] = useState(false);
  const [dittoInitialPage, setDittoInitialPage] = useState(1);
  const [copiedFullDraft, setCopiedFullDraft] = useState(false);
  const [selectedIssueId, setSelectedIssueId] = useState<number | null>(
    issues[0]?.id ?? null
  );
  const [severityFilter, setSeverityFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [guideTab, setGuideTab] = useState<'word' | 'docs' | 'spss'>('word');
  const [previewMode, setPreviewMode] = useState<'annotated' | 'clean'>('annotated');
  const [showAllInlineFixes, setShowAllInlineFixes] = useState(true);
  const [strictTnr12, setStrictTnr12] = useState(true);
  const [fullWidthDoc, setFullWidthDoc] = useState(false);
  const [coachFullWidth, setCoachFullWidth] = useState(false);
  const [showVersions, setShowVersions] = useState(false);
  const [showHowToCheck, setShowHowToCheck] = useState(true);

  const [auditing, setAuditing] = useState(false);
  const [applyingVersion, setApplyingVersion] = useState(false);
  const [manualEditing, setManualEditing] = useState(false);
  const [manualDraft, setManualDraft] = useState('');
  const [statusNotice, setStatusNotice] = useState('');
  const [errorBanner, setErrorBanner] = useState('');
  const autoAuditedProjectRef = useRef<number | null>(null);

  // AI Helper tools on active issue
  const [humanizing, setHumanizing] = useState(false);
  const [humanizeResult, setHumanizeResult] = useState<{
    refinedAcademicText: string;
    integrityNotes: string[];
    nepaliExplanation: string;
  } | null>(null);
  const [verifyingWeb, setVerifyingWeb] = useState(false);
  const [webVerifyResult, setWebVerifyResult] = useState<{
    verificationText: string;
    sources: { uri: string; title?: string }[];
  } | null>(null);
  const [ttsPlaying, setTtsPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const auditSummary: AuditSummary = useMemo(() => {
    try {
      return JSON.parse(project.auditSummaryJson || '{}') as AuditSummary;
    } catch {
      return {};
    }
  }, [project.auditSummaryJson]);

  const filteredIssues = useMemo(() => {
    return issues.filter((issue) => {
      if (severityFilter !== 'all' && issue.severity !== severityFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hay = `${issue.issueCode} ${issue.sectionName} ${issue.originalText} ${issue.problemExplanation} ${issue.problemExplanationNe} ${issue.ruleTitle}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [issues, severityFilter, searchQuery]);

  const activeIssue = useMemo(() => {
    return (
      issues.find((i) => i.id === selectedIssueId) ||
      filteredIssues[0] ||
      issues[0] ||
      null
    );
  }, [issues, filteredIssues, selectedIssueId]);

  const approvedCount = useMemo(
    () =>
      issues.filter(
        (i) => i.decisionStatus === 'accepted' || i.decisionStatus === 'manual_edited'
      ).length,
    [issues]
  );

  const criticalCount = useMemo(
    () => issues.filter((i) => i.severity === 'critical').length,
    [issues]
  );
  const majorCount = useMemo(
    () => issues.filter((i) => i.severity === 'major').length,
    [issues]
  );
  const minorCount = useMemo(
    () => issues.filter((i) => i.severity === 'minor' || i.severity === 'suggestion').length,
    [issues]
  );

  const handleSelectIssue = (issue: ValidationIssue) => {
    setSelectedIssueId(issue.id);
    setManualEditing(false);
    setManualDraft(issue.manualEditText || issue.suggestedFix || '');
    setHumanizeResult(null);
    setWebVerifyResult(null);
    if (issue.category === 'spss' && issue.spssSteps) {
      setGuideTab('spss');
    }
  };

  const handleRunAudit = async () => {
    setAuditing(true);
    setErrorBanner('');
    setStatusNotice('');
    try {
      const data = await apiFetch<{
        project: ThesisProject;
        issues: ValidationIssue[];
      }>(
        `/api/projects/${project.id}/audit`,
        {
          method: 'POST',
          body: JSON.stringify({
            guidelineProfile: project.guidelineProfile,
            spssVersion: project.spssVersion,
          }),
        },
        byok
      );
      onProjectChange(data.project);
      onIssuesChange(data.issues);
      if (data.issues.length > 0) {
        setSelectedIssueId(data.issues[0].id);
      }
      setStatusNotice(
        lang === 'ne'
          ? `सम्पूर्ण थेसिस समीक्षा सम्पन्न भयो — प्रत्येक प्याराग्राफको सल्लाह, टाइटल मिलान जाँच, र ${data.issues.length} वटा सुधार चरणहरू तयार छन्।`
          : `Complete review finished — Paragraph-by-Paragraph Coach, Title Alignment check, and ${data.issues.length} highlighted visual fixes are ready.`
      );
    } catch (error: unknown) {
      setErrorBanner(error instanceof Error ? error.message : 'Audit failed.');
    } finally {
      setAuditing(false);
    }
  };

  // Auto-run audit once on freshly uploaded thesis so student sees instant visual feedback
  useEffect(() => {
    if (
      project.status === 'uploaded' &&
      !auditing &&
      autoAuditedProjectRef.current !== project.id
    ) {
      autoAuditedProjectRef.current = project.id;
      void handleRunAudit();
    }
  }, [project.id, project.status]);

  const handleSettingChange = async (field: 'guidelineProfile' | 'spssVersion', value: string) => {
    try {
      const data = await apiFetch<{ project: ThesisProject }>(
        `/api/projects/${project.id}/settings`,
        {
          method: 'PATCH',
          body: JSON.stringify({ [field]: value }),
        },
        byok
      );
      onProjectChange(data.project);
    } catch (error: unknown) {
      setErrorBanner(error instanceof Error ? error.message : 'Failed to update setting.');
    }
  };

  const handleDecision = async (
    issue: ValidationIssue,
    decisionStatus: ValidationIssue['decisionStatus'],
    manualEditText = ''
  ) => {
    setErrorBanner('');
    try {
      const data = await apiFetch<{ issue: ValidationIssue }>(
        `/api/projects/${project.id}/issues/${issue.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ decisionStatus, manualEditText }),
        },
        byok
      );
      onIssuesChange(issues.map((item) => (item.id === issue.id ? data.issue : item)));
      setManualEditing(false);
    } catch (error: unknown) {
      setErrorBanner(error instanceof Error ? error.message : 'Failed to save decision.');
    }
  };

  const handleAcceptAndCopyIssue = async (issue: ValidationIssue) => {
    await handleDecision(issue, 'accepted');
    const copyText =
      issue.decisionStatus === 'manual_edited' && issue.manualEditText.trim()
        ? issue.manualEditText.trim()
        : issue.suggestedFix || issue.originalText;
    if (copyText) {
      try {
        await navigator.clipboard.writeText(copyText);
      } catch {
        // ignore clipboard errors
      }
    }
    setStatusNotice(
      lang === 'ne'
        ? `${issue.issueCode} स्वीकार गरियो र पोलिश सुधार कपी भयो। ड्राफ्ट सेभ गरेपछि MS Docs डिट्टो प्रिभ्यूमा हेर्न सक्नुहुन्छ।`
        : `${issue.issueCode} accepted and polished fix copied to clipboard.`
    );
  };

  const handleCopyFullDraft = async () => {
    const text = project.currentText || project.originalText || '';
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedFullDraft(true);
      setTimeout(() => setCopiedFullDraft(false), 2200);
    } catch {
      // ignore clipboard errors
    }
  };

  const openDittoPreviewAt = (pageIdx = 1) => {
    setDittoInitialPage(pageIdx);
    setShowDittoPreview(true);
  };

  const handleApplyParagraphRewrite = async (item: ParagraphReviewItem): Promise<boolean> => {
    setErrorBanner('');
    setStatusNotice('');
    try {
      const data = await apiFetch<{
        alreadyApplied?: boolean;
        project: ThesisProject;
        versions: DocumentVersion[];
      }>(
        `/api/projects/${project.id}/apply-paragraph-rewrite`,
        {
          method: 'POST',
          body: JSON.stringify({
            paragraphIndex: item.paragraphIndex,
            originalExcerpt: item.originalExcerpt,
            improvedRewrite: item.improvedRewrite,
            sectionName: item.sectionName,
          }),
        },
        byok
      );
      onProjectChange(data.project);
      onVersionsChange(data.versions);
      if (data.alreadyApplied) {
        setStatusNotice(
          lang === 'ne'
            ? `"${item.sectionName}" को सुधारिएको प्याराग्राफ हालको संस्करण V${data.project.versionNumber} मा पहिले नै लागू भइसकेको छ।`
            : `The improved paragraph for "${item.sectionName}" is already applied in current Version V${data.project.versionNumber}.`
        );
      } else {
        setStatusNotice(
          lang === 'ne'
            ? `"${item.sectionName}" को सुधारिएको प्याराग्राफ सुरक्षित रूपमा V${data.project.versionNumber} मा लागू भयो। तपाईंको मूल V1 सुरक्षित छ।`
            : `Applied polished paragraph for "${item.sectionName}" as Version V${data.project.versionNumber}. Your original V1 remains safely preserved.`
        );
      }
      return true;
    } catch (error: unknown) {
      setErrorBanner(
        error instanceof Error ? error.message : 'Unable to apply paragraph improvement.'
      );
      return false;
    }
  };

  const handleApplyApprovedVersion = async () => {
    setApplyingVersion(true);
    setErrorBanner('');
    setStatusNotice('');
    try {
      const data = await apiFetch<{
        project: ThesisProject;
        versions: DocumentVersion[];
      }>(
        `/api/projects/${project.id}/apply-version`,
        {
          method: 'POST',
          body: JSON.stringify({}),
        },
        byok
      );
      onProjectChange(data.project);
      onVersionsChange(data.versions);
      setStatusNotice(
        lang === 'ne'
          ? `नयाँ भर्सन V${data.project.versionNumber} सुरक्षित भयो। मूल V1 डकुमेन्ट सुरक्षित छ।`
          : `Saved approved changes as Version V${data.project.versionNumber}. Original V1 remains untouched.`
      );
    } catch (error: unknown) {
      setErrorBanner(error instanceof Error ? error.message : 'Unable to apply approved changes.');
    } finally {
      setApplyingVersion(false);
    }
  };

  const handleRestoreVersion = async (versionNumber: number) => {
    setErrorBanner('');
    try {
      const data = await apiFetch<{ project: ThesisProject }>(
        `/api/projects/${project.id}/restore-version/${versionNumber}`,
        { method: 'POST' },
        byok
      );
      onProjectChange(data.project);
      setStatusNotice(
        lang === 'ne'
          ? `तपाईंको डकुमेन्ट भर्सन V${versionNumber} मा फिर्ता गरियो।`
          : `Restored active document to Version V${versionNumber}.`
      );
    } catch (error: unknown) {
      setErrorBanner(error instanceof Error ? error.message : 'Restore failed.');
    }
  };

  const handleSaveEditorDraft = async (
    blocks: DocumentBlock[],
    plainText: string,
    label?: string
  ): Promise<boolean> => {
    setErrorBanner('');
    try {
      const data = await apiFetch<{
        project: ThesisProject;
        versions: DocumentVersion[];
      }>(
        `/api/projects/${project.id}/save-editor-draft`,
        {
          method: 'POST',
          body: JSON.stringify({ blocks, plainText, label }),
        },
        byok
      );
      onProjectChange(data.project);
      onVersionsChange(data.versions);
      setStatusNotice(
        lang === 'ne'
          ? `MS Word Editor बाट नयाँ सुरक्षित भर्सन V${data.project.versionNumber} सेभ भयो।`
          : `Saved edits from MS Word 365 Editor as Version V${data.project.versionNumber}.`
      );
      return true;
    } catch (error: unknown) {
      setErrorBanner(
        error instanceof Error ? error.message : 'Failed to save editor draft.'
      );
      return false;
    }
  };

  const handleExportDocx = async () => {
    try {
      await downloadProtectedFile(
        `/api/projects/${project.id}/export-docx`,
        `${project.fileName}_Approved.docx`
      );
    } catch (error: unknown) {
      setErrorBanner(error instanceof Error ? error.message : 'DOCX export failed.');
    }
  };

  const handleExportAuditReportHtml = () => {
    const htmlRows = issues
      .map(
        (i) => `
      <tr>
        <td>${i.issueCode}</td>
        <td>Page ${i.pageNumber} (${i.sectionName})</td>
        <td>${i.severity.toUpperCase()}</td>
        <td>${i.ruleTitle}</td>
        <td>${i.originalText.replace(/</g, '&lt;')}</td>
        <td>${i.problemExplanation.replace(/</g, '&lt;')}</td>
        <td>${i.suggestedFix.replace(/</g, '&lt;')}</td>
      </tr>`
      )
      .join('');

    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Thesis Audit Report — ${project.title}</title>
      <style>body{font-family:Georgia,serif;padding:32px;color:#0f172a;max-width:1000px;margin:auto}table{width:100%;border-collapse:collapse;font-family:sans-serif;font-size:12px}th,td{border:1px solid #cbd5e1;padding:8px;text-align:left;vertical-align:top}th{background:#f1f5f9}</style>
      </head><body><h1>Thesis Review & Improvement Report</h1>
      <p><strong>Document:</strong> ${project.fileName} · <strong>Version:</strong> V${project.versionNumber}</p>
      <table><thead><tr><th>Code</th><th>Location</th><th>Priority</th><th>Rule</th><th>Original Text</th><th>Issue</th><th>How to Fix</th></tr></thead><tbody>${htmlRows}</tbody></table></body></html>`;

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Thesis_Review_Guide_V${project.versionNumber}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleEthicalHumanize = async () => {
    if (!activeIssue) return;
    setHumanizing(true);
    setErrorBanner('');
    try {
      const data = await apiFetch<{
        refinedAcademicText: string;
        integrityNotes: string[];
        nepaliExplanation: string;
      }>(
        `/api/projects/${project.id}/humanize`,
        {
          method: 'POST',
          body: JSON.stringify({
            text: activeIssue.originalText || activeIssue.locationSnippet,
            contextNote: activeIssue.problemExplanation,
            lang,
          }),
        },
        byok
      );
      setHumanizeResult(data);
    } catch (error: unknown) {
      setErrorBanner(error instanceof Error ? error.message : 'Academic rewrite failed.');
    } finally {
      setHumanizing(false);
    }
  };

  const handleWebVerify = async () => {
    if (!activeIssue) return;
    setVerifyingWeb(true);
    setErrorBanner('');
    try {
      const query = `${activeIssue.ruleTitle} ${activeIssue.originalText}`;
      const data = await apiFetch<{
        verificationText: string;
        sources: { uri: string; title?: string }[];
      }>(
        '/api/research/verify',
        {
          method: 'POST',
          body: JSON.stringify({ query }),
        },
        byok
      );
      setWebVerifyResult(data);
    } catch (error: unknown) {
      setErrorBanner(error instanceof Error ? error.message : 'Citation verification failed.');
    } finally {
      setVerifyingWeb(false);
    }
  };

  const handleReadAloud = async () => {
    if (!activeIssue) return;
    if (ttsPlaying) {
      audioRef.current?.pause();
      setTtsPlaying(false);
      return;
    }
    setTtsPlaying(true);
    setErrorBanner('');
    try {
      const script =
        lang === 'ne' && activeIssue.problemExplanationNe
          ? `${activeIssue.problemExplanationNe} सुझाव: ${activeIssue.suggestedFix}`
          : `${activeIssue.ruleTitle} on Page ${activeIssue.pageNumber}. ${activeIssue.problemExplanation}. Recommended fix: ${activeIssue.suggestedFix}`;

      const res = await apiFetch<{ audioBase64: string; mimeType: string }>(
        '/api/tts',
        {
          method: 'POST',
          body: JSON.stringify({ text: script, voiceName: 'Kore' }),
        },
        byok
      );
      if (audioRef.current) audioRef.current.pause();
      const audio = new Audio(`data:${res.mimeType};base64,${res.audioBase64}`);
      audioRef.current = audio;
      audio.onended = () => setTtsPlaying(false);
      await audio.play();
    } catch (error: unknown) {
      setTtsPlaying(false);
      setErrorBanner(error instanceof Error ? error.message : 'Speech playback failed.');
    }
  };

  const paragraphCount = auditSummary.paragraphReviews?.length || 0;

  return (
    <div className="space-y-3">
      {/* Compact Standard Header & Icon-First Action Bar */}
      <div className="bg-white border border-slate-200 rounded-lg px-4 py-2.5 space-y-2 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
            <h1 className="text-sm font-bold text-slate-900 leading-snug truncate max-w-xl">
              {project.title}
            </h1>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
              <span className="truncate max-w-[160px]">{project.fileName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">V{project.versionNumber}</span>
              <span aria-hidden="true">·</span>
              <span>{project.wordCount.toLocaleString()} words</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-0.5 text-emerald-700 font-medium">
                <ShieldCheck className="w-3 h-3" />
                {lang === 'ne' ? 'V1 सुरक्षित' : 'V1 Safe'}
              </span>
            </div>
          </div>

          {/* Clean Icon-First Toolbar (Hover reveals labels) */}
          <div className="flex flex-wrap items-center gap-1">
            <select
              value={project.guidelineProfile}
              onChange={(e) => handleSettingChange('guidelineProfile', e.target.value)}
              aria-label="University Guideline"
              title="University Guideline Profile"
              className="h-8 px-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-md text-slate-700 focus:outline-none focus:border-[#1E3A5F]"
            >
              <option value="lincoln_apa7">Lincoln + APA 7</option>
              <option value="pure_apa7">Pure APA 7</option>
              <option value="custom">Custom Rules</option>
            </select>

            <button
              type="button"
              onClick={handleRunAudit}
              disabled={auditing}
              title={lang === 'ne' ? 'पूर्ण थेसिस समीक्षा चलाउनुहोस्' : 'Run Full Thesis Review'}
              className="h-8 px-3 text-xs font-semibold bg-[#1E3A5F] text-white rounded-md hover:bg-[#162C49] transition-colors inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              {auditing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Play className="w-3.5 h-3.5" />
              )}
              <span>
                {auditing
                  ? lang === 'ne'
                    ? 'जाँच्दै...'
                    : 'Reviewing...'
                  : lang === 'ne'
                    ? 'समीक्षा'
                    : 'Review'}
              </span>
            </button>

            <div className="h-4 w-px bg-slate-200 mx-0.5" aria-hidden="true" />

            <IconTooltipButton
              label={
                lang === 'ne'
                  ? 'MS Word 365 प्रिभ्यू र एडिटर खोल्नुहोस्'
                  : 'Open MS Word 365 Preview Editor'
              }
              tone="primary"
              onClick={() => openDittoPreviewAt(1)}
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </IconTooltipButton>

            <IconTooltipButton
              label={
                copiedFullDraft
                  ? lang === 'ne'
                    ? 'पूरा ड्राफ्ट कपी भयो ✓'
                    : 'Draft Copied ✓'
                  : lang === 'ne'
                    ? 'पूरा ड्राफ्ट कपी गर्नुहोस्'
                    : 'Copy Full Draft'
              }
              tone={copiedFullDraft ? 'success' : 'default'}
              onClick={() => void handleCopyFullDraft()}
            >
              {copiedFullDraft ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            </IconTooltipButton>

            {approvedCount > 0 && (
              <IconTooltipButton
                label={
                  lang === 'ne'
                    ? `स्वीकृत ${approvedCount} सुधार सेभ गर्नुहोस्`
                    : `Save ${approvedCount} Approved Fixes`
                }
                tone="success"
                badgeCount={approvedCount}
                disabled={applyingVersion}
                onClick={handleApplyApprovedVersion}
              >
                {applyingVersion ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCheck className="w-3.5 h-3.5" />
                )}
              </IconTooltipButton>
            )}

            <IconTooltipButton
              label={lang === 'ne' ? 'Word (.docx) डाउनलोड' : 'Download Word (.docx)'}
              onClick={handleExportDocx}
            >
              <Download className="w-3.5 h-3.5" />
            </IconTooltipButton>

            {issues.length > 0 && (
              <IconTooltipButton
                label={lang === 'ne' ? 'समीक्षा रिपोर्ट सेभ' : 'Download Review Report'}
                onClick={handleExportAuditReportHtml}
              >
                <FileText className="w-3.5 h-3.5" />
              </IconTooltipButton>
            )}

            <IconTooltipButton
              label={lang === 'ne' ? 'भ्वाइस गाइड (Voice Mentor)' : 'Open Voice Mentor'}
              onClick={() => onOpenVoiceMentor(activeIssue)}
            >
              <Mic className="w-3.5 h-3.5 text-[#1E3A5F]" />
            </IconTooltipButton>

            <IconTooltipButton
              label={
                lang === 'ne'
                  ? `भर्सन इतिहास (V${project.versionNumber} · कुल ${versions.length})`
                  : `Version History (V${project.versionNumber} · ${versions.length} versions)`
              }
              active={showVersions}
              badgeCount={versions.length > 1 ? versions.length : undefined}
              onClick={() => setShowVersions((s) => !s)}
            >
              <History className="w-3.5 h-3.5" />
            </IconTooltipButton>
          </div>
        </div>

        {/* Standard Compact Mode Bar */}
        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-md gap-0.5">
            {(
              [
                {
                  id: 'page_by_page',
                  icon: Layers,
                  label: lang === 'ne' ? 'पेज-वाइज' : 'Pages',
                  tip:
                    lang === 'ne'
                      ? 'पेज १ देखि Chapter 1 र अन्त्यसम्म पेज-वाइज जाँच'
                      : 'Page-by-Page Walkthrough (Start → Chapter 1 → End)',
                },
                {
                  id: 'paragraph_coach',
                  icon: BookOpenCheck,
                  label: lang === 'ne' ? 'कोच' : 'Coach',
                  count: paragraphCount,
                  tip:
                    lang === 'ne'
                      ? 'प्याराग्राफ अनुसार प्लेजरिज्म-सुरक्षित सुधार कोच'
                      : 'Paragraph-by-Paragraph Plagiarism-Safe Coach',
                },
                {
                  id: 'stat_visual',
                  icon: BarChart3,
                  label: lang === 'ne' ? 'चार्ट' : 'Stats',
                  count:
                    (project.currentDocBlocks || []).filter((b) => b.type === 'table').length +
                    (auditSummary.statisticalHighlights?.length || 0),
                  tip:
                    lang === 'ne'
                      ? 'स्टाटिस्टिकल टेबल, बार डाइग्राम र चार्ट विश्लेषण'
                      : 'Statistical Tables, Bar Charts & Visual Analyzer',
                },
                {
                  id: 'a4_visual',
                  icon: FileSearch,
                  label: lang === 'ne' ? 'A4 भ्यू' : 'A4 View',
                  count: issues.length,
                  tip:
                    lang === 'ne'
                      ? 'एक्ज्याक्ट MS Word A4 पेज हाइलाइट र जाँच'
                      : 'Exact 1:1 MS Word A4 Highlighted View',
                },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const isActive = workspaceMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  title={tab.tip}
                  onClick={() => setWorkspaceMode(tab.id)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded inline-flex items-center gap-1.5 transition-colors ${
                    isActive
                      ? 'bg-white text-[#1E3A5F] shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                  {'count' in tab && typeof tab.count === 'number' && tab.count > 0 && (
                    <span className="text-[10px] font-mono text-slate-400">{tab.count}</span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2.5 text-xs text-slate-500">
            {workspaceMode === 'paragraph_coach' && (
              <IconTooltipButton
                label={
                  coachFullWidth
                    ? lang === 'ne'
                      ? 'साइडबार देखाउनुहोस्'
                      : 'Show Guide Sidebar'
                    : lang === 'ne'
                      ? 'पूरा चौडाइमा हेर्नुहोस्'
                      : 'Expand Full Width'
                }
                onClick={() => setCoachFullWidth((v) => !v)}
              >
                {coachFullWidth ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" />
                )}
              </IconTooltipButton>
            )}
            <span className="text-red-700 font-medium">{criticalCount} Critical</span>
            <span aria-hidden="true">·</span>
            <span className="text-amber-700 font-medium">{majorCount} Major</span>
            <span aria-hidden="true">·</span>
            <span className="text-sky-700 font-medium">{minorCount} Minor</span>
          </div>
        </div>

        {statusNotice && (
          <div className="text-sm text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-2.5">
            {statusNotice}
          </div>
        )}
        {errorBanner && (
          <div className="text-sm text-red-900 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <span>{errorBanner}</span>
            <button
              type="button"
              onClick={handleRunAudit}
              disabled={auditing}
              className="px-3 py-1 text-xs font-semibold bg-red-700 text-white rounded-md hover:bg-red-800 shrink-0 disabled:opacity-50"
            >
              {lang === 'ne' ? 'पुनः प्रयास गर्नुहोस्' : 'Try Again'}
            </button>
          </div>
        )}

        {/* Version History Expandable */}
        {showVersions && (
          <div className="pt-3 border-t border-slate-200 space-y-2">
            <div className="text-xs font-semibold text-slate-800">{t.versionHistory}</div>
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {versions.map((v) => (
                <div
                  key={v.id}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-4 text-xs bg-white"
                >
                  <div>
                    <div className="font-semibold text-slate-900">{v.label}</div>
                    <div className="text-slate-500 mt-0.5">
                      {v.changeSummary} · {new Date(v.createdAt).toLocaleString()}
                    </div>
                  </div>
                  {v.versionNumber === project.versionNumber ? (
                    <span className="font-mono text-emerald-700 font-semibold">Active</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleRestoreVersion(v.versionNumber)}
                      className="px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-300 rounded hover:bg-slate-50 inline-flex items-center gap-1"
                    >
                      <RotateCcw className="w-3 h-3" />
                      {t.restoreVersion}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* MODE 0: PAGE-BY-PAGE WALKTHROUGH (START -> CHAPTER 1 INTRODUCTION -> END) */}
      {workspaceMode === 'page_by_page' && (
        <PageByPageWalkthrough
          lang={lang}
          project={project}
          issues={issues}
          auditSummary={auditSummary}
          onAcceptIssue={(iss) => handleDecision(iss, 'accepted')}
          onAcceptAndCopyIssue={handleAcceptAndCopyIssue}
          onOpenDittoPreview={(pageIdx) => openDittoPreviewAt(pageIdx)}
          onApplyAllApproved={handleApplyApprovedVersion}
          applyingVersion={applyingVersion}
        />
      )}

      {/* MODE A: STEP-BY-STEP PARAGRAPH-BY-PARAGRAPH COACH (RESIZABLE WIDTH) */}
      {workspaceMode === 'paragraph_coach' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className={coachFullWidth ? 'lg:col-span-12' : 'lg:col-span-8'}>
            <ParagraphCoachView
              lang={lang}
              project={project}
              auditSummary={auditSummary}
              byok={byok}
              auditing={auditing}
              onRunAudit={handleRunAudit}
              onApplyParagraphRewrite={handleApplyParagraphRewrite}
              onOpenDittoPreview={() => openDittoPreviewAt(1)}
            />
          </div>

          {/* Friendly Right-Hand "How & Where to Check" 5-Step Thesis Guide */}
          <aside
            className={`${
              coachFullWidth ? 'lg:col-span-12' : 'lg:col-span-4 lg:sticky lg:top-20'
            } space-y-4`}
          >
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
              <div className="bg-[#1E3A5F] text-white px-5 py-3.5 flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4 text-sky-200" />
                <div>
                  <h2 className="text-sm font-bold tracking-wide">
                    {lang === 'ne'
                      ? 'कहाँ र कसरी चेक गर्ने? (५ सजिला चरण)'
                      : 'HOW & WHERE TO CHECK (5 Easy Steps)'}
                  </h2>
                  <p className="text-[11px] text-sky-200">
                    {lang === 'ne'
                      ? 'थेसिस डकुमेन्ट जाँच र सुधार निर्देशिका'
                      : 'Beginner-Friendly Thesis Document Review Guide'}
                  </p>
                </div>
              </div>

              <div className="p-5 space-y-4 text-xs text-slate-700">
                <div className="space-y-2">
                  <div className="font-bold text-slate-900 uppercase tracking-wide text-[11px]">
                    {lang === 'ne' ? 'कहाँ-कहाँ चेक गर्ने? (Checklist)' : 'WHERE TO CHECK:'}
                  </div>
                  <ul className="space-y-1.5">
                    <li className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      <span>
                        <strong>Page Margins:</strong> Left 1.5&quot; (Binding), Top 1.0&quot;,
                        Bottom 1.0&quot;, Right 1.0&quot;
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      <span>
                        <strong>Line Spacing:</strong> Standard 1.5 or 2.0 throughout body text
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      <span>
                        <strong>Font &amp; Size:</strong> Times New Roman 12pt (keep Bold &amp;
                        Italic intact)
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      <span>
                        <strong>Citations:</strong> APA 7th format — <code>(Author, Year)</code>{' '}
                        with matching Reference list
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      <span>
                        <strong>Page Numbers:</strong> Roman (i, ii) for front matter; Arabic (1, 2)
                        from Chapter 1
                      </span>
                    </li>
                  </ul>
                </div>

                <div className="pt-3 border-t border-slate-200 space-y-2.5">
                  <div className="font-bold text-slate-900 uppercase tracking-wide text-[11px]">
                    {lang === 'ne'
                      ? 'MS Word मा कसरी सच्याउने? (Step-by-Step)'
                      : 'HOW TO CHECK & FIX IN MS WORD:'}
                  </div>
                  <ol className="space-y-2 list-decimal pl-4 leading-relaxed">
                    <li>
                      <strong>Page Setup:</strong> Layout → Margins → Custom Margins → Left 1.5&quot;,
                      Top/Bottom/Right 1.0&quot;.
                    </li>
                    <li>
                      <strong>Line Spacing:</strong> Press <code>Ctrl+A</code> → Home → Paragraph →
                      Line Spacing → 1.5 or 2.0.
                    </li>
                    <li>
                      <strong>Enable Ruler:</strong> View → Check <strong>Ruler</strong> to verify
                      margins visually.
                    </li>
                    <li>
                      <strong>Verify Headings:</strong> Check Chapter 1, 1.1, 1.1.1 bold hierarchy.
                    </li>
                    <li>
                      <strong>Cross-Check Data &amp; Citations:</strong> Confirm every table N,
                      Mean, α, and citation matches your SPSS/SmartPLS lab.
                    </li>
                  </ol>
                </div>

                <div className="pt-3 border-t border-slate-200 flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => setWorkspaceMode('a4_visual')}
                    className="w-full py-2 px-3 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors"
                  >
                    {lang === 'ne'
                      ? `A4 पेजमा सबै ${issues.length} गल्ती हेर्नुहोस् →`
                      : `Inspect All ${issues.length} Visual Marks on A4 Page →`}
                  </button>
                  <button
                    type="button"
                    onClick={onOpenSpssTab}
                    className="w-full py-2 px-3 text-xs font-medium bg-slate-50 border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-100 transition-colors"
                  >
                    {lang === 'ne'
                      ? 'SPSS र SmartPLS डाटा ल्याब खोल्नुहोस् →'
                      : 'Open SPSS & SmartPLS Visual Data Lab →'}
                  </button>
                </div>
              </div>
            </div>

            {/* Readiness Scores Summary Card */}
            {auditSummary.categoryScores && (
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 shadow-xs">
                <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide">
                  {lang === 'ne' ? 'समग्र गुणस्तर स्कोर' : 'Thesis Readiness Breakdown'}
                </h3>
                <div className="space-y-2">
                  {[
                    { label: 'Structure', val: auditSummary.categoryScores.structure },
                    { label: 'APA 7 Standards', val: auditSummary.categoryScores.apa7 },
                    { label: 'Academic Writing', val: auditSummary.categoryScores.writing },
                    { label: 'Research Logic', val: auditSummary.categoryScores.researchLogic },
                    { label: 'Citations', val: auditSummary.categoryScores.citations },
                    { label: 'SPSS & SmartPLS', val: auditSummary.categoryScores.spssStats },
                    {
                      label: 'Originality',
                      val: auditSummary.categoryScores.originalityIntegrity,
                    },
                  ].map((cat) => (
                    <div key={cat.label} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-600">{cat.label}</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {cat.val}%
                        </span>
                      </div>
                      <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            cat.val >= 85
                              ? 'bg-emerald-600'
                              : cat.val >= 65
                                ? 'bg-amber-500'
                                : 'bg-red-600'
                          }`}
                          style={{ width: `${Math.min(100, Math.max(0, cat.val))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>
      )}

      {/* MODE A2: INTEGRATED STATISTICAL TABLES, BAR DIAGRAMS, GRAPHS & CHARTS ANALYZER */}
      {workspaceMode === 'stat_visual' && (
        <StatisticalVisualAnalyzer
          lang={lang}
          blocks={project.currentDocBlocks || []}
          plainText={project.currentText || project.originalText || ''}
          auditSummary={auditSummary}
          issues={issues}
          onRunAudit={handleRunAudit}
          onOpenSpssTab={onOpenSpssTab}
          auditing={auditing}
        />
      )}

      {/* MODE B: EXACT 1:1 MS WORD / GOOGLE DOCS A4 PRINT LAYOUT + FRIENDLY FIX ASSISTANT */}
      {workspaceMode === 'a4_visual' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Pane (8 cols, or full 12 cols in Full MS Word Mode): Exact 794x1123px A4 Manuscript */}
          <section
            className={`${
              fullWidthDoc ? 'lg:col-span-12 min-h-[1180px]' : 'lg:col-span-8 min-h-[840px] max-h-[1240px]'
            } bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col shadow-xs`}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-slate-900">
                  {lang === 'ne'
                    ? 'MS Word / Google Docs एक्ज्याक्ट A4 पेज (794×1123px · 12pt)'
                    : 'Exact MS Word / Google Docs A4 Print View'}
                </h2>
                {auditing && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-[#1E3A5F]">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    {lang === 'ne' ? 'जाँच हुँदैछ...' : 'Scanning...'}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-0.5 p-0.5 bg-slate-200/80 rounded-md">
                  <button
                    type="button"
                    onClick={() => setPreviewMode('annotated')}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                      previewMode === 'annotated'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    {lang === 'ne' ? 'गल्ती हाइलाइट' : 'Marked Errors'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewMode('clean')}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                      previewMode === 'clean'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    {lang === 'ne' ? 'सुधार प्रिभ्यु' : 'Clean Preview'}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setStrictTnr12((v) => !v)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors ${
                    strictTnr12
                      ? 'bg-[#1E3A5F] text-white border-[#1E3A5F]'
                      : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  {strictTnr12 ? 'Times New Roman 12pt' : 'Original Doc Font'}
                </button>

                <button
                  type="button"
                  onClick={() => setFullWidthDoc((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md border transition-colors ${
                    fullWidthDoc
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  {fullWidthDoc ? (
                    <>
                      <Minimize2 className="w-3.5 h-3.5" />
                      {lang === 'ne' ? 'साइड-बाइ-साइड' : 'Split View'}
                    </>
                  ) : (
                    <>
                      <Maximize2 className="w-3.5 h-3.5" />
                      {lang === 'ne' ? 'पूरा MS Word साइज' : 'Full MS Word Width'}
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="px-4 py-2 border-b border-slate-200 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2 bg-white">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="border-b-2 border-red-600 bg-red-100 px-1.5 py-0.5 text-slate-900 font-medium">
                  Critical
                </span>
                <span className="border-b-2 border-amber-600 bg-amber-100 px-1.5 py-0.5 text-slate-900 font-medium">
                  Major
                </span>
                <span className="border-b-2 border-sky-600 bg-sky-100 px-1.5 py-0.5 text-slate-900 font-medium">
                  Minor
                </span>
                <span className="border-b-2 border-emerald-600 bg-emerald-100 px-1.5 py-0.5 text-slate-900 font-medium">
                  Accepted
                </span>
              </div>

              {previewMode === 'annotated' && issues.length > 0 && (
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none font-medium text-[#1E3A5F]">
                  <input
                    type="checkbox"
                    checked={showAllInlineFixes}
                    onChange={(e) => setShowAllInlineFixes(e.target.checked)}
                    className="rounded border-slate-300 text-[#1E3A5F]"
                  />
                  {lang === 'ne' ? 'सबै समाधान ठाउँमै देखाऊ' : 'Show Fixes Inside Page'}
                </label>
              )}
            </div>

            <div className="flex-1 overflow-hidden">
              <ThesisDocumentViewer
                lang={lang}
                blocks={project.currentDocBlocks || []}
                plainFallback={project.currentText || project.originalText || ''}
                issues={issues}
                activeIssue={activeIssue}
                previewMode={previewMode}
                showAllInlineFixes={showAllInlineFixes}
                strictTnr12={strictTnr12}
                guidelineProfile={project.guidelineProfile}
                pageLayout={auditSummary.pageLayout}
                onSelectIssue={handleSelectIssue}
                onQuickAccept={(iss) => void handleDecision(iss, 'accepted')}
                onQuickIgnore={(iss) => void handleDecision(iss, 'ignored')}
              />
            </div>
          </section>

          {/* Right Pane (4 cols sticky, or below in Full MS Word Mode): Friendly Issue Navigator + Clear Step-by-Step Fix Card */}
          <section
            className={`${
              fullWidthDoc ? 'lg:col-span-12' : 'lg:col-span-4 lg:sticky lg:top-20'
            } space-y-4`}
          >
            {/* Compact Friendly Issue Picker */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
              <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900">
                  {lang === 'ne'
                    ? `फेला परेका गल्तीहरू (${filteredIssues.length})`
                    : `Detected Issues (${filteredIssues.length})`}
                </h2>
                <div className="flex items-center gap-1.5">
                  <select
                    value={severityFilter}
                    onChange={(e) => setSeverityFilter(e.target.value)}
                    aria-label="Filter severity"
                    className="px-2 py-1 text-xs bg-white border border-slate-300 rounded-md text-slate-700"
                  >
                    <option value="all">All</option>
                    <option value="critical">Critical</option>
                    <option value="major">Major</option>
                    <option value="minor">Minor</option>
                  </select>
                </div>
              </div>

              <div className="p-2.5 border-b border-slate-100">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      lang === 'ne' ? 'त्रुटि वा खण्ड खोज्नुहोस्...' : 'Search by section or error...'
                    }
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-[#1E3A5F]"
                  />
                </div>
              </div>

              <div className="max-h-[220px] overflow-y-auto divide-y divide-slate-100">
                {filteredIssues.length === 0 ? (
                  <div className="p-5 text-center text-xs text-slate-500">
                    {issues.length === 0
                      ? lang === 'ne'
                        ? 'माथिको "पूर्ण समीक्षा चलाउनुहोस्" बटन थिच्नुहोस्।'
                        : 'Click "Run Full Review" above to inspect your thesis.'
                      : 'No issues match your search.'}
                  </div>
                ) : (
                  filteredIssues.map((issue, idx) => {
                    const isActive = activeIssue?.id === issue.id;
                    return (
                      <button
                        key={issue.id}
                        type="button"
                        onClick={() => handleSelectIssue(issue)}
                        className={`w-full text-left px-4 py-2.5 transition-colors flex items-start justify-between gap-3 ${
                          isActive ? 'bg-sky-50 border-l-4 border-l-[#1E3A5F]' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 line-clamp-1">
                            #{idx + 1} · {issue.ruleTitle}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate mt-0.5">
                            Page {issue.pageNumber} · {issue.sectionName}
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 text-[10px] font-semibold uppercase rounded border shrink-0 ${
                            SEVERITY_STYLES[issue.severity] || SEVERITY_STYLES.major
                          }`}
                        >
                          {issue.severity}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Active Issue Clear Coaching Card */}
            {activeIssue ? (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
                <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {activeIssue.issueCode} · Page {activeIssue.pageNumber} ·{' '}
                      {activeIssue.sectionName}
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 mt-0.5">
                      {activeIssue.ruleTitle}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={handleReadAloud}
                    className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md hover:bg-slate-50 inline-flex items-center gap-1 shrink-0"
                  >
                    {ttsPlaying ? (
                      <Square className="w-3.5 h-3.5 text-red-600" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5 text-[#1E3A5F]" />
                    )}
                    {ttsPlaying ? 'Stop' : lang === 'ne' ? 'सुन्नुहोस्' : 'Listen'}
                  </button>
                </div>

                <div className="p-4 space-y-4 text-xs">
                  {/* Clear Bilingual Explanation */}
                  <div className="p-3 rounded-lg bg-amber-50/70 border border-amber-200 text-slate-800 space-y-1.5 leading-relaxed">
                    <div className="font-semibold text-amber-950">
                      {lang === 'ne' ? 'यो किन गल्ती हो? (व्याख्या)' : 'Why This Needs Fixing:'}
                    </div>
                    <p className="text-sm">
                      {lang === 'ne' && activeIssue.problemExplanationNe
                        ? activeIssue.problemExplanationNe
                        : activeIssue.problemExplanation}
                    </p>
                  </div>

                  {/* Original vs Recommended Fix */}
                  <div className="space-y-2.5">
                    <div>
                      <div className="text-[11px] font-semibold text-red-800 mb-1">
                        {lang === 'ne' ? 'तपाईंको हालको लेखाइ:' : 'Current Text (Needs Fix):'}
                      </div>
                      <div className="p-3 bg-red-50/60 border border-red-200 rounded-lg font-serif text-sm text-slate-900 leading-relaxed">
                        {activeIssue.originalText || activeIssue.locationSnippet}
                      </div>
                    </div>

                    <div>
                      <div className="text-[11px] font-semibold text-emerald-800 mb-1">
                        {lang === 'ne' ? 'यसरी सच्याउनुहोस्:' : 'Recommended Correction:'}
                      </div>
                      <div className="p-3 bg-emerald-50/60 border border-emerald-200 rounded-lg font-serif text-sm text-slate-900 leading-relaxed">
                        {activeIssue.decisionStatus === 'manual_edited' &&
                        activeIssue.manualEditText
                          ? activeIssue.manualEditText
                          : activeIssue.suggestedFix}
                      </div>
                    </div>
                  </div>

                  {/* Simple Decision Buttons */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <button
                      type="button"
                      onClick={() => handleDecision(activeIssue, 'accepted')}
                      className={`py-2 px-2.5 text-xs font-semibold rounded-lg border inline-flex items-center justify-center gap-1 ${
                        activeIssue.decisionStatus === 'accepted'
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-white text-emerald-800 border-emerald-300 hover:bg-emerald-50'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      {lang === 'ne' ? 'स्वीकार' : 'Accept'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setManualEditing((m) => !m);
                        setManualDraft(
                          activeIssue.manualEditText || activeIssue.suggestedFix || ''
                        );
                      }}
                      className="py-2 px-2.5 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 inline-flex items-center justify-center gap-1"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      {lang === 'ne' ? 'आफैं लेख्नु' : 'Edit'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDecision(activeIssue, 'rejected')}
                      className="py-2 px-2.5 text-xs font-medium rounded-lg border border-red-200 bg-white text-red-700 hover:bg-red-50 inline-flex items-center justify-center gap-1"
                    >
                      <X className="w-3.5 h-3.5" />
                      {lang === 'ne' ? 'अस्वीकार' : 'Reject'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDecision(activeIssue, 'ignored')}
                      className="py-2 px-2.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 inline-flex items-center justify-center gap-1"
                    >
                      <EyeOff className="w-3.5 h-3.5" />
                      {lang === 'ne' ? 'छोड्नु' : 'Ignore'}
                    </button>
                  </div>

                  {manualEditing && (
                    <div className="space-y-2 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                      <textarea
                        rows={3}
                        value={manualDraft}
                        onChange={(e) => setManualDraft(e.target.value)}
                        className="w-full p-2 text-xs font-serif bg-white border border-slate-300 rounded-md"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setManualEditing(false)}
                          className="px-3 py-1 text-xs text-slate-600"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleDecision(activeIssue, 'manual_edited', manualDraft)
                          }
                          className="px-3 py-1 text-xs font-semibold bg-[#1E3A5F] text-white rounded-md"
                        >
                          Save Custom Edit
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Step-by-Step MS Word / Google Docs / SPSS Fix Instructions */}
                  <div className="pt-3 border-t border-slate-100 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">
                        {lang === 'ne'
                          ? 'कसरी सच्याउने? (Step-by-Step)'
                          : 'Step-by-Step Fix Instructions'}
                      </span>
                      <div className="inline-flex border border-slate-200 rounded-md overflow-hidden bg-slate-50">
                        {(['word', 'docs', 'spss'] as const).map((tabKey) => (
                          <button
                            key={tabKey}
                            type="button"
                            onClick={() => setGuideTab(tabKey)}
                            className={`px-2.5 py-1 text-[11px] font-medium ${
                              guideTab === tabKey
                                ? 'bg-[#1E3A5F] text-white'
                                : 'text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            {tabKey === 'word'
                              ? 'MS Word'
                              : tabKey === 'docs'
                                ? 'Google Docs'
                                : 'SPSS/PLS'}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg whitespace-pre-wrap text-xs text-slate-800 leading-relaxed">
                      {guideTab === 'word'
                        ? activeIssue.msWordSteps || 'Apply fix in Microsoft Word.'
                        : guideTab === 'docs'
                          ? activeIssue.googleDocsSteps || 'Apply fix in Google Docs.'
                          : activeIssue.spssSteps ||
                            'No SPSS/SmartPLS action required for this formatting item.'}
                    </div>
                  </div>

                  {/* Quick Scholarly Rewrite + Live Citation Verification */}
                  <div className="pt-3 border-t border-slate-100 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleEthicalHumanize}
                      disabled={humanizing}
                      className="flex-1 py-2 px-3 text-xs font-medium bg-slate-50 border border-slate-300 rounded-lg hover:bg-slate-100 inline-flex items-center justify-center gap-1.5"
                    >
                      {humanizing ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5 text-[#1E3A5F]" />
                      )}
                      {lang === 'ne' ? 'राम्रो भाषामा पुनर्लेखन' : 'Polish Academic Tone'}
                    </button>
                    <button
                      type="button"
                      onClick={handleWebVerify}
                      disabled={verifyingWeb}
                      className="flex-1 py-2 px-3 text-xs font-medium bg-slate-50 border border-slate-300 rounded-lg hover:bg-slate-100 inline-flex items-center justify-center gap-1.5"
                    >
                      {verifyingWeb ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Globe className="w-3.5 h-3.5 text-[#1E3A5F]" />
                      )}
                      {lang === 'ne' ? 'सन्दर्भ जाँच (Web)' : 'Verify Rule / Citation'}
                    </button>
                  </div>

                  {humanizeResult && (
                    <div className="p-3 bg-emerald-50/60 border border-emerald-200 rounded-lg space-y-2">
                      <div className="text-[11px] font-semibold text-emerald-900">
                        Polished Scholarly Version:
                      </div>
                      <p className="font-serif text-sm text-slate-900 leading-relaxed">
                        {humanizeResult.refinedAcademicText}
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          handleDecision(
                            activeIssue,
                            'manual_edited',
                            humanizeResult.refinedAcademicText
                          )
                        }
                        className="px-3 py-1 text-xs font-semibold bg-emerald-700 text-white rounded-md"
                      >
                        Use This Polish
                      </button>
                    </div>
                  )}

                  {webVerifyResult && (
                    <div className="p-3 bg-sky-50/60 border border-sky-200 rounded-lg space-y-1.5">
                      <div className="text-[11px] font-semibold text-[#1E3A5F]">
                        Verified Reference Notes:
                      </div>
                      <p className="text-xs text-slate-800 leading-relaxed">
                        {webVerifyResult.verificationText}
                      </p>
                      {webVerifyResult.sources.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {webVerifyResult.sources.slice(0, 3).map((s, idx) => (
                            <a
                              key={idx}
                              href={s.uri}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[11px] text-[#1E3A5F] underline truncate max-w-[200px]"
                            >
                              {s.title || s.uri}
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-xl p-6 text-center space-y-3">
                <p className="text-xs text-slate-600">
                  {lang === 'ne'
                    ? 'पेजमा हाइलाइट गरिएको कुनै पनि गल्तीमा क्लिक गरेर सजिलो समाधान हेर्नुहोस्।'
                    : 'Click any highlighted error on the A4 page to view its plain-language fix guide.'}
                </p>
                <div className="flex justify-center gap-2">
                  <button
                    type="button"
                    onClick={onOpenUploadModal}
                    className="px-3 py-1.5 text-xs border border-slate-300 rounded-md hover:bg-slate-50"
                  >
                    Upload Thesis
                  </button>
                  <button
                    type="button"
                    onClick={onOpenSpssTab}
                    className="px-3 py-1.5 text-xs border border-slate-300 rounded-md hover:bg-slate-50"
                  >
                    SPSS &amp; SmartPLS Lab
                  </button>
                </div>
              </div>
            )}

            {/* Toggleable Quick "Where to Check" Cheat Sheet */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
              <button
                type="button"
                onClick={() => setShowHowToCheck((s) => !s)}
                className="w-full flex items-center justify-between text-xs font-bold text-[#1E3A5F]"
              >
                <span>
                  {lang === 'ne'
                    ? 'छिटो जाँच सूची (Quick Margin & Spacing Guide)'
                    : 'Quick Margin, Spacing & APA 7 Checklist'}
                </span>
                <span>{showHowToCheck ? '−' : '+'}</span>
              </button>
              {showHowToCheck && (
                <ul className="mt-2.5 space-y-1 text-xs text-slate-700 list-disc pl-4">
                  <li>Margins: Left 1.5&quot; (Binding), Top/Right/Bottom 1.0&quot;</li>
                  <li>Font: Times New Roman 12pt (keep original Bold &amp; Italic)</li>
                  <li>Line Spacing: 1.5 or 2.0 throughout body paragraphs</li>
                  <li>Citations: (Author, Year) with matching References list</li>
                </ul>
              )}
            </div>
          </section>
        </div>
      )}

      {/* STANDALONE FULL-SCREEN MS DOCS DITTO PREVIEW MODE (PROFILE + DOCUMENT FOLDER + STRUCTURE + EXACT A4 PAGES) */}
      {showDittoPreview && (
        <MsDocsDittoPreviewModal
          lang={lang}
          project={project}
          versions={versions}
          issues={issues}
          auditSummary={auditSummary}
          initialPage={dittoInitialPage}
          onClose={() => setShowDittoPreview(false)}
          onExportDocx={handleExportDocx}
          onRestoreVersion={(vNum) => void handleRestoreVersion(vNum)}
          onAcceptAndCopyIssue={handleAcceptAndCopyIssue}
          onSaveEditorDraft={handleSaveEditorDraft}
        />
      )}
    </div>
  );
};
