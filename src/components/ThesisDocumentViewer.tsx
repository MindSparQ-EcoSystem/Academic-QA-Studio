import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  Check,
  CheckCircle2,
  EyeOff,
  GitBranch,
  Ruler,
  Wrench,
  XCircle,
} from 'lucide-react';
import type {
  DocParagraphBlock,
  DocRun,
  DocumentBlock,
  PageLayoutMeta,
  ValidationIssue,
} from '../types';
import type { Lang } from '../shared/academicRules';

interface ThesisDocumentViewerProps {
  lang: Lang;
  blocks: DocumentBlock[];
  plainFallback: string;
  issues: ValidationIssue[];
  activeIssue: ValidationIssue | null;
  previewMode: 'annotated' | 'clean';
  showAllInlineFixes: boolean;
  strictTnr12: boolean;
  guidelineProfile: string;
  pageLayout?: PageLayoutMeta;
  onSelectIssue: (issue: ValidationIssue) => void;
  onQuickAccept: (issue: ValidationIssue) => void;
  onQuickIgnore: (issue: ValidationIssue) => void;
}

interface MatchRange {
  start: number;
  end: number;
  issue: ValidationIssue;
  issueNumber: number;
}

// Normalize curly quotes, dashes, non-breaking spaces, and repeated whitespace for robust matching
function normalizeWithIndexMap(raw: string): { norm: string; toRaw: number[] } {
  const chars: string[] = [];
  const toRaw: number[] = [];
  let prevWasSpace = false;

  for (let i = 0; i < raw.length; i++) {
    let ch = raw[i];
    if (ch === '\u2018' || ch === '\u2019' || ch === '\u02BC') ch = "'";
    else if (ch === '\u201C' || ch === '\u201D') ch = '"';
    else if (ch === '\u2013' || ch === '\u2014') ch = '-';
    else if (ch === '\u00A0' || ch === '\t' || ch === '\r' || ch === '\n') ch = ' ';

    if (ch === ' ') {
      if (prevWasSpace) continue;
      prevWasSpace = true;
    } else {
      prevWasSpace = false;
    }
    chars.push(ch.toLowerCase());
    toRaw.push(i);
  }

  return { norm: chars.join(''), toRaw };
}

function normalizeQuery(str: string): string {
  return str
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u00A0\s]+/g, ' ')
    .trim()
    .toLowerCase();
}

function findIssuesInText(
  fullText: string,
  issues: ValidationIssue[],
  issueNumberMap: Map<number, number>
): MatchRange[] {
  if (!fullText.trim() || issues.length === 0) return [];
  const { norm, toRaw } = normalizeWithIndexMap(fullText);
  const rawMatches: MatchRange[] = [];

  for (const issue of issues) {
    if (issue.decisionStatus === 'ignored' || issue.decisionStatus === 'rejected') {
      continue;
    }
    const candidates = [issue.originalText, issue.locationSnippet]
      .map((s) => (s || '').trim())
      .filter((s) => s.length >= 4);

    let foundStart = -1;
    let foundEnd = -1;

    for (const cand of candidates) {
      const nCand = normalizeQuery(cand);
      if (nCand.length < 4) continue;

      let nIdx = norm.indexOf(nCand);
      let matchLen = nCand.length;

      // Fallback: if AI quoted slightly longer than one sentence/paragraph, try first 7 words
      if (nIdx === -1 && nCand.split(' ').length >= 6) {
        const prefixPhrase = nCand.split(' ').slice(0, 7).join(' ');
        if (prefixPhrase.length >= 16) {
          nIdx = norm.indexOf(prefixPhrase);
          matchLen = prefixPhrase.length;
        }
      }

      // Fallback 2: try middle/last 6 words if opening differed slightly
      if (nIdx === -1 && nCand.split(' ').length >= 7) {
        const suffixPhrase = nCand.split(' ').slice(-6).join(' ');
        if (suffixPhrase.length >= 16) {
          nIdx = norm.indexOf(suffixPhrase);
          matchLen = suffixPhrase.length;
        }
      }

      if (nIdx !== -1) {
        const startRaw = toRaw[nIdx] ?? 0;
        const endNormIdx = Math.min(toRaw.length - 1, nIdx + matchLen - 1);
        const endRaw = Math.min(fullText.length, (toRaw[endNormIdx] ?? startRaw) + 1);
        foundStart = startRaw;
        foundEnd = endRaw;
        break;
      }
    }

    if (foundStart >= 0 && foundEnd > foundStart) {
      rawMatches.push({
        start: foundStart,
        end: foundEnd,
        issue,
        issueNumber: issueNumberMap.get(issue.id) || 1,
      });
    }
  }

  // Sort by position and avoid overlapping spans
  rawMatches.sort((a, b) => a.start - b.start || b.end - a.end);
  const nonOverlapping: MatchRange[] = [];
  let lastEnd = 0;
  for (const m of rawMatches) {
    if (m.start >= lastEnd) {
      nonOverlapping.push(m);
      lastEnd = m.end;
    }
  }
  return nonOverlapping;
}

function renderStyledRunText(
  text: string,
  run: DocRun,
  key: string,
  strictTnr12: boolean
): React.ReactNode {
  let node: React.ReactNode = text;
  if (run.superscript) node = <sup>{node}</sup>;
  if (run.subscript) node = <sub>{node}</sub>;
  if (run.underline) node = <u>{node}</u>;
  if (run.italic) node = <em>{node}</em>;
  if (run.bold) node = <strong>{node}</strong>;

  const style: React.CSSProperties = {};
  if (!strictTnr12) {
    if (run.fontFamily) {
      style.fontFamily = `"${run.fontFamily}", "Times New Roman", Times, serif`;
    }
    if (run.fontSizePt && Math.abs(run.fontSizePt - 12) >= 0.5) {
      style.fontSize = `${Math.max(8, Math.min(22, run.fontSizePt))}pt`;
    }
  }

  return (
    <span key={key} style={style}>
      {node}
    </span>
  );
}

const MARK_STYLES: Record<string, string> = {
  critical: 'bg-red-200/80 border-b-2 border-red-600 text-slate-950',
  major: 'bg-amber-200/85 border-b-2 border-amber-600 text-slate-950',
  minor: 'bg-sky-200/75 border-b-2 border-sky-600 text-slate-950',
  suggestion: 'bg-slate-200/90 border-b-2 border-slate-500 text-slate-950',
  accepted: 'bg-emerald-100/90 border-b-2 border-emerald-600 text-emerald-950',
};

const BADGE_STYLES: Record<string, string> = {
  critical: 'bg-red-600 text-white',
  major: 'bg-amber-600 text-white',
  minor: 'bg-sky-600 text-white',
  suggestion: 'bg-slate-600 text-white',
  accepted: 'bg-emerald-700 text-white',
};

export const ThesisDocumentViewer: React.FC<ThesisDocumentViewerProps> = ({
  lang,
  blocks,
  plainFallback,
  issues,
  activeIssue,
  previewMode,
  showAllInlineFixes,
  strictTnr12,
  guidelineProfile,
  pageLayout,
  onSelectIssue,
  onQuickAccept,
  onQuickIgnore,
}) => {
  const highlightRefs = useRef<Map<number, HTMLElement>>(new Map());
  const [paperSize, setPaperSize] = useState<'a4' | 'letter'>('a4');
  const [zoomPct, setZoomPct] = useState<number>(100);
  const [blockScales, setBlockScales] = useState<Record<string, number>>({});

  const adjustBlockScale = (id: string, delta: number, min = 70, max = 140) => {
    setBlockScales((prev) => ({
      ...prev,
      [id]: Math.max(min, Math.min(max, (prev[id] ?? 100) + delta)),
    }));
  };

  const issueNumberMap = useMemo(() => {
    const map = new Map<number, number>();
    issues.forEach((iss, i) => map.set(iss.id, i + 1));
    return map;
  }, [issues]);

  // Build fallback blocks if legacy project lacks rich blocks
  const effectiveBlocks: DocumentBlock[] = useMemo(() => {
    if (blocks && blocks.length > 0) return blocks;
    return plainFallback.split(/\r?\n/).map((line, idx) => ({
      type: 'paragraph' as const,
      id: `fallback-${idx}`,
      runs: line.trim()
        ? [{ text: line, fontFamily: 'Times New Roman', fontSizePt: 12 }]
        : [],
      isSpacer: !line.trim(),
      lineHeight: 2.0,
    }));
  }, [blocks, plainFallback]);

  // Smoothly scroll to the active highlighted issue inside the document whenever selection changes
  useEffect(() => {
    if (!activeIssue) return;
    const el = highlightRefs.current.get(activeIssue.id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeIssue?.id]);

  // Track which issues matched in the document so unmatched structural/general issues still show cleanly
  const matchedIssueIds = new Set<number>();

  const renderInlineFixCallout = (issue: ValidationIssue, issueNumber: number) => {
    const isAccepted =
      issue.decisionStatus === 'accepted' || issue.decisionStatus === 'manual_edited';
    const explanation =
      lang === 'ne' && issue.problemExplanationNe
        ? issue.problemExplanationNe
        : issue.problemExplanation;
    const fixText =
      issue.decisionStatus === 'manual_edited' && issue.manualEditText.trim()
        ? issue.manualEditText.trim()
        : issue.suggestedFix;

    return (
      <div
        key={`callout-${issue.id}`}
        className={`my-2.5 rounded-md border p-3 font-sans text-xs shadow-xs ${
          isAccepted
            ? 'bg-emerald-50/90 border-emerald-300'
            : issue.severity === 'critical'
              ? 'bg-red-50/90 border-red-300'
              : issue.severity === 'major'
                ? 'bg-amber-50/90 border-amber-300'
                : 'bg-sky-50/90 border-sky-300'
        }`}
        style={{ lineHeight: 1.5 }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-black/10">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <span
              className={`inline-flex items-center justify-center px-1.5 py-0.5 text-[10px] font-mono rounded ${
                BADGE_STYLES[isAccepted ? 'accepted' : issue.severity] || BADGE_STYLES.major
              }`}
            >
              #{issueNumber}
            </span>
            <span>
              {issue.issueCode} · {issue.ruleTitle}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {!isAccepted && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onQuickAccept(issue);
                }}
                className="px-2 py-0.5 text-[11px] font-semibold bg-emerald-700 text-white rounded hover:bg-emerald-800 inline-flex items-center gap-1"
              >
                <Check className="w-3 h-3" />
                {lang === 'ne' ? 'स्वीकार (Accept)' : 'Accept Fix'}
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectIssue(issue);
              }}
              className="px-2 py-0.5 text-[11px] font-medium bg-white border border-slate-300 text-slate-700 rounded hover:bg-slate-50 inline-flex items-center gap-1"
            >
              <Wrench className="w-3 h-3" />
              {lang === 'ne' ? 'पूरा गाइड (Word/Docs/SPSS)' : 'Full Fix Guide'}
            </button>
            {!isAccepted && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onQuickIgnore(issue);
                }}
                className="p-1 text-slate-500 hover:text-slate-800"
                title="Ignore"
              >
                <EyeOff className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <p className="mt-1.5 text-slate-800 leading-relaxed">{explanation}</p>

        {fixText && (
          <div className="mt-2 p-2 bg-white/95 border border-slate-200 rounded">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-emerald-800 mb-0.5">
              {lang === 'ne'
                ? 'यसरी बनाऊ (Recommended Correction):'
                : 'Fix Like This (Replace With):'}
            </div>
            <div className="font-serif text-[12pt] text-slate-900 leading-snug">
              {fixText}
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderParagraphBlock = (p: DocParagraphBlock, inTable = false) => {
    if (p.isSpacer || p.runs.length === 0) {
      return (
        <div
          key={p.id}
          aria-hidden="true"
          style={{
            height: inTable ? '0.6em' : `${Math.max(1, p.lineHeight || 1.5)}em`,
          }}
        />
      );
    }

    const fullText = p.runs.map((r) => r.text).join('');
    const alignClass =
      p.align === 'center'
        ? 'text-center'
        : p.align === 'right'
          ? 'text-right'
          : p.align === 'justify'
            ? 'text-justify'
            : 'text-left';

    const paraStyle: React.CSSProperties = {
      lineHeight: strictTnr12 ? (inTable ? 1.35 : 2.0) : (p.lineHeight || (inTable ? 1.35 : 2.0)),
      marginTop: p.spaceBeforePt ? `${p.spaceBeforePt}pt` : undefined,
      marginBottom: p.spaceAfterPt ? `${p.spaceAfterPt}pt` : inTable ? '2pt' : '4pt',
      textIndent:
        !inTable && p.firstLineIndentIn && p.align !== 'center'
          ? `${p.firstLineIndentIn}in`
          : undefined,
      paddingLeft:
        !inTable && p.leftIndentIn ? `${Math.min(1.5, p.leftIndentIn)}in` : undefined,
    };

    // Clean Preview mode: swap accepted/manual-edited substrings while preserving bold/italic runs!
    if (previewMode === 'clean') {
      const displayRuns = p.runs.map((r) => ({ ...r }));
      for (const issue of issues) {
        if (
          (issue.decisionStatus === 'accepted' ||
            issue.decisionStatus === 'manual_edited') &&
          issue.originalText
        ) {
          const rep =
            issue.decisionStatus === 'manual_edited' && issue.manualEditText.trim()
              ? issue.manualEditText.trim()
              : issue.suggestedFix.trim();
          if (!rep) continue;
          for (let i = 0; i < displayRuns.length; i++) {
            if (displayRuns[i].text.includes(issue.originalText)) {
              displayRuns[i].text = displayRuns[i].text.replace(issue.originalText, rep);
              break;
            }
          }
        }
      }

      return (
        <p key={p.id} className={alignClass} style={paraStyle}>
          {p.listPrefix && <span className="mr-1.5">{p.listPrefix}</span>}
          {displayRuns.map((r, rIdx) =>
            renderStyledRunText(r.text, r, `${p.id}-c-${rIdx}`, strictTnr12)
          )}
        </p>
      );
    }

    // Annotated mode: find matches across the combined paragraph text while preserving EVERY run's bold/italic/underline!
    const matches = findIssuesInText(fullText, issues, issueNumberMap);
    for (const m of matches) matchedIssueIds.add(m.issue.id);

    if (matches.length === 0) {
      return (
        <p key={p.id} className={alignClass} style={paraStyle}>
          {p.listPrefix && <span className="mr-1.5">{p.listPrefix}</span>}
          {p.runs.map((r, rIdx) =>
            renderStyledRunText(r.text, r, `${p.id}-r-${rIdx}`, strictTnr12)
          )}
        </p>
      );
    }

    // Build character-level segments slicing runs cleanly across match boundaries
    const runSpans: { start: number; end: number; run: DocRun }[] = [];
    let offset = 0;
    for (const run of p.runs) {
      runSpans.push({ start: offset, end: offset + run.text.length, run });
      offset += run.text.length;
    }

    const renderRangePreservingRuns = (
      segStart: number,
      segEnd: number,
      prefixKey: string
    ): React.ReactNode[] => {
      const nodes: React.ReactNode[] = [];
      for (let i = 0; i < runSpans.length; i++) {
        const rs = runSpans[i];
        if (rs.end <= segStart || rs.start >= segEnd) continue;
        const sliceStart = Math.max(segStart, rs.start) - rs.start;
        const sliceEnd = Math.min(segEnd, rs.end) - rs.start;
        const sliceText = rs.run.text.slice(sliceStart, sliceEnd);
        if (sliceText) {
          nodes.push(
            renderStyledRunText(sliceText, rs.run, `${prefixKey}-${i}`, strictTnr12)
          );
        }
      }
      return nodes;
    };

    const renderedParts: React.ReactNode[] = [];
    let cursor = 0;

    for (const m of matches) {
      if (m.start > cursor) {
        renderedParts.push(
          <React.Fragment key={`${p.id}-plain-${cursor}`}>
            {renderRangePreservingRuns(cursor, m.start, `${p.id}-p-${cursor}`)}
          </React.Fragment>
        );
      }

      const isSelected = activeIssue?.id === m.issue.id;
      const isAccepted =
        m.issue.decisionStatus === 'accepted' ||
        m.issue.decisionStatus === 'manual_edited';
      const styleKey = isAccepted ? 'accepted' : m.issue.severity;

      renderedParts.push(
        <mark
          key={`${p.id}-mark-${m.issue.id}`}
          ref={(el) => {
            if (el) highlightRefs.current.set(m.issue.id, el);
          }}
          role="button"
          tabIndex={0}
          onClick={() => onSelectIssue(m.issue)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onSelectIssue(m.issue);
            }
          }}
          title={`#${m.issueNumber} ${m.issue.issueCode}: ${m.issue.problemExplanation}`}
          className={`inline cursor-pointer rounded-xs px-0.5 transition-all ${
            MARK_STYLES[styleKey] || MARK_STYLES.major
          } ${isSelected ? 'ring-2 ring-[#1E3A5F] ring-offset-1' : ''}`}
        >
          {renderRangePreservingRuns(m.start, m.end, `${p.id}-m-${m.issue.id}`)}
          <sup
            className={`ml-0.5 inline-flex items-center px-1 py-0 text-[9px] font-sans font-bold rounded-xs align-super select-none ${
              BADGE_STYLES[styleKey] || BADGE_STYLES.major
            }`}
          >
            {m.issueNumber}
          </sup>
        </mark>
      );
      cursor = m.end;
    }

    if (cursor < fullText.length) {
      renderedParts.push(
        <React.Fragment key={`${p.id}-tail-${cursor}`}>
          {renderRangePreservingRuns(cursor, fullText.length, `${p.id}-t-${cursor}`)}
        </React.Fragment>
      );
    }

    // Show inline fix callout directly beneath this paragraph if active OR "Show All Inline Fixes" is enabled
    const calloutMatches = showAllInlineFixes
      ? matches
      : matches.filter((m) => activeIssue?.id === m.issue.id);

    return (
      <div key={p.id}>
        <p className={alignClass} style={paraStyle}>
          {p.listPrefix && <span className="mr-1.5">{p.listPrefix}</span>}
          {renderedParts}
        </p>
        {!inTable &&
          calloutMatches.map((m) => renderInlineFixCallout(m.issue, m.issueNumber))}
      </div>
    );
  };

  // Render full document blocks first so matchedIssueIds populates accurately
  const renderedBlocks = effectiveBlocks.map((block) => {
    if (block.type === 'paragraph') {
      return renderParagraphBlock(block, false);
    }

    if (block.type === 'pageBreak') {
      return (
        <div
          key={block.id}
          className="my-6 flex items-center gap-3 font-sans text-[10px] uppercase tracking-widest text-slate-400 select-none"
        >
          <div className="flex-1 border-t border-dashed border-slate-300" />
          <span>Page Break</span>
          <div className="flex-1 border-t border-dashed border-slate-300" />
        </div>
      );
    }

    if (block.type === 'table') {
      const tableMatchedIssues: { issue: ValidationIssue; num: number }[] = [];
      const tblScale = blockScales[block.id] ?? 100;
      return (
        <div key={block.id} className="my-4 overflow-x-auto group">
          <div className="flex items-center justify-end gap-1 mb-1 font-sans text-[10px] text-slate-500">
            <span>{lang === 'ne' ? 'टेबल साइज:' : 'Table Size:'}</span>
            <button
              type="button"
              onClick={() => adjustBlockScale(block.id, -10)}
              className="px-1.5 py-0.5 bg-slate-100 hover:bg-slate-200 rounded border border-slate-300 font-bold"
            >
              −
            </button>
            <span className="font-mono w-8 text-center">{tblScale}%</span>
            <button
              type="button"
              onClick={() => adjustBlockScale(block.id, 10)}
              className="px-1.5 py-0.5 bg-slate-100 hover:bg-slate-200 rounded border border-slate-300 font-bold"
            >
              +
            </button>
          </div>
          <table
            className="w-full border-collapse border-t-2 border-b-2 border-slate-900 thesis-paper-tnr"
            style={{ fontSize: `${(12 * tblScale) / 100}pt` }}
          >
            <tbody>
              {block.rows.map((row, rIdx) => (
                <tr
                  key={`${block.id}-r-${rIdx}`}
                  className={
                    rIdx === 0
                      ? 'border-b border-slate-800 bg-slate-50/50'
                      : 'border-b border-slate-200/70'
                  }
                >
                  {row.map((cell, cIdx) => {
                    const CellTag = cell.isHeader ? 'th' : 'td';
                    let hasStatFlag = false;
                    if (previewMode === 'annotated') {
                      for (const cp of cell.paragraphs) {
                        const cellText = cp.runs.map((r) => r.text).join('').trim();
                        if (/^(0?\.000|p\s*=\s*0?\.000)$/i.test(cellText)) {
                          hasStatFlag = true;
                        }
                        const ms = findIssuesInText(cellText, issues, issueNumberMap);
                        for (const m of ms) {
                          if (!tableMatchedIssues.some((x) => x.issue.id === m.issue.id)) {
                            tableMatchedIssues.push({ issue: m.issue, num: m.issueNumber });
                          }
                        }
                      }
                    }
                    return (
                      <CellTag
                        key={`${block.id}-c-${rIdx}-${cIdx}`}
                        colSpan={cell.colSpan}
                        className={`px-2.5 py-1.5 text-left align-top font-normal ${
                          hasStatFlag ? 'bg-amber-100/90 ring-1 ring-inset ring-amber-400' : ''
                        }`}
                        title={
                          hasStatFlag
                            ? 'APA 7: Replace p = .000 with p < .001'
                            : undefined
                        }
                      >
                        {cell.paragraphs.map((cp) => renderParagraphBlock(cp, true))}
                      </CellTag>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          {previewMode === 'annotated' &&
            tableMatchedIssues
              .filter(
                (tm) => showAllInlineFixes || activeIssue?.id === tm.issue.id
              )
              .map((tm) => renderInlineFixCallout(tm.issue, tm.num))}
        </div>
      );
    }

    if (block.type === 'image') {
      const imgScale = blockScales[block.id] ?? 100;
      const alignWrap =
        block.align === 'left'
          ? 'justify-start'
          : block.align === 'right'
            ? 'justify-end'
            : 'justify-center';
      return (
        <figure key={block.id} className={`my-5 flex flex-col items-center ${alignWrap}`}>
          <div className="flex items-center justify-end gap-1 mb-1 w-full font-sans text-[10px] text-slate-500">
            <span>{lang === 'ne' ? 'चार्ट/फिगर साइज:' : 'Figure Size:'}</span>
            <button
              type="button"
              onClick={() => adjustBlockScale(block.id, -15, 45, 150)}
              className="px-1.5 py-0.5 bg-slate-100 hover:bg-slate-200 rounded border border-slate-300 font-bold"
            >
              −
            </button>
            <span className="font-mono w-8 text-center">{imgScale}%</span>
            <button
              type="button"
              onClick={() => adjustBlockScale(block.id, 15, 45, 150)}
              className="px-1.5 py-0.5 bg-slate-100 hover:bg-slate-200 rounded border border-slate-300 font-bold"
            >
              +
            </button>
          </div>
          <img
            src={block.dataUrl}
            alt={block.alt || 'Embedded thesis figure / flowchart'}
            style={{
              maxWidth: '100%',
              width: block.widthPx
                ? `${Math.round((block.widthPx * imgScale) / 100)}px`
                : `${imgScale}%`,
            }}
            className="border border-slate-200 bg-white p-1 transition-all"
          />
          {block.alt && (
            <figcaption className="mt-1.5 text-[11pt] italic text-slate-600 thesis-paper-tnr">
              {block.alt}
            </figcaption>
          )}
        </figure>
      );
    }

    if (block.type === 'flowchart') {
      const fcScale = blockScales[block.id] ?? 100;
      return (
        <figure
          key={block.id}
          className="my-5 p-4 border border-slate-300 bg-slate-50/40 rounded"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 font-sans text-[11px] font-semibold text-slate-600 mb-3">
            <div className="flex items-center gap-1.5">
              <GitBranch className="w-3.5 h-3.5 text-[#1E3A5F]" />
              <span>{block.title || 'Flowchart / Conceptual Diagram (Preserved)'}</span>
            </div>
            <div className="flex items-center gap-1 text-[10px] font-normal">
              <button
                type="button"
                onClick={() => adjustBlockScale(block.id, -10)}
                className="px-1.5 py-0.5 bg-white hover:bg-slate-100 rounded border border-slate-300 font-bold"
              >
                −
              </button>
              <span className="font-mono w-8 text-center">{fcScale}%</span>
              <button
                type="button"
                onClick={() => adjustBlockScale(block.id, 10)}
                className="px-1.5 py-0.5 bg-white hover:bg-slate-100 rounded border border-slate-300 font-bold"
              >
                +
              </button>
            </div>
          </div>
          <div
            className="flex flex-wrap items-center justify-center gap-2 transition-all"
            style={{ fontSize: `${(11 * fcScale) / 100}pt` }}
          >
            {block.nodes.map((nodeLabel, nIdx) => (
              <React.Fragment key={`${block.id}-n-${nIdx}`}>
                <div className="px-3.5 py-2 bg-white border border-slate-700 text-center thesis-paper-tnr font-medium text-slate-900 min-w-[120px]">
                  {nodeLabel}
                </div>
                {nIdx < block.nodes.length - 1 && (
                  <ArrowDown className="w-4 h-4 text-slate-600 sm:-rotate-90 shrink-0" />
                )}
              </React.Fragment>
            ))}
          </div>
        </figure>
      );
    }

    return null;
  });

  // Document-level / structural findings whose text didn't match an inline span (e.g. missing Declaration page or SPSS dataset mismatch)
  const documentLevelIssues =
    previewMode === 'annotated'
      ? issues.filter(
          (i) =>
            !matchedIssueIds.has(i.id) &&
            i.decisionStatus !== 'ignored' &&
            i.decisionStatus !== 'rejected'
        )
      : [];

  // Compute Visual Margin Audit Status (matching Lincoln University 1.5" Left / 1.0" T/R/B or APA 7 1.0" All Sides)
  const expectedLeft = guidelineProfile === 'lincoln_apa7' ? 1.5 : 1.0;
  const topIn = pageLayout?.topMarginIn ?? 1.0;
  const bottomIn = pageLayout?.bottomMarginIn ?? 1.0;
  const leftIn = pageLayout?.leftMarginIn ?? expectedLeft;
  const rightIn = pageLayout?.rightMarginIn ?? 1.0;
  const lineSp = pageLayout?.dominantLineSpacing ?? 1.5;

  const topOk = Math.abs(topIn - 1.0) < 0.08;
  const bottomOk = Math.abs(bottomIn - 1.0) < 0.08;
  const leftOk = Math.abs(leftIn - expectedLeft) < 0.08;
  const rightOk = Math.abs(rightIn - 1.0) < 0.08;
  const spacingOk = lineSp >= 1.45;

  // Exact MS Word / Google Docs Print Layout physical pixel dimensions at standard 96 DPI:
  // A4: 210mm x 297mm = 8.27in x 11.69in = 794px x 1123px
  // US Letter: 8.5in x 11.0in = 215.9mm x 279.4mm = 816px x 1056px
  const PX_PER_INCH = 96;
  const paperWidthIn = paperSize === 'a4' ? 8.27 : 8.5;
  const paperWidthPx = paperSize === 'a4' ? 794 : 816;
  const paperHeightPx = paperSize === 'a4' ? 1123 : 1056;

  // True physical margins in pixels (1.0in = 96px, 1.5in = 144px)
  const topPx = Math.round(topIn * PX_PER_INCH);
  const bottomPx = Math.round(bottomIn * PX_PER_INCH);
  const leftPx = Math.round(leftIn * PX_PER_INCH);
  const rightPx = Math.round(rightIn * PX_PER_INCH);
  const printableWidthIn = Math.max(1, paperWidthIn - leftIn - rightIn);

  // Build authentic quarter-inch ruler tick marks across the exact paper width
  const quarterInchCount = Math.floor(paperWidthIn * 4);
  const rulerTicks = Array.from({ length: quarterInchCount + 1 }, (_, qIdx) => {
    const inchPos = qIdx / 4;
    const xPx = inchPos * PX_PER_INCH;
    const isWholeInch = qIdx % 4 === 0;
    const isHalfInch = qIdx % 2 === 0 && !isWholeInch;
    return { qIdx, inchPos, xPx, isWholeInch, isHalfInch };
  });

  const zoomFactor = zoomPct / 100;

  return (
    <div className="bg-[#E8EAED] flex flex-col h-full">
      {/* Sticky MS Word / Google Docs Print Layout Control & Margin Audit Bar */}
      <div className="bg-[#F8F9FA] border-b border-slate-300 px-3 py-2 space-y-2 shrink-0 font-sans">
        {/* Row 1: Exact Paper Size & Zoom Controls (MS Word / Google Docs Parity) */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
              <Ruler className="w-3.5 h-3.5 text-[#1E3A5F]" />
              <span>
                {lang === 'ne'
                  ? 'MS Word / Google Docs एक्ज्याक्ट प्रिन्ट साइज:'
                  : 'MS Word / Google Docs Exact Print Scale:'}
              </span>
            </span>
            <div className="inline-flex items-center p-0.5 bg-slate-200/80 rounded-md">
              <button
                type="button"
                onClick={() => setPaperSize('a4')}
                className={`px-2 py-0.5 text-[11px] font-semibold rounded transition-colors ${
                  paperSize === 'a4'
                    ? 'bg-white text-[#1E3A5F] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                A4 (210×297 mm · 794px)
              </button>
              <button
                type="button"
                onClick={() => setPaperSize('letter')}
                className={`px-2 py-0.5 text-[11px] font-semibold rounded transition-colors ${
                  paperSize === 'letter'
                    ? 'bg-white text-[#1E3A5F] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Letter (8.5×11&quot; · 816px)
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-medium text-slate-600">
              {lang === 'ne' ? 'जूम (Zoom):' : 'Zoom:'}
            </span>
            <div className="inline-flex items-center p-0.5 bg-slate-200/80 rounded-md">
              {[90, 100, 110, 125].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => setZoomPct(pct)}
                  className={`px-2 py-0.5 text-[11px] font-mono font-semibold rounded transition-colors ${
                    zoomPct === pct
                      ? 'bg-[#1E3A5F] text-white shadow-xs'
                      : 'text-slate-700 hover:text-slate-900'
                  }`}
                >
                  {pct === 100 ? '100% (1:1)' : `${pct}%`}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Row 2: All 4 Physical Margins + Line Spacing + Font Audit Badges (No side squeezing!) */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-medium ${
              leftOk
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                : 'bg-red-50 border-red-300 text-red-900'
            }`}
          >
            {leftOk ? (
              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
            ) : (
              <XCircle className="w-3 h-3 text-red-600" />
            )}
            Left: {leftIn.toFixed(1)}&quot;
            {guidelineProfile === 'lincoln_apa7' ? ' (Binding)' : ''}
            {!leftOk && ` → ${expectedLeft.toFixed(1)}"`}
          </span>

          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-medium ${
              rightOk
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                : 'bg-red-50 border-red-300 text-red-900'
            }`}
          >
            {rightOk ? (
              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
            ) : (
              <XCircle className="w-3 h-3 text-red-600" />
            )}
            Right: {rightIn.toFixed(1)}&quot;{!rightOk && ' → 1.0"'}
          </span>

          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-medium ${
              topOk
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                : 'bg-red-50 border-red-300 text-red-900'
            }`}
          >
            {topOk ? (
              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
            ) : (
              <XCircle className="w-3 h-3 text-red-600" />
            )}
            Top: {topIn.toFixed(1)}&quot;{!topOk && ' → 1.0"'}
          </span>

          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-medium ${
              bottomOk
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                : 'bg-red-50 border-red-300 text-red-900'
            }`}
          >
            {bottomOk ? (
              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
            ) : (
              <XCircle className="w-3 h-3 text-red-600" />
            )}
            Bottom: {bottomIn.toFixed(1)}&quot;{!bottomOk && ' → 1.0"'}
          </span>

          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-medium ${
              spacingOk
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                : 'bg-red-50 border-red-300 text-red-900'
            }`}
          >
            {spacingOk ? (
              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
            ) : (
              <XCircle className="w-3 h-3 text-red-600" />
            )}
            Spacing: {lineSp}
            {!spacingOk && ' → 1.5/2.0'}
          </span>

          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border bg-white border-slate-300 text-slate-800 font-medium">
            {strictTnr12
              ? 'Times New Roman · 12pt (16px)'
              : `${pageLayout?.dominantFont || 'Times New Roman'} · ${pageLayout?.dominantFontSizePt || 12}pt`}
          </span>

          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border bg-white border-slate-300 text-slate-600 font-mono">
            Text Width: {printableWidthIn.toFixed(2)}&quot;
          </span>
        </div>
      </div>

      {/* Authentic MS Word / Google Docs Print Layout Desk Canvas (Never squeezes the 794px A4 sheet!) */}
      <div className="flex-1 overflow-auto p-4 sm:p-6">
        <div
          className="mx-auto flex flex-col items-center"
          style={{
            width: `${paperWidthPx}px`,
            minWidth: `${paperWidthPx}px`,
            ...(zoomPct !== 100 ? ({ zoom: zoomFactor } as React.CSSProperties) : {}),
          }}
        >
          {/* Authentic MS Word / Google Docs Horizontal Inch Ruler (Exact 1:1 Paper Width) */}
          <div
            aria-hidden="true"
            className="relative h-6 bg-white border border-slate-300 border-b-slate-400 shadow-xs mb-2.5 select-none overflow-hidden shrink-0"
            style={{ width: `${paperWidthPx}px` }}
          >
            {/* Shaded Left Margin Zone */}
            <div
              className={`absolute top-0 bottom-0 left-0 ${
                leftOk ? 'bg-[#DADCE0]' : 'bg-red-200/80'
              }`}
              style={{ width: `${leftPx}px` }}
            />
            {/* Shaded Right Margin Zone */}
            <div
              className={`absolute top-0 bottom-0 right-0 ${
                rightOk ? 'bg-[#DADCE0]' : 'bg-red-200/80'
              }`}
              style={{ width: `${rightPx}px` }}
            />

            {/* Quarter-Inch, Half-Inch, and Whole-Inch Ticks + Inch Labels */}
            {rulerTicks.map((tick) => {
              if (tick.xPx > paperWidthPx - 2) return null;
              return (
                <div
                  key={tick.qIdx}
                  className="absolute bottom-0 flex flex-col items-center"
                  style={{ left: `${tick.xPx}px` }}
                >
                  {tick.isWholeInch && tick.inchPos > 0 && tick.inchPos < paperWidthIn - 0.15 && (
                    <span className="text-[9px] font-sans font-medium text-slate-600 leading-none mb-0.5 -translate-x-1/2">
                      {tick.inchPos}
                    </span>
                  )}
                  <div
                    className={`w-px bg-slate-500 ${
                      tick.isWholeInch ? 'h-2.5' : tick.isHalfInch ? 'h-2' : 'h-1'
                    }`}
                  />
                </div>
              );
            })}

            {/* MS Word / Google Docs Blue Left Margin & First-Line Indent Marker */}
            <div
              className="absolute top-0.5 -translate-x-1/2 flex flex-col items-center"
              style={{ left: `${leftPx}px` }}
              title={`Left Margin: ${leftIn.toFixed(2)}"`}
            >
              <div className="w-2.5 h-1 bg-[#1A73E8] rounded-xs" />
              <div
                className="w-0 h-0 mt-0.5"
                style={{
                  borderLeft: '4px solid transparent',
                  borderRight: '4px solid transparent',
                  borderTop: '5px solid #1A73E8',
                }}
              />
            </div>

            {/* MS Word / Google Docs Blue Right Margin Marker */}
            <div
              className="absolute top-2 -translate-x-1/2"
              style={{ left: `${paperWidthPx - rightPx}px` }}
              title={`Right Margin: ${rightIn.toFixed(2)}"`}
            >
              <div
                className="w-0 h-0"
                style={{
                  borderLeft: '4px solid transparent',
                  borderRight: '4px solid transparent',
                  borderTop: '5px solid #1A73E8',
                }}
              />
            </div>
          </div>

          {/* Exact 1:1 MS Word / Google Docs Paper Sheet (A4: 794×1123px | Letter: 816×1056px) */}
          <article
            className="bg-white border border-slate-300 shadow-[0_2px_10px_rgba(15,23,42,0.14)] thesis-paper-tnr relative shrink-0 box-border"
            style={{
              width: `${paperWidthPx}px`,
              minWidth: `${paperWidthPx}px`,
              minHeight: `${paperHeightPx}px`,
              paddingTop: `${topPx}px`,
              paddingBottom: `${bottomPx}px`,
              paddingLeft: `${leftPx}px`,
              paddingRight: `${rightPx}px`,
            }}
          >
            {/* Exact Left Margin Vertical Guide (Green subtle if valid, Red dashed if wrong) */}
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute top-0 bottom-0 border-r border-dashed ${
                leftOk ? 'border-slate-200/80' : 'border-red-400'
              }`}
              style={{ left: `${leftPx}px` }}
            />

            {/* Exact Right Margin Vertical Guide */}
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute top-0 bottom-0 border-l border-dashed ${
                rightOk ? 'border-slate-200/80' : 'border-red-400'
              }`}
              style={{ right: `${rightPx}px` }}
            />

            {/* Exact Top Margin Horizontal Guide */}
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute left-0 right-0 border-b border-dashed ${
                topOk ? 'border-slate-200/70' : 'border-red-400'
              }`}
              style={{ top: `${topPx}px` }}
            />

            {/* Subtle Margin Corner Crop Marks (Just like MS Word Text Boundaries) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute font-sans text-[9px] text-slate-400 select-none"
              style={{ top: '10px', left: `${leftPx + 4}px` }}
            >
              {paperSize === 'a4' ? 'A4 · 210 × 297 mm (8.27" × 11.69")' : 'US Letter · 8.5" × 11.0"'} · 100% Print Layout
            </div>

            {renderedBlocks}

            {/* Unanchored Document-Level / Missing Section Findings Banner at Bottom of Manuscript */}
            {documentLevelIssues.length > 0 && (
              <div className="mt-8 pt-5 border-t-2 border-dashed border-slate-300 font-sans space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                  <AlertCircle className="w-4 h-4 text-amber-600" />
                  <span>
                    {lang === 'ne'
                      ? `डकुमेन्ट-स्तर र संरचनात्मक सुझावहरू (${documentLevelIssues.length})`
                      : `Document-Level, Structural & Dataset Findings (${documentLevelIssues.length})`}
                  </span>
                </div>
                {documentLevelIssues.map((iss) =>
                  renderInlineFixCallout(iss, issueNumberMap.get(iss.id) || 1)
                )}
              </div>
            )}
          </article>

          {/* Footer Paper Specification Readout */}
          <div className="mt-3 text-[11px] font-sans text-slate-600 flex flex-wrap items-center justify-center gap-3">
            <span>
              {paperSize === 'a4'
                ? 'Page Size: A4 (210mm × 297mm / 794px × 1123px at 96 DPI)'
                : 'Page Size: US Letter (8.5in × 11in / 816px × 1056px at 96 DPI)'}
            </span>
            <span>·</span>
            <span>
              Margins: L {leftIn.toFixed(1)}&quot; / R {rightIn.toFixed(1)}&quot; / T {topIn.toFixed(1)}&quot; / B {bottomIn.toFixed(1)}&quot;
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
