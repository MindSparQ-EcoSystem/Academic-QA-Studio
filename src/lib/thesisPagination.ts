import type { DocParagraphBlock, DocumentBlock, ValidationIssue } from '../types';

export interface PaginatedThesisPage {
  pageIndex: number; // 1-based physical page number
  printedLabel: string; // Cover, i, ii, 1, 2, 3...
  isFrontMatter: boolean;
  isChapterOneStart: boolean;
  chapterLabel: string;
  sectionTitle: string;
  blocks: DocumentBlock[];
  wordCount: number;
  pageText: string;
  issues: ValidationIssue[];
}

export interface DocumentOutlineNode {
  id: string;
  title: string;
  level: 1 | 2 | 3;
  pageIndex: number;
  kind: 'chapter' | 'heading' | 'table' | 'figure' | 'flowchart';
}

export interface Apa7PolishGrade {
  letterGrade: string;
  score: number;
  checks: {
    id: string;
    labelEn: string;
    labelNe: string;
    passed: boolean;
    detailEn: string;
    detailNe: string;
  }[];
}

function toRoman(num: number): string {
  const map: [number, string][] = [
    [100, 'c'],
    [90, 'xc'],
    [50, 'l'],
    [40, 'xl'],
    [10, 'x'],
    [9, 'ix'],
    [5, 'v'],
    [4, 'iv'],
    [1, 'i'],
  ];
  let n = Math.max(1, num);
  let out = '';
  for (const [val, sym] of map) {
    while (n >= val) {
      out += sym;
      n -= val;
    }
  }
  return out;
}

export function getBlockPlainText(block: DocumentBlock): string {
  if (block.type === 'paragraph') {
    return block.runs.map((r) => r.text).join('').trim();
  }
  if (block.type === 'table') {
    return block.rows
      .map((row) =>
        row
          .map((c) => c.paragraphs.map((p) => p.runs.map((r) => r.text).join('')).join(' ').trim())
          .join(' ')
      )
      .join('\n')
      .trim();
  }
  if (block.type === 'flowchart') {
    return `${block.title || ''} ${block.nodes.join(' -> ')}`.trim();
  }
  if (block.type === 'image') {
    return block.alt || '';
  }
  return '';
}

function isChapterHeading(text: string, block?: DocParagraphBlock): boolean {
  const clean = text.trim();
  if (!clean || clean.length > 130) return false;
  if (/^(chapter\s+[0-9ivx]+|abstract|acknowledg|declaration|table of contents|list of tables|list of figures|references|bibliography|appendix)/i.test(clean)) {
    return true;
  }
  if (block?.headingLevel === 1) return true;
  return false;
}

function isChapterOneHeading(text: string): boolean {
  const clean = text.trim();
  return /^(chapter\s*(1|i|one)\b|1\.?\s+introduction\b)/i.test(clean);
}

function isSubHeading(text: string, block?: DocParagraphBlock): boolean {
  const clean = text.trim();
  if (!clean || clean.length > 120) return false;
  if (block?.headingLevel === 2 || block?.headingLevel === 3) return true;
  if (/^\d+\.\d+(\.\d+)?\s+\S+/.test(clean)) return true;
  return false;
}

function estimateBlockHeightPx(block: DocumentBlock): number {
  if (block.type === 'pageBreak') return 9999;
  if (block.type === 'image') return 260;
  if (block.type === 'flowchart') return 180;
  if (block.type === 'table') {
    return Math.min(540, 46 + block.rows.length * 34);
  }
  if (block.type === 'paragraph') {
    if (block.isSpacer || block.runs.length === 0) return 22;
    const text = getBlockPlainText(block);
    // Approximate MS Word A4 line wrapping at Times New Roman 12pt (~82 chars per 5.77in printable line)
    const lines = Math.max(1, Math.ceil(text.length / 78));
    const lineH = (block.lineHeight || 1.5) * 16;
    const extraHeading = block.headingLevel ? 14 : 8;
    return lines * lineH + extraHeading;
  }
  return 24;
}

function normalizeMatch(s: string): string {
  return s
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u00A0\s]+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Paginates DocumentBlock[] into true physical A4 MS Word pages (starting from Page 1 / Cover
 * through Chapter 1: Introduction to the end), maps issues to their exact page, and builds
 * an MS Word-style structural navigation outline.
 */
export function paginateThesisDocument(
  blocks: DocumentBlock[],
  plainFallback: string,
  issues: ValidationIssue[]
): {
  pages: PaginatedThesisPage[];
  outline: DocumentOutlineNode[];
  chapterOnePageIndex: number;
} {
  const effectiveBlocks: DocumentBlock[] =
    blocks && blocks.length > 0
      ? blocks
      : plainFallback.split(/\r?\n/).map((line, idx) => ({
          type: 'paragraph' as const,
          id: `fallback-${idx}`,
          runs: line.trim()
            ? [{ text: line, fontFamily: 'Times New Roman', fontSizePt: 12 }]
            : [],
          isSpacer: !line.trim(),
          lineHeight: 1.5,
        }));

  // Usable printable body height on A4 (1123px - 96px top - 96px bottom - ~40px header/footer = ~890px)
  const PAGE_HEIGHT_BUDGET = 880;

  const rawPages: DocumentBlock[][] = [];
  let current: DocumentBlock[] = [];
  let currentHeight = 0;

  for (let i = 0; i < effectiveBlocks.length; i++) {
    const blk = effectiveBlocks[i];
    if (blk.type === 'pageBreak') {
      if (current.length > 0) {
        rawPages.push(current);
        current = [];
        currentHeight = 0;
      }
      continue;
    }

    const txt = getBlockPlainText(blk);
    const startsNewMajorChapter =
      blk.type === 'paragraph' &&
      isChapterHeading(txt, blk) &&
      current.length > 0 &&
      currentHeight > 220;

    const estH = estimateBlockHeightPx(blk);
    if (startsNewMajorChapter || (current.length > 0 && currentHeight + estH > PAGE_HEIGHT_BUDGET)) {
      rawPages.push(current);
      current = [blk];
      currentHeight = estH;
    } else {
      current.push(blk);
      currentHeight += estH;
    }
  }
  if (current.length > 0) {
    rawPages.push(current);
  }
  if (rawPages.length === 0) {
    rawPages.push([]);
  }

  let foundChapterOne = false;
  let chapterOnePageIndex = 1;
  let arabicPageCounter = 0;
  let romanPageCounter = 0;
  let activeChapterLabel = 'Front Matter / Title Page';
  const outline: DocumentOutlineNode[] = [];
  let tableCounter = 0;
  let figureCounter = 0;

  const pages: PaginatedThesisPage[] = rawPages.map((pageBlocks, idx) => {
    const pageIndex = idx + 1;
    let isCh1StartHere = false;
    let sectionTitle = '';

    for (const b of pageBlocks) {
      if (b.type === 'paragraph') {
        const txt = getBlockPlainText(b);
        if (!txt) continue;

        if (!foundChapterOne && isChapterOneHeading(txt)) {
          foundChapterOne = true;
          isCh1StartHere = true;
          chapterOnePageIndex = pageIndex;
          activeChapterLabel = txt.slice(0, 65);
          sectionTitle = txt.slice(0, 80);
          outline.push({
            id: `out-${b.id}`,
            title: txt.slice(0, 75),
            level: 1,
            pageIndex,
            kind: 'chapter',
          });
        } else if (isChapterHeading(txt, b)) {
          activeChapterLabel = txt.slice(0, 65);
          if (!sectionTitle) sectionTitle = txt.slice(0, 80);
          outline.push({
            id: `out-${b.id}`,
            title: txt.slice(0, 75),
            level: 1,
            pageIndex,
            kind: 'chapter',
          });
        } else if (isSubHeading(txt, b)) {
          if (!sectionTitle) sectionTitle = txt.slice(0, 80);
          outline.push({
            id: `out-${b.id}`,
            title: txt.slice(0, 75),
            level: b.headingLevel === 3 ? 3 : 2,
            pageIndex,
            kind: 'heading',
          });
        }
      } else if (b.type === 'table') {
        tableCounter++;
        outline.push({
          id: `out-${b.id}`,
          title: `Table ${tableCounter}`,
          level: 2,
          pageIndex,
          kind: 'table',
        });
      } else if (b.type === 'image') {
        figureCounter++;
        outline.push({
          id: `out-${b.id}`,
          title: b.alt ? b.alt.slice(0, 50) : `Figure ${figureCounter}`,
          level: 2,
          pageIndex,
          kind: 'figure',
        });
      } else if (b.type === 'flowchart') {
        figureCounter++;
        outline.push({
          id: `out-${b.id}`,
          title: b.title ? b.title.slice(0, 50) : `Flowchart ${figureCounter}`,
          level: 2,
          pageIndex,
          kind: 'flowchart',
        });
      }
    }

    const pageText = pageBlocks.map((b) => getBlockPlainText(b)).filter(Boolean).join('\n');
    const wordCount = pageText.trim() ? pageText.trim().split(/\s+/).length : 0;

    let printedLabel = String(pageIndex);
    let isFrontMatter = false;
    if (foundChapterOne) {
      arabicPageCounter++;
      printedLabel = String(arabicPageCounter);
    } else if (pageIndex === 1) {
      isFrontMatter = true;
      printedLabel = 'Cover';
      if (!sectionTitle) sectionTitle = 'Title / Cover Page';
    } else {
      isFrontMatter = true;
      romanPageCounter++;
      printedLabel = toRoman(romanPageCounter);
    }

    if (!sectionTitle) {
      const firstLine = pageText.split('\n').find((l) => l.trim().length > 3) || '';
      sectionTitle = firstLine.slice(0, 65) || activeChapterLabel;
    }

    return {
      pageIndex,
      printedLabel,
      isFrontMatter,
      isChapterOneStart: isCh1StartHere,
      chapterLabel: activeChapterLabel,
      sectionTitle,
      blocks: pageBlocks,
      wordCount,
      pageText,
      issues: [],
    };
  });

  // Map every validation issue to its exact page (text match first, fallback to issue.pageNumber clamped)
  const activeIssues = issues.filter(
    (i) => i.decisionStatus !== 'ignored' && i.decisionStatus !== 'rejected'
  );

  for (const iss of activeIssues) {
    const candidates = [iss.originalText, iss.locationSnippet]
      .map((s) => normalizeMatch(s || ''))
      .filter((s) => s.length >= 6);

    let matchedPage: PaginatedThesisPage | undefined;
    for (const cand of candidates) {
      const probe = cand.length > 48 ? cand.slice(0, 48) : cand;
      matchedPage = pages.find((pg) => normalizeMatch(pg.pageText).includes(probe));
      if (matchedPage) break;
    }

    if (!matchedPage && iss.sectionName) {
      const normSec = normalizeMatch(iss.sectionName);
      if (normSec.length >= 4) {
        matchedPage = pages.find(
          (pg) =>
            normalizeMatch(pg.chapterLabel).includes(normSec) ||
            normalizeMatch(pg.sectionTitle).includes(normSec)
        );
      }
    }

    if (!matchedPage) {
      const clampedIdx = Math.max(0, Math.min(pages.length - 1, (iss.pageNumber || 1) - 1));
      matchedPage = pages[clampedIdx];
    }

    if (matchedPage && !matchedPage.issues.some((x) => x.id === iss.id)) {
      matchedPage.issues.push(iss);
    }
  }

  return { pages, outline, chapterOnePageIndex };
}

/**
 * Computes APA 7th Edition & Lincoln University "Polish-Ready Grade" checklist.
 */
export function computeApa7PolishGrade(params: {
  guidelineProfile: string;
  topIn: number;
  bottomIn: number;
  leftIn: number;
  rightIn: number;
  lineSpacing: number;
  strictTnr12: boolean;
  dominantFont?: string;
  dominantFontSizePt?: number;
  criticalCount: number;
  majorCount: number;
  approvedCount: number;
  totalIssues: number;
}): Apa7PolishGrade {
  const expectedLeft = params.guidelineProfile === 'lincoln_apa7' ? 1.5 : 1.0;
  const marginsOk =
    Math.abs(params.leftIn - expectedLeft) < 0.08 &&
    Math.abs(params.rightIn - 1.0) < 0.08 &&
    Math.abs(params.topIn - 1.0) < 0.08 &&
    Math.abs(params.bottomIn - 1.0) < 0.08;
  const fontOk =
    params.strictTnr12 ||
    ((params.dominantFont || 'Times New Roman').toLowerCase().includes('times') &&
      Math.abs((params.dominantFontSizePt || 12) - 12) < 0.5);
  const spacingOk = params.lineSpacing >= 1.45;
  const criticalFree = params.criticalCount === 0;
  const progressOk =
    params.totalIssues === 0 || params.approvedCount / Math.max(1, params.totalIssues) >= 0.7;

  const checks = [
    {
      id: 'font',
      labelEn: 'Times New Roman 12pt (Bold & Italic Preserved)',
      labelNe: 'Times New Roman 12pt (Bold र Italic सुरक्षित)',
      passed: fontOk,
      detailEn: fontOk ? 'Verified 12pt standard serif typography.' : 'Switch to strict Times New Roman 12pt.',
      detailNe: fontOk ? '१२pt स्ट्यान्डर्ड फन्ट मिलेको छ।' : 'Times New Roman 12pt सेट गर्नुहोस्।',
    },
    {
      id: 'margins',
      labelEn: `Page Margins (Left ${expectedLeft.toFixed(1)}", T/R/B 1.0")`,
      labelNe: `पेज मार्जिन (Left ${expectedLeft.toFixed(1)}", T/R/B 1.0")`,
      passed: marginsOk,
      detailEn: marginsOk
        ? 'All 4 physical margins match MS Word / APA 7 rules.'
        : `Current: L ${params.leftIn.toFixed(1)}", R ${params.rightIn.toFixed(1)}", T ${params.topIn.toFixed(1)}", B ${params.bottomIn.toFixed(1)}".`,
      detailNe: marginsOk
        ? 'चारैतिरको मार्जिन मापदण्डअनुसार मिलेको छ।'
        : `हाल: L ${params.leftIn.toFixed(1)}", R ${params.rightIn.toFixed(1)}", T ${params.topIn.toFixed(1)}", B ${params.bottomIn.toFixed(1)}"।`,
    },
    {
      id: 'spacing',
      labelEn: 'Line Spacing (1.5 or 2.0 Standard)',
      labelNe: 'लाइन स्पेसिङ (१.५ वा २.० मापदण्ड)',
      passed: spacingOk,
      detailEn: spacingOk ? `Active line spacing: ${params.lineSpacing}.` : `Too tight (${params.lineSpacing}) — set to 1.5 or 2.0.`,
      detailNe: spacingOk ? `लाइन स्पेसिङ ${params.lineSpacing} सही छ।` : `कम छ (${params.lineSpacing}) — १.५ वा २.० राख्नुहोस्।`,
    },
    {
      id: 'critical',
      labelEn: 'Zero Critical APA 7 / Statistical / Citation Errors',
      labelNe: 'कुनै गम्भीर (Critical) APA 7 / स्टाटिस्टिक्स त्रुटि नहुने',
      passed: criticalFree,
      detailEn: criticalFree
        ? 'No critical blockers remaining.'
        : `${params.criticalCount} critical issue(s) need Apply / Fix before final submission.`,
      detailNe: criticalFree
        ? 'कुनै Critical त्रुटि बाँकी छैन।'
        : `${params.criticalCount} वटा Critical त्रुटि सुधार गर्न बाँकी छ।`,
    },
    {
      id: 'polish',
      labelEn: 'Draft Polish & Approval Completion',
      labelNe: 'सुधार लागू (Apply) र ड्राफ्ट पूर्णता',
      passed: progressOk,
      detailEn: `${params.approvedCount} of ${params.totalIssues} review fixes applied.`,
      detailNe: `${params.totalIssues} मध्ये ${params.approvedCount} वटा सुधार लागू भइसके।`,
    },
  ];

  const baseScore = Math.round(
    (checks.filter((c) => c.passed).length / checks.length) * 100 -
      Math.min(18, params.majorCount * 2)
  );
  const score = Math.max(45, Math.min(100, baseScore));
  const letterGrade =
    score >= 92
      ? 'A (Submission Ready)'
      : score >= 82
        ? 'A- (Almost Ready)'
        : score >= 72
          ? 'B+ (Needs Polish)'
          : 'B (Fix Critical Marks)';

  return { letterGrade, score, checks };
}
