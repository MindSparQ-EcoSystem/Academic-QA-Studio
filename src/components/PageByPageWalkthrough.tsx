import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  FileCheck2,
  GitBranch,
  Layers,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type {
  AuditSummary,
  DocParagraphBlock,
  DocumentBlock,
  ThesisProject,
  ValidationIssue,
} from '../types';
import type { Lang } from '../shared/academicRules';
import {
  computeApa7PolishGrade,
  paginateThesisDocument,
} from '../lib/thesisPagination';

interface PageByPageWalkthroughProps {
  lang: Lang;
  project: ThesisProject;
  issues: ValidationIssue[];
  auditSummary: AuditSummary;
  onAcceptIssue: (issue: ValidationIssue) => Promise<void>;
  onAcceptAndCopyIssue: (issue: ValidationIssue) => Promise<void>;
  onOpenDittoPreview: (pageIndex: number) => void;
  onApplyAllApproved: () => Promise<void>;
  applyingVersion: boolean;
}

export const PageByPageWalkthrough: React.FC<PageByPageWalkthroughProps> = ({
  lang,
  project,
  issues,
  auditSummary,
  onAcceptIssue,
  onAcceptAndCopyIssue,
  onOpenDittoPreview,
  onApplyAllApproved,
  applyingVersion,
}) => {
  const { pages, chapterOnePageIndex } = useMemo(
    () =>
      paginateThesisDocument(
        project.currentDocBlocks || [],
        project.currentText || project.originalText || '',
        issues
      ),
    [project.currentDocBlocks, project.currentText, project.originalText, issues]
  );

  const [selectedPageIdx, setSelectedPageIdx] = useState<number>(1);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [applyingIssueId, setApplyingIssueId] = useState<number | null>(null);

  const safeIdx = Math.max(1, Math.min(pages.length, selectedPageIdx));
  const currentPage = pages[safeIdx - 1] || pages[0];

  const pageLayout = auditSummary.pageLayout;
  const expectedLeft = project.guidelineProfile === 'lincoln_apa7' ? 1.5 : 1.0;
  const topIn = pageLayout?.topMarginIn ?? 1.0;
  const bottomIn = pageLayout?.bottomMarginIn ?? 1.0;
  const leftIn = pageLayout?.leftMarginIn ?? expectedLeft;
  const rightIn = pageLayout?.rightMarginIn ?? 1.0;
  const lineSp = pageLayout?.dominantLineSpacing ?? 1.5;

  const criticalCount = issues.filter(
    (i) => i.severity === 'critical' && i.decisionStatus === 'pending'
  ).length;
  const majorCount = issues.filter(
    (i) => i.severity === 'major' && i.decisionStatus === 'pending'
  ).length;
  const approvedCount = issues.filter(
    (i) => i.decisionStatus === 'accepted' || i.decisionStatus === 'manual_edited'
  ).length;

  const apaGrade = useMemo(
    () =>
      computeApa7PolishGrade({
        guidelineProfile: project.guidelineProfile,
        topIn,
        bottomIn,
        leftIn,
        rightIn,
        lineSpacing: lineSp,
        strictTnr12: true,
        dominantFont: pageLayout?.dominantFont,
        dominantFontSizePt: pageLayout?.dominantFontSizePt,
        criticalCount,
        majorCount,
        approvedCount,
        totalIssues: issues.length,
      }),
    [
      project.guidelineProfile,
      topIn,
      bottomIn,
      leftIn,
      rightIn,
      lineSp,
      pageLayout,
      criticalCount,
      majorCount,
      approvedCount,
      issues.length,
    ]
  );

  const handleCopyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleApplyAndCopy = async (iss: ValidationIssue) => {
    setApplyingIssueId(iss.id);
    try {
      await onAcceptAndCopyIssue(iss);
      setCopiedId(`apply-copy-${iss.id}`);
      setTimeout(() => setCopiedId(null), 2200);
    } finally {
      setApplyingIssueId(null);
    }
  };

  const handleApplyOnly = async (iss: ValidationIssue) => {
    setApplyingIssueId(iss.id);
    try {
      await onAcceptIssue(iss);
    } finally {
      setApplyingIssueId(null);
    }
  };

  const renderPara = (p: DocParagraphBlock, inTable = false) => {
    if (p.isSpacer || p.runs.length === 0) {
      return <div key={p.id} className="h-1.5" aria-hidden="true" />;
    }
    const alignClass =
      p.align === 'center'
        ? 'text-center'
        : p.align === 'right'
          ? 'text-right'
          : p.align === 'justify'
            ? 'text-justify'
            : 'text-left';
    return (
      <p
        key={p.id}
        className={`${alignClass} thesis-paper-tnr mb-1.5 text-slate-900`}
        style={{
          lineHeight: inTable ? 1.3 : p.lineHeight || 1.45,
          textIndent: p.firstLineIndentIn && !inTable ? `${p.firstLineIndentIn}in` : undefined,
        }}
      >
        {p.listPrefix && <span className="mr-1.5">{p.listPrefix}</span>}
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
      </p>
    );
  };

  const renderPageBlock = (blk: DocumentBlock) => {
    if (blk.type === 'paragraph') return renderPara(blk, false);
    if (blk.type === 'table') {
      return (
        <div key={blk.id} className="my-3 overflow-x-auto">
          <table className="w-full border-collapse border-t-2 border-b-2 border-slate-900 thesis-paper-tnr text-[11pt]">
            <tbody>
              {blk.rows.map((row, rIdx) => (
                <tr
                  key={rIdx}
                  className={rIdx === 0 ? 'border-b border-slate-900 bg-slate-50' : 'border-b border-slate-200'}
                >
                  {row.map((cell, cIdx) => {
                    const CellTag = cell.isHeader || rIdx === 0 ? 'th' : 'td';
                    return (
                      <CellTag
                        key={cIdx}
                        colSpan={cell.colSpan}
                        className={`px-2 py-1 text-left align-top ${
                          cell.isHeader || rIdx === 0 ? 'font-bold' : 'font-normal'
                        }`}
                      >
                        {cell.paragraphs.map((cp) => renderPara(cp, true))}
                      </CellTag>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    if (blk.type === 'image') {
      return (
        <figure key={blk.id} className="my-3 flex flex-col items-center">
          <img
            src={blk.dataUrl}
            alt={blk.alt || 'Figure'}
            className="max-w-full border border-slate-200 bg-white p-1"
          />
          {blk.alt && (
            <figcaption className="mt-1 text-[10.5pt] italic text-slate-600 thesis-paper-tnr">
              {blk.alt}
            </figcaption>
          )}
        </figure>
      );
    }
    if (blk.type === 'flowchart') {
      return (
        <figure key={blk.id} className="my-3 p-3 border border-slate-300 bg-slate-50/40 rounded">
          <div className="flex items-center justify-center gap-1.5 text-[11px] font-sans font-semibold text-slate-600 mb-2">
            <GitBranch className="w-3.5 h-3.5 text-[#1E3A5F]" />
            <span>{blk.title || 'Flowchart'}</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {blk.nodes.map((n, nIdx) => (
              <React.Fragment key={nIdx}>
                <div className="px-2.5 py-1.5 bg-white border border-slate-700 thesis-paper-tnr text-[10.5pt]">
                  {n}
                </div>
                {nIdx < blk.nodes.length - 1 && (
                  <ArrowDown className="w-3.5 h-3.5 text-slate-600 sm:-rotate-90" />
                )}
              </React.Fragment>
            ))}
          </div>
        </figure>
      );
    }
    return null;
  };

  return (
    <div className="space-y-3">
      {/* Compact Standard Page Controller & APA 7 Summary Strip */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden shadow-2xs">
        <div className="px-4 py-2 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-semibold text-slate-900 inline-flex items-center gap-1.5">
              <Award className="w-3.5 h-3.5 text-[#1E3A5F]" />
              <span>
                APA 7: <strong className="text-[#1E3A5F]">{apaGrade.letterGrade}</strong> ({apaGrade.score}%)
              </span>
            </span>
            <span className="text-slate-300" aria-hidden="true">|</span>
            <div className="flex flex-wrap items-center gap-2">
              {apaGrade.checks.map((chk) => (
                <span
                  key={chk.id}
                  title={lang === 'ne' ? chk.detailNe : chk.detailEn}
                  className={`inline-flex items-center gap-1 text-[11px] ${
                    chk.passed ? 'text-slate-600' : 'text-red-700 font-medium'
                  }`}
                >
                  {chk.passed ? (
                    <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                  ) : (
                    <XCircle className="w-3 h-3 text-red-600 shrink-0" />
                  )}
                  <span>{lang === 'ne' ? chk.labelNe : chk.labelEn}</span>
                </span>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedPageIdx(chapterOnePageIndex)}
              title={
                lang === 'ne'
                  ? `Chapter 1: Introduction (पेज ${chapterOnePageIndex}) मा जानुहोस्`
                  : `Jump to Chapter 1: Introduction (Page ${chapterOnePageIndex})`
              }
              className="px-2.5 py-1 text-[11px] font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 rounded inline-flex items-center gap-1"
            >
              <BookOpen className="w-3 h-3 text-[#1E3A5F]" />
              <span>Ch.1 (p.{chapterOnePageIndex})</span>
            </button>

            {approvedCount > 0 && (
              <button
                type="button"
                disabled={applyingVersion}
                onClick={() => void onApplyAllApproved()}
                className="px-2.5 py-1 text-[11px] font-semibold bg-emerald-700 hover:bg-emerald-800 text-white rounded inline-flex items-center gap-1 disabled:opacity-60"
              >
                <FileCheck2 className="w-3 h-3" />
                <span>{lang === 'ne' ? `सेभ (${approvedCount})` : `Save (${approvedCount})`}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onOpenDittoPreview(safeIdx)}
              title={
                lang === 'ne'
                  ? 'MS Word 365 प्रिभ्यू एडिटर खोल्नुहोस्'
                  : 'Open MS Word 365 Preview Editor'
              }
              className="px-2.5 py-1 text-[11px] font-semibold bg-[#1E3A5F] hover:bg-[#152B47] text-white rounded inline-flex items-center gap-1"
            >
              <ExternalLink className="w-3 h-3" />
              <span>{lang === 'ne' ? 'MS Word एडिटर' : 'Word Editor'}</span>
            </button>
          </div>
        </div>

        {/* Slim Horizontal Page Strip (Page 1 → Page N) */}
        <div className="px-3 py-2 bg-white overflow-x-auto">
          <div className="flex items-center gap-1.5 min-w-max">
            {pages.map((pg) => {
              const isSelected = pg.pageIndex === safeIdx;
              const pendingCount = pg.issues.filter((i) => i.decisionStatus === 'pending').length;
              return (
                <button
                  key={pg.pageIndex}
                  type="button"
                  title={`${pg.sectionTitle} (${pg.printedLabel})`}
                  onClick={() => setSelectedPageIdx(pg.pageIndex)}
                  className={`px-2.5 py-1 rounded-md border text-left transition-colors inline-flex items-center gap-1.5 ${
                    isSelected
                      ? 'bg-[#1E3A5F] text-white border-[#1E3A5F]'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <span className="text-[11px] font-semibold whitespace-nowrap">
                    {pg.isChapterOneStart ? '★ ' : ''}
                    p.{pg.pageIndex}
                  </span>
                  <span
                    className={`text-[10px] truncate max-w-[95px] ${
                      isSelected ? 'text-sky-100' : 'text-slate-500'
                    }`}
                  >
                    {pg.sectionTitle}
                  </span>
                  {pendingCount > 0 ? (
                    <span
                      className={`text-[10px] font-mono font-bold ${
                        isSelected ? 'text-red-200' : 'text-red-600'
                      }`}
                    >
                      {pendingCount}
                    </span>
                  ) : (
                    <span
                      className={`text-[10px] font-bold ${
                        isSelected ? 'text-emerald-300' : 'text-emerald-600'
                      }`}
                    >
                      ✓
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Active Page Split Workspace: Left = Exact Page Preview | Right = Mistakes on THIS Page + Apply & Copy */}
      {currentPage && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
          {/* Left (6 cols): Exact Content on Selected Page */}
          <section className="lg:col-span-6 bg-white border border-slate-200 rounded-lg overflow-hidden shadow-2xs">
            <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="min-w-0 flex items-baseline gap-2">
                <span className="text-xs font-bold text-[#1E3A5F] shrink-0">
                  {lang === 'ne' ? `पेज ${currentPage.pageIndex}/${pages.length}` : `Page ${currentPage.pageIndex}/${pages.length}`}
                </span>
                <span className="text-xs font-medium text-slate-700 truncate">
                  {currentPage.sectionTitle}
                </span>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={safeIdx <= 1}
                  onClick={() => setSelectedPageIdx((p) => Math.max(1, p - 1))}
                  className="w-7 h-7 inline-flex items-center justify-center bg-white border border-slate-200 rounded text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                  title="Previous Page"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={safeIdx >= pages.length}
                  onClick={() => setSelectedPageIdx((p) => Math.min(pages.length, p + 1))}
                  className="w-7 h-7 inline-flex items-center justify-center bg-white border border-slate-200 rounded text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                  title="Next Page"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopyText(`page-${currentPage.pageIndex}`, currentPage.pageText)
                  }
                  title={lang === 'ne' ? 'यो पेज कपी गर्नुहोस्' : 'Copy This Page'}
                  className="w-7 h-7 inline-flex items-center justify-center bg-white border border-slate-200 text-slate-700 rounded hover:bg-slate-100"
                >
                  {copiedId === `page-${currentPage.pageIndex}` ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            <div className="px-5 py-4 bg-white max-h-[calc(100vh-230px)] overflow-y-auto">
              {currentPage.blocks
                .filter((blk, i, arr) => {
                  const isBlank =
                    blk.type === 'paragraph' && (blk.isSpacer || blk.runs.length === 0);
                  const prev = arr[i - 1];
                  const prevBlank =
                    prev?.type === 'paragraph' && (prev.isSpacer || prev.runs.length === 0);
                  return !(isBlank && prevBlank);
                })
                .map((blk) => renderPageBlock(blk))}
            </div>
          </section>

          {/* Right (6 cols): Exact Mistakes on THIS Page + APA 7 Polish Fix + Apply & Copy Controls */}
          <section className="lg:col-span-6 space-y-3">
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden shadow-2xs">
              <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                  {lang === 'ne'
                    ? `पेज ${currentPage.pageIndex} का गल्ती र APA 7 सुधार (${currentPage.issues.length})`
                    : `Page ${currentPage.pageIndex} Mistakes & APA 7 Fixes (${currentPage.issues.length})`}
                </h3>
              </div>

              <div className="p-3.5 space-y-3 max-h-[calc(100vh-230px)] overflow-y-auto">
                {currentPage.issues.length === 0 ? (
                  <div className="p-5 rounded-lg bg-emerald-50/70 border border-emerald-200 text-center space-y-2">
                    <CheckCircle2 className="w-7 h-7 text-emerald-600 mx-auto" />
                    <div className="text-sm font-semibold text-emerald-950">
                      {lang === 'ne'
                        ? `पेज ${currentPage.pageIndex} सफा र APA 7 मापदण्डअनुकूल छ!`
                        : `Page ${currentPage.pageIndex} looks clean and APA 7 ready!`}
                    </div>
                    <p className="text-xs text-emerald-900">
                      {lang === 'ne'
                        ? 'अर्को पेज जाँच गर्न "Next Page" थिच्नुहोस् वा पूरा डकुमेन्ट डिट्टो प्रिभ्यू मोडमा हेर्नुहोस्।'
                        : 'Click Next Page to inspect the next sheet, or open MS Docs Ditto Preview Mode.'}
                    </p>
                  </div>
                ) : (
                  currentPage.issues.map((iss) => {
                    const isAccepted =
                      iss.decisionStatus === 'accepted' || iss.decisionStatus === 'manual_edited';
                    const fixText =
                      iss.decisionStatus === 'manual_edited' && iss.manualEditText.trim()
                        ? iss.manualEditText.trim()
                        : iss.suggestedFix;
                    return (
                      <div
                        key={iss.id}
                        className={`p-4 rounded-xl border space-y-2.5 ${
                          isAccepted
                            ? 'bg-emerald-50/50 border-emerald-300'
                            : iss.severity === 'critical'
                              ? 'bg-red-50/50 border-red-200'
                              : 'bg-amber-50/50 border-amber-200'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`px-2 py-0.5 text-[10px] font-mono font-bold rounded ${
                                isAccepted
                                  ? 'bg-emerald-700 text-white'
                                  : iss.severity === 'critical'
                                    ? 'bg-red-600 text-white'
                                    : 'bg-amber-600 text-white'
                              }`}
                            >
                              {iss.issueCode}
                            </span>
                            <span className="text-xs font-bold text-slate-900">{iss.ruleTitle}</span>
                          </div>
                          {isAccepted && (
                            <span className="text-[11px] font-bold text-emerald-800 inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {lang === 'ne' ? 'स्वीकृत भयो' : 'Accepted'}
                            </span>
                          )}
                        </div>

                        <p className="text-xs text-slate-800 leading-relaxed">
                          <strong>{lang === 'ne' ? 'के गल्ती छ: ' : 'Mistake: '}</strong>
                          {lang === 'ne' && iss.problemExplanationNe
                            ? iss.problemExplanationNe
                            : iss.problemExplanation}
                        </p>

                        {iss.originalText && (
                          <div className="p-2 bg-white/80 border border-slate-200 rounded text-xs text-slate-600">
                            <span className="font-semibold text-red-700">
                              {lang === 'ne' ? 'हालको पाठ: ' : 'Original: '}
                            </span>
                            <span className="font-serif text-[11pt] text-slate-800">
                              {iss.originalText}
                            </span>
                          </div>
                        )}

                        {fixText && (
                          <div className="p-2.5 bg-white border border-emerald-300 rounded text-xs">
                            <div className="text-[10px] font-bold uppercase tracking-wide text-emerald-800 mb-0.5 flex items-center gap-1">
                              <Sparkles className="w-3 h-3" />
                              {lang === 'ne'
                                ? 'APA 7 पोलिश सुधार (Ready-to-Use):'
                                : 'APA 7 Polish-Ready Fix:'}
                            </div>
                            <div className="font-serif text-[11.5pt] text-slate-900 leading-snug">
                              {fixText}
                            </div>
                          </div>
                        )}

                        {/* Apply + Copy + Apply & Copy Action Buttons */}
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            disabled={applyingIssueId === iss.id}
                            onClick={() => void handleApplyAndCopy(iss)}
                            className="px-3 py-1.5 text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white rounded-md inline-flex items-center gap-1.5 disabled:opacity-60"
                          >
                            {copiedId === `apply-copy-${iss.id}` ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            {copiedId === `apply-copy-${iss.id}`
                              ? lang === 'ne'
                                ? 'एप्लाई र कपी भयो ✓'
                                : 'Applied & Copied ✓'
                              : lang === 'ne'
                                ? 'एप्लाई + कपी गर्नुहोस्'
                                : 'Apply & Copy'}
                          </button>

                          {!isAccepted && (
                            <button
                              type="button"
                              disabled={applyingIssueId === iss.id}
                              onClick={() => void handleApplyOnly(iss)}
                              className="px-2.5 py-1.5 text-xs font-semibold bg-[#1E3A5F] hover:bg-[#162C49] text-white rounded-md inline-flex items-center gap-1"
                            >
                              <Check className="w-3.5 h-3.5" />
                              {lang === 'ne' ? 'एप्लाई मात्र' : 'Apply'}
                            </button>
                          )}

                          {fixText && (
                            <button
                              type="button"
                              onClick={() => void handleCopyText(`fix-${iss.id}`, fixText)}
                              className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 rounded-md inline-flex items-center gap-1"
                            >
                              {copiedId === `fix-${iss.id}` ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              {copiedId === `fix-${iss.id}`
                                ? lang === 'ne'
                                  ? 'कपी भयो'
                                  : 'Copied'
                                : lang === 'ne'
                                  ? 'कपी गर्नुहोस्'
                                  : 'Copy Fix'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Post-Drafting Callout Card to Open Full MS Docs Ditto Preview Mode */}
            <div className="bg-gradient-to-r from-slate-900 to-[#1E3A5F] text-white rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-xs">
              <div className="space-y-0.5">
                <div className="text-xs font-bold text-emerald-300">
                  {lang === 'ne'
                    ? 'ड्राफ्ट तयार भएपछि एक्ज्याक्ट MS Docs मा कस्तो देखिन्छ हेर्नुहोस्!'
                    : 'Ready to inspect your exact MS Docs final layout?'}
                </div>
                <p className="text-xs text-sky-100">
                  {lang === 'ne'
                    ? 'छुट्टै MS Docs प्रोफाइल फोल्डर, स्ट्रक्चर आउटलाइन, र डिट्टो A4 पेज प्रिभ्यू खोल्नुहोस्।'
                    : 'Opens the dedicated MS Docs Profile Folder, Structure Outline, and Ditto A4 Preview.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenDittoPreview(safeIdx)}
                className="px-4 py-2 text-xs font-bold bg-emerald-400 hover:bg-emerald-300 text-slate-950 rounded-lg inline-flex items-center gap-1.5 shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                {lang === 'ne' ? 'MS Docs डिट्टो प्रिभ्यू खोल्नुहोस्' : 'Open Ditto Preview'}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
