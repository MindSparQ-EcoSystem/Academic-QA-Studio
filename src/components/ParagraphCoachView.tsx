import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpenCheck,
  Check,
  CheckCircle2,
  Copy,
  HeartHandshake,
  Lightbulb,
  Loader2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  Target,
  Volume2,
  XCircle,
} from 'lucide-react';
import type {
  AuditSummary,
  ByokSettings,
  ParagraphReviewItem,
  ThesisProject,
} from '../types';
import type { Lang } from '../shared/academicRules';
import { apiFetch } from '../lib/api';

interface ParagraphCoachViewProps {
  lang: Lang;
  project: ThesisProject;
  auditSummary: AuditSummary;
  byok: ByokSettings;
  auditing: boolean;
  onRunAudit: () => void;
  onApplyParagraphRewrite: (item: ParagraphReviewItem) => Promise<boolean>;
  onOpenDittoPreview?: () => void;
}

// Compute consecutive 4-word n-gram overlap to verify structural paraphrasing & plagiarism safety
function computePhraseOverlapPct(original: string, rewrite: string): number {
  const cleanTokens = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(Boolean);
  const orig = cleanTokens(original);
  const rew = cleanTokens(rewrite);
  if (orig.length < 4 || rew.length < 4) return 0;

  const origGrams = new Set<string>();
  for (let i = 0; i <= orig.length - 4; i++) {
    origGrams.add(orig.slice(i, i + 4).join(' '));
  }
  let shared = 0;
  const total = rew.length - 3;
  for (let i = 0; i <= rew.length - 4; i++) {
    if (origGrams.has(rew.slice(i, i + 4).join(' '))) shared++;
  }
  return Math.round((shared / Math.max(1, total)) * 100);
}

function getDefaultPlagiarismSteps(lang: Lang, sectionName: string): string[] {
  if (lang === 'ne') {
    return [
      `चरण १ (आफ्नो मूल विचार सुरक्षित राख्नुहोस्): "${sectionName}" मा तपाईंले खोजेको मूल तर्क र डाटाको अर्थ नबदली मुख्य बुँदा अलग टिप्नुहोस्।`,
      'चरण २ (वाक्य संरचना बदल्नुहोस् — Syntactic Paraphrasing): एउटै स्रोतबाट लगातार ४ वा बढी शब्द जस्ताको तस्तै नराखी वाक्यको क्रम र क्रिया (Active/Passive) आफ्नै शैक्षिक शैलीमा मिलाउनुहोस्।',
      'चरण ३ (APA 7 Citation अनिवार्य जोड्नुहोस्): अरू अनुसन्धानकर्ताको सिद्धान्त, परिभाषा वा तथ्याङ्क भए वाक्यको अन्त्यमा (Author, Year) अनिवार्य राख्नुहोस् — बिना Citation लेख्दा Turnitin मा प्लेजरिज्म देखिन्छ।',
      'चरण ४ (प्राकृतिक मानवीय शैक्षिक भाषा): कृत्रिम वा एउटै लम्बाइका AI वाक्य नराखी छोटो र मध्यम वाक्यको सन्तुलित प्रवाह बनाउनुहोस्, र आफ्नो अनुसन्धानको सन्दर्भ (नेपाल/अध्ययन क्षेत्र) जोड्नुहोस्।',
    ];
  }
  return [
    `Step 1 (Keep Your Core Idea): Identify the key claim and research finding you established in "${sectionName}" so your own authorial voice stays central.`,
    'Step 2 (Restructure Sentence Architecture): Avoid copying 4+ consecutive words from any source; reorganize clause order and sentence flow in natural scholarly wording.',
    'Step 3 (Verify APA 7 In-Text Citations): Keep or add exact (Author, Year) attribution for every external theory, definition, or prior finding so Turnitin never flags unattributed claims.',
    'Step 4 (Ensure Natural Human Cadence): Mix concise and analytical sentences, remove robotic filler phrases, and tie the closing sentence directly back to your thesis title and dataset.',
  ];
}

export const ParagraphCoachView: React.FC<ParagraphCoachViewProps> = ({
  lang,
  project,
  auditSummary,
  byok,
  auditing,
  onRunAudit,
  onApplyParagraphRewrite,
  onOpenDittoPreview,
}) => {
  const [applyingIdx, setApplyingIdx] = useState<number | null>(null);
  const [appliedSet, setAppliedSet] = useState<Set<number>>(new Set());
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [speakingIdx, setSpeakingIdx] = useState<number | null>(null);
  const [textScalePct, setTextScalePct] = useState<number>(100);
  const [humanizingIdx, setHumanizingIdx] = useState<number | null>(null);
  const [humanizedOverrides, setHumanizedOverrides] = useState<
    Record<number, { text: string; notes: string[] }>
  >({});
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const reviews = auditSummary.paragraphReviews || [];
  const strengths =
    lang === 'ne' && auditSummary.positiveStrengthsNe?.length
      ? auditSummary.positiveStrengthsNe
      : auditSummary.positiveStrengths || [];

  const titleScore = auditSummary.titleAlignmentScore ?? null;
  const titleVerdict =
    lang === 'ne' && auditSummary.titleAlignmentVerdictNe
      ? auditSummary.titleAlignmentVerdictNe
      : auditSummary.titleAlignmentVerdict || '';

  const handleApply = async (item: ParagraphReviewItem, idx: number, alsoCopy = false) => {
    setApplyingIdx(idx);
    try {
      const effectiveRewrite = humanizedOverrides[idx]?.text || item.improvedRewrite;
      const ok = await onApplyParagraphRewrite({
        ...item,
        improvedRewrite: effectiveRewrite,
      });
      if (ok) {
        setAppliedSet((prev) => new Set(prev).add(idx));
        if (alsoCopy) {
          try {
            await navigator.clipboard.writeText(effectiveRewrite);
            setCopiedIdx(idx);
            setTimeout(() => setCopiedIdx(null), 2200);
          } catch {
            // ignore clipboard errors
          }
        }
      }
    } catch {
      // Error banner is displayed by ReviewWorkspace
    } finally {
      setApplyingIdx(null);
    }
  };

  const handleMakePlagiarismSafe = async (item: ParagraphReviewItem, idx: number) => {
    setHumanizingIdx(idx);
    try {
      const sourceText = humanizedOverrides[idx]?.text || item.improvedRewrite || item.originalExcerpt;
      const data = await apiFetch<{
        refinedAcademicText: string;
        integrityNotes: string[];
      }>(
        `/api/projects/${project.id}/humanize`,
        {
          method: 'POST',
          body: JSON.stringify({
            text: sourceText,
            contextNote: `Section: ${item.sectionName}. Thesis title: ${project.title}`,
            lang,
          }),
        },
        byok
      );
      if (data.refinedAcademicText) {
        setHumanizedOverrides((prev) => ({
          ...prev,
          [idx]: {
            text: data.refinedAcademicText,
            notes: data.integrityNotes || [],
          },
        }));
        setAppliedSet((prev) => {
          const next = new Set(prev);
          next.delete(idx);
          return next;
        });
      }
    } catch {
      // Keep current rewrite intact if transient failure occurs
    } finally {
      setHumanizingIdx(null);
    }
  };

  const handleCopy = async (text: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSpeak = async (item: ParagraphReviewItem, idx: number) => {
    if (speakingIdx === idx) {
      audioRef.current?.pause();
      setSpeakingIdx(null);
      return;
    }
    setSpeakingIdx(idx);
    try {
      const script =
        lang === 'ne'
          ? `${item.sectionName}। तपाईंको राम्रो पक्ष: ${item.whatYouDidWellNe}। सुधार गर्नुपर्ने कुरा: ${(item.contentWeaknessesNe || []).join(' ')}। प्लेजरिज्मबाट बच्ने तरीका: ${(item.plagiarismSafeStepsNe || []).join(' ')}।`
          : `${item.sectionName}. What you did well: ${item.whatYouDidWell}. Areas to improve: ${(item.contentWeaknesses || []).join(' ')}. How to keep it plagiarism-safe: ${(item.plagiarismSafeSteps || []).join(' ')}`;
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
      audio.onended = () => setSpeakingIdx(null);
      await audio.play();
    } catch {
      setSpeakingIdx(null);
    }
  };

  if (reviews.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
        <div className="w-12 h-12 rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto">
          <BookOpenCheck className="w-6 h-6 text-[#1E3A5F]" />
        </div>
        <div className="space-y-1.5 max-w-lg mx-auto">
          <h3 className="text-base font-semibold text-slate-900">
            {lang === 'ne'
              ? 'प्रत्येक प्याराग्राफको गहिरो समीक्षा र प्लेजरिज्म-फ्री सुधार गाइड तयार पार्नुहोस्'
              : 'Generate Your Plagiarism-Safe Paragraph-by-Paragraph Thesis Coach'}
          </h3>
          <p className="text-sm text-slate-600 leading-relaxed">
            {lang === 'ne'
              ? 'यो बटन थिचेपछि प्रणालीले तपाईंको थेसिसको टाइटलसँग प्रत्येक प्याराग्राफ मिल्यो कि मिलेन जाँच्छ, तपाईंको मेहनतको सकारात्मक पक्ष बताउँछ, कमजोरी औंल्याउँछ, र Turnitin प्लेजरिज्म नलाग्ने स्टेप-बाइ-स्टेप सुधार दिन्छ।'
              : 'Run the deep audit to verify thesis title alignment, recognize your hard work positively, spot content gaps, and receive step-by-step Turnitin-safe original paraphrasing guidance.'}
          </p>
        </div>
        <button
          type="button"
          onClick={onRunAudit}
          disabled={auditing}
          className="px-5 py-2.5 text-sm font-semibold bg-[#1E3A5F] text-white rounded-lg hover:bg-[#162C49] transition-colors inline-flex items-center gap-2 disabled:opacity-60"
        >
          {auditing ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Sparkles className="w-4 h-4" />
          )}
          {auditing
            ? lang === 'ne'
              ? 'प्रत्येक प्याराग्राफ विश्लेषण हुँदैछ...'
              : 'Analyzing Every Paragraph...'
            : lang === 'ne'
              ? 'प्याराग्राफ-वाइज कोच सुरु गर्नुहोस्'
              : 'Run Paragraph-by-Paragraph Coach'}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Compact Title Alignment & Plagiarism-Safe Summary Strip */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden shadow-2xs">
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <span className="font-semibold text-[#1E3A5F] inline-flex items-center gap-1.5">
              <Target className="w-3.5 h-3.5" />
              {lang === 'ne' ? 'टाइटल मिलान:' : 'Title Match:'}
              {titleScore !== null && (
                <strong className="font-mono text-slate-900">{titleScore}%</strong>
              )}
            </span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span className="text-emerald-800 inline-flex items-center gap-1 font-medium">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
              {lang === 'ne' ? 'प्लेजरिज्म-सुरक्षित सुधार' : 'Plagiarism-Safe Standard'}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 text-slate-600">
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#1E3A5F]" />
            <input
              type="range"
              min={85}
              max={130}
              step={5}
              value={textScalePct}
              onChange={(e) => setTextScalePct(Number(e.target.value))}
              aria-label="Text Size"
              title="Reading Text Size"
              className="w-16 accent-[#1E3A5F]"
            />
            <span className="font-mono text-[11px] font-semibold w-8">{textScalePct}%</span>
          </div>
        </div>

        <div className="px-4 py-3 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          {/* Title Alignment Verdict */}
          <div className="space-y-1">
            <div className="font-semibold text-slate-900 flex items-center gap-1.5">
              <Target className="w-3.5 h-3.5 text-[#1E3A5F]" />
              {lang === 'ne'
                ? 'टाइटल मिलान मूल्याङ्कन'
                : 'Title Alignment Assessment'}
            </div>
            <p className="text-slate-600 leading-relaxed">
              {titleVerdict ||
                (lang === 'ne'
                  ? 'तल प्रत्येक प्याराग्राफको टाइटल मिलान विवरण दिइएको छ।'
                  : 'See detailed paragraph-by-paragraph alignment checks below.')}
            </p>
          </div>

          {/* Positive Recognition of the Student's Hard Work */}
          <div className="md:border-l md:border-slate-200 md:pl-3 space-y-1">
            <div className="font-semibold text-emerald-900 flex items-center gap-1.5">
              <Award className="w-3.5 h-3.5 text-emerald-700" />
              {lang === 'ne'
                ? 'सकारात्मक पक्षहरू (What You Did Well)'
                : 'Recognizing Your Hard Work (Key Strengths)'}
            </div>
            {strengths.length > 0 ? (
              <ul className="space-y-1.5 text-sm text-emerald-950">
                {strengths.slice(0, 4).map((s, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span className="leading-snug">{s}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-emerald-900">
                {lang === 'ne'
                  ? 'तपाईंले अनुसन्धानको विषय र संरचनामा राम्रो आधार तयार गर्नुभएको छ।'
                  : 'You have established a solid research foundation and clear study focus.'}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Step-by-Step Paragraph Review Cards */}
      <div className="space-y-4">
        {reviews.map((item, idx) => {
          const isAligned = item.titleAlignmentStatus === 'aligned';
          const isOffTopic = item.titleAlignmentStatus === 'off_topic';
          const weaknesses =
            lang === 'ne' && item.contentWeaknessesNe?.length
              ? item.contentWeaknessesNe
              : item.contentWeaknesses || [];
          const isApplied = appliedSet.has(idx);

          const activeRewrite = humanizedOverrides[idx]?.text || item.improvedRewrite;
          const humanNotes = humanizedOverrides[idx]?.notes || [];
          const overlapPct = computePhraseOverlapPct(item.originalExcerpt, activeRewrite);
          const simRisk =
            item.similarityRisk ||
            (overlapPct > 35 ? 'high' : overlapPct > 18 ? 'medium' : 'low');

          const plagSteps =
            lang === 'ne'
              ? item.plagiarismSafeStepsNe?.length
                ? item.plagiarismSafeStepsNe
                : getDefaultPlagiarismSteps('ne', item.sectionName)
              : item.plagiarismSafeSteps?.length
                ? item.plagiarismSafeSteps
                : getDefaultPlagiarismSteps('en', item.sectionName);

          return (
            <article
              key={`${item.paragraphIndex}-${idx}`}
              className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs"
              style={{ fontSize: `${textScalePct}%` }}
            >
              {/* Card Header */}
              <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="w-7 h-7 rounded-md bg-[#1E3A5F] text-white font-mono text-xs font-bold flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <div>
                    <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                      {lang === 'ne'
                        ? `चरण ${idx + 1} · प्याराग्राफ समीक्षा`
                        : `Step ${idx + 1} · Paragraph Audit`}
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      {item.sectionName}
                    </h3>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Plagiarism-Safety Badge */}
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold border ${
                      simRisk === 'low'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : simRisk === 'high'
                          ? 'bg-red-50 text-red-800 border-red-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {simRisk === 'low'
                      ? lang === 'ne'
                        ? `प्लेजरिज्म-सुरक्षित (${overlapPct}% ओभरल्याप)`
                        : `Plagiarism-Safe (${overlapPct}% phrase overlap)`
                      : simRisk === 'high'
                        ? lang === 'ne'
                          ? `पुनः प्याराफ्रेज आवश्यक (${overlapPct}%)`
                          : `Paraphrase Deeper (${overlapPct}% overlap)`
                        : lang === 'ne'
                          ? `Citation जाँच्नुहोस् (${overlapPct}%)`
                          : `Verify Citations (${overlapPct}% overlap)`}
                  </span>

                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold border ${
                      isAligned
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : isOffTopic
                          ? 'bg-red-50 text-red-800 border-red-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}
                  >
                    {isAligned ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    ) : isOffTopic ? (
                      <XCircle className="w-3.5 h-3.5 text-red-600" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                    )}
                    {isAligned
                      ? lang === 'ne'
                        ? 'टाइटलसँग मिल्छ'
                        : 'Matches Title'
                      : isOffTopic
                        ? lang === 'ne'
                          ? 'टाइटलभन्दा बाहिर'
                          : 'Off-Topic'
                        : lang === 'ne'
                          ? 'आंशिक मिलान'
                          : 'Partial Match'}
                  </span>

                  <button
                    type="button"
                    onClick={() => void handleSpeak(item, idx)}
                    className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 inline-flex items-center gap-1.5"
                  >
                    {speakingIdx === idx ? (
                      <Square className="w-3 h-3 text-red-600" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5 text-[#1E3A5F]" />
                    )}
                    {speakingIdx === idx
                      ? lang === 'ne'
                        ? 'रोक्नुहोस्'
                        : 'Stop'
                      : lang === 'ne'
                        ? 'सुन्नुहोस्'
                        : 'Listen'}
                  </button>
                </div>
              </div>

              <div className="p-5 space-y-4">
                {/* 1. Title Alignment Explanation */}
                <div
                  className={`p-3.5 rounded-lg border text-sm leading-relaxed ${
                    isAligned
                      ? 'bg-emerald-50/40 border-emerald-200 text-slate-800'
                      : isOffTopic
                        ? 'bg-red-50/60 border-red-200 text-red-950'
                        : 'bg-amber-50/60 border-amber-200 text-amber-950'
                  }`}
                >
                  <span className="font-semibold">
                    {lang === 'ne' ? 'टाइटल मिलान विश्लेषण: ' : 'Title Alignment Check: '}
                  </span>
                  {lang === 'ne' && item.titleAlignmentNoteNe
                    ? item.titleAlignmentNoteNe
                    : item.titleAlignmentNote}
                </div>

                {/* 2. Two-Column Coaching: What You Did Well vs. Weaknesses to Improve */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-4 rounded-lg bg-emerald-50/60 border border-emerald-200 space-y-1.5">
                    <div className="text-xs font-semibold text-emerald-900 flex items-center gap-1.5">
                      <HeartHandshake className="w-4 h-4 text-emerald-700" />
                      {lang === 'ne'
                        ? '१. तपाईंले राम्रो गर्नुभएको पक्ष (Positive Effort)'
                        : '1. What You Did Well'}
                    </div>
                    <p className="text-sm text-emerald-950 leading-relaxed">
                      {lang === 'ne' && item.whatYouDidWellNe
                        ? item.whatYouDidWellNe
                        : item.whatYouDidWell}
                    </p>
                  </div>

                  <div className="p-4 rounded-lg bg-red-50/50 border border-red-200 space-y-2">
                    <div className="text-xs font-semibold text-red-900 flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-red-600" />
                      {lang === 'ne'
                        ? '२. यस प्याराग्राफका कमी-कमजोरीहरू (Weaknesses Found)'
                        : '2. Content & Quality Gaps Found'}
                    </div>
                    <ul className="space-y-1.5 text-sm text-red-950 list-disc pl-4">
                      {weaknesses.map((w, wIdx) => (
                        <li key={wIdx} className="leading-snug">
                          {w}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* 3. STEP-BY-STEP PLAGIARISM-FREE WRITING BLUEPRINT */}
                <div className="p-4 rounded-lg bg-indigo-50/50 border border-indigo-200 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-indigo-700" />
                      {lang === 'ne'
                        ? '३. प्लेजरिज्म (Turnitin) नलाग्ने स्टेप-बाइ-स्टेप लेख्ने तरीका'
                        : '3. Step-by-Step Plagiarism-Free & Turnitin-Safe Writing Guide'}
                    </div>
                    {item.citationReminder && (
                      <span className="text-[11px] font-semibold px-2 py-0.5 bg-white border border-indigo-200 text-indigo-900 rounded">
                        Citation: {item.citationReminder}
                      </span>
                    )}
                  </div>

                  {(item.plagiarismSafetyNoteNe || item.plagiarismSafetyNote) && (
                    <p className="text-xs text-indigo-900 leading-relaxed">
                      {lang === 'ne' && item.plagiarismSafetyNoteNe
                        ? item.plagiarismSafetyNoteNe
                        : item.plagiarismSafetyNote}
                    </p>
                  )}

                  <ol className="space-y-1.5 text-xs sm:text-sm text-slate-800">
                    {plagSteps.map((step, sIdx) => (
                      <li key={sIdx} className="flex items-start gap-2">
                        <span className="w-5 h-5 rounded-full bg-indigo-700 text-white font-mono text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                          {sIdx + 1}
                        </span>
                        <span className="leading-relaxed">{step}</span>
                      </li>
                    ))}
                  </ol>
                </div>

                {/* 4. Side-by-Side Original vs. Human Plagiarism-Safe Rewrite in Times New Roman 12pt */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
                  <div className="border border-slate-200 rounded-lg overflow-hidden flex flex-col">
                    <div className="px-3.5 py-2 bg-slate-100 border-b border-slate-200 text-xs font-semibold text-slate-700">
                      {lang === 'ne'
                        ? 'तपाईंको हालको प्याराग्राफ (Current Draft)'
                        : 'Your Current Paragraph'}
                    </div>
                    <div
                      className="p-4 bg-white thesis-paper-tnr text-slate-800 flex-1 leading-[1.75]"
                      style={{ fontSize: `${(12 * textScalePct) / 100}pt` }}
                    >
                      {item.originalExcerpt}
                    </div>
                  </div>

                  <div className="border-2 border-emerald-500/70 rounded-lg overflow-hidden flex flex-col bg-emerald-50/20">
                    <div className="px-3.5 py-2 bg-emerald-50 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-emerald-900 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-emerald-700" />
                        {lang === 'ne'
                          ? '४. प्लेजरिज्म-फ्री मौलिक सुधार (Natural Human Scholar Draft)'
                          : '4. Original Plagiarism-Safe Draft (Human Cadence + APA 7)'}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={humanizingIdx === idx}
                          onClick={() => void handleMakePlagiarismSafe(item, idx)}
                          className="px-2 py-0.5 text-[11px] font-semibold bg-indigo-700 text-white rounded hover:bg-indigo-800 inline-flex items-center gap-1 disabled:opacity-60"
                          title="Generate an even more natural, human-written, zero-plagiarism paraphrase"
                        >
                          {humanizingIdx === idx ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <ShieldCheck className="w-3 h-3" />
                          )}
                          {lang === 'ne' ? 'थप प्लेजरिज्म-फ्री बनाऊ' : 'Humanize More'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopy(activeRewrite, idx)}
                          className="px-2 py-0.5 text-[11px] font-medium bg-white border border-emerald-300 text-emerald-800 rounded hover:bg-emerald-50 inline-flex items-center gap-1"
                        >
                          {copiedIdx === idx ? (
                            <Check className="w-3 h-3" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          {copiedIdx === idx
                            ? lang === 'ne'
                              ? 'कपी भयो'
                              : 'Copied'
                            : lang === 'ne'
                              ? 'कपी गर्नुहोस्'
                              : 'Copy'}
                        </button>
                      </div>
                    </div>
                    <div
                      className="p-4 bg-white thesis-paper-tnr text-slate-900 flex-1 leading-[1.75]"
                      style={{ fontSize: `${(12 * textScalePct) / 100}pt` }}
                    >
                      {activeRewrite}
                    </div>
                    {humanNotes.length > 0 && (
                      <div className="px-3.5 py-2 bg-indigo-50 border-t border-indigo-200 text-[11px] text-indigo-950 space-y-0.5">
                        <div className="font-semibold">
                          {lang === 'ne'
                            ? 'प्लेजरिज्म सुरक्षा जाँच नोट:'
                            : 'Integrity & Originality Notes:'}
                        </div>
                        {humanNotes.slice(0, 3).map((n, nIdx) => (
                          <div key={nIdx}>• {n}</div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* 5. Practical Step-by-Step How to Apply + Effort Coaching + 1-Click Apply Button */}
                <div className="p-4 rounded-lg bg-sky-50/60 border border-sky-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1.5 text-sm text-slate-800 flex-1">
                    <div className="text-xs font-semibold text-[#1E3A5F] flex items-center gap-1.5">
                      <Lightbulb className="w-4 h-4 text-amber-600" />
                      {lang === 'ne'
                        ? '५. समाधान कसरी लागू गर्ने र आफ्नो मेहनतलाई अझ बलियो बनाउने?'
                        : '5. How to Apply & Strengthen Your Original Work'}
                    </div>
                    <p className="leading-relaxed">
                      {lang === 'ne' && item.howToApplyStepsNe
                        ? item.howToApplyStepsNe
                        : item.howToApplySteps}
                    </p>
                    {(item.effortEncouragementNe || item.effortEncouragement) && (
                      <p className="text-xs text-slate-600 italic pt-0.5">
                        “
                        {lang === 'ne' && item.effortEncouragementNe
                          ? item.effortEncouragementNe
                          : item.effortEncouragement}
                        ”
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={applyingIdx === idx || isApplied}
                      onClick={() => void handleApply(item, idx, true)}
                      className={`px-3.5 py-2.5 text-xs font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 ${
                        isApplied
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                          : 'bg-emerald-700 text-white hover:bg-emerald-800'
                      }`}
                    >
                      {applyingIdx === idx ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {isApplied
                        ? lang === 'ne'
                          ? 'लागू + कपी भयो ✓'
                          : 'Applied & Copied ✓'
                        : lang === 'ne'
                          ? 'एप्लाई + कपी गर्नुहोस्'
                          : 'Apply & Copy'}
                    </button>

                    {!isApplied && (
                      <button
                        type="button"
                        disabled={applyingIdx === idx}
                        onClick={() => void handleApply(item, idx, false)}
                        className="px-3 py-2.5 text-xs font-semibold bg-[#1E3A5F] text-white rounded-lg hover:bg-[#162C49] inline-flex items-center gap-1"
                      >
                        <Check className="w-3.5 h-3.5" />
                        {lang === 'ne' ? 'एप्लाई' : 'Apply'}
                      </button>
                    )}

                    {onOpenDittoPreview && isApplied && (
                      <button
                        type="button"
                        onClick={onOpenDittoPreview}
                        className="px-3 py-2.5 text-xs font-semibold bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50"
                      >
                        {lang === 'ne' ? 'डिट्टो प्रिभ्यू →' : 'Ditto Preview →'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
