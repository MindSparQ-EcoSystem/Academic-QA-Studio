import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  FileCheck2,
  FolderOpen,
  GitBranch,
  Image as ImageIcon,
  Layers,
  ListTree,
  MessageSquare,
  MessageSquarePlus,
  Monitor,
  Plus,
  Printer,
  Replace,
  RotateCcw,
  Search,
  Table as TableIcon,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AuditSummary,
  DocumentBlock,
  DocumentVersion,
  ThesisProject,
  ValidationIssue,
} from '../types';
import type { Lang } from '../shared/academicRules';
import {
  computeApa7PolishGrade,
  paginateThesisDocument,
} from '../lib/thesisPagination';
import {
  blocksToEditableHtml,
  copyRichHtmlToClipboard,
  editableHtmlToBlocks,
} from '../lib/wordEditorCodec';
import {
  WordRibbon,
  type WordEditorConfig,
  type WordRibbonTab,
} from './WordRibbon';
import { WordContextMenu } from './WordContextMenu';

interface EditorComment {
  id: string;
  quote: string;
  text: string;
  author: string;
  createdAt: string;
  resolved: boolean;
}

interface MsDocsDittoPreviewModalProps {
  lang: Lang;
  project: ThesisProject;
  versions: DocumentVersion[];
  issues: ValidationIssue[];
  auditSummary: AuditSummary;
  initialPage?: number;
  onClose: () => void;
  onExportDocx: () => void;
  onRestoreVersion: (versionNumber: number) => void;
  onAcceptAndCopyIssue: (issue: ValidationIssue) => Promise<void>;
  onSaveEditorDraft: (
    blocks: DocumentBlock[],
    plainText: string,
    label?: string
  ) => Promise<boolean>;
}

const MARGIN_PRESETS_IN: Record<
  WordEditorConfig['marginPreset'],
  { top: number; bottom: number; left: number; right: number }
> = {
  lincoln: { top: 1.0, bottom: 1.0, left: 1.5, right: 1.0 },
  apa7: { top: 1.0, bottom: 1.0, left: 1.0, right: 1.0 },
  narrow: { top: 0.5, bottom: 0.5, left: 0.5, right: 0.5 },
  wide: { top: 1.0, bottom: 1.0, left: 2.0, right: 2.0 },
};

function escapeHtmlBasic(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const MsDocsDittoPreviewModal: React.FC<MsDocsDittoPreviewModalProps> = ({
  lang,
  project,
  versions,
  issues,
  auditSummary,
  initialPage = 1,
  onClose,
  onExportDocx,
  onRestoreVersion,
  onAcceptAndCopyIssue,
  onSaveEditorDraft,
}) => {
  const [activeTab, setActiveTab] = useState<WordRibbonTab>('Home');
  const [sidebarTab, setSidebarTab] = useState<'pages' | 'structure' | 'folder' | 'comments'>(
    'pages'
  );
  const [activePageIndex, setActivePageIndex] = useState<number>(initialPage);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showFindReplace, setShowFindReplace] = useState<boolean>(false);
  const [findText, setFindText] = useState<string>('');
  const [replaceText, setReplaceText] = useState<string>('');

  const [config, setConfig] = useState<WordEditorConfig>({
    fontFamily: 'Times New Roman',
    fontSizePt: 12,
    lineSpacing: auditSummary.pageLayout?.dominantLineSpacing || 1.5,
    paperSize: 'a4',
    orientation: 'portrait',
    marginPreset: project.guidelineProfile === 'lincoln_apa7' ? 'lincoln' : 'apa7',
    columns: 1,
    watermark: '',
    pageColor: '#FFFFFF',
    pageBorder: 'none',
    showRuler: true,
    showGridlines: false,
    showNavPane: true,
    showLineNumbers: false,
    showParagraphMarks: false,
    showComments: true,
    showAuditHighlights: false,
    trackChanges: false,
    readOnlyLock: false,
    viewLayout: 'print',
    focusMode: false,
    citationStyle: 'APA 7th',
    zoomPct: 100,
    autoSave: false,
    indentLeftIn: 0,
    spaceAfterPt: 6,
  });

  // Live editing state
  const editorRef = useRef<HTMLDivElement | null>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const hydratedVersionRef = useRef<string>('');
  const [dirty, setDirty] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [liveWordCount, setLiveWordCount] = useState<number>(project.wordCount || 0);
  const [copiedRich, setCopiedRich] = useState<boolean>(false);
  const [copiedIssueId, setCopiedIssueId] = useState<number | null>(null);
  const [speaking, setSpeaking] = useState<boolean>(false);
  const [toastMsg, setToastMsg] = useState<string>('');
  const [showApaDetails, setShowApaDetails] = useState<boolean>(false);

  // Context menu state
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);

  // Inline Citation modal state (zero window.prompt)
  const [showCitationModal, setShowCitationModal] = useState<boolean>(false);
  const [citeAuthor, setCiteAuthor] = useState<string>('');
  const [citeYear, setCiteYear] = useState<string>(String(new Date().getFullYear()));
  const [citePage, setCitePage] = useState<string>('');

  // Inline Comment modal state (zero window.prompt)
  const [showCommentModal, setShowCommentModal] = useState<boolean>(false);
  const [commentQuote, setCommentQuote] = useState<string>('');
  const [commentDraft, setCommentDraft] = useState<string>('');
  const [comments, setComments] = useState<EditorComment[]>([]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(''), 2800);
    return () => clearTimeout(t);
  }, [toastMsg]);

  const updateConfig = useCallback((patch: Partial<WordEditorConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  // Paginated reference metadata (for Pages tab, Structure outline, Chapter 1 jump, and APA 7 Grade)
  const { pages, outline, chapterOnePageIndex } = useMemo(
    () =>
      paginateThesisDocument(
        project.currentDocBlocks || [],
        project.currentText || project.originalText || '',
        issues
      ),
    [project.currentDocBlocks, project.currentText, project.originalText, issues]
  );

  // Hydrate contentEditable sheet on initial open or whenever project version switches
  const versionKey = `${project.id}:v${project.versionNumber}:${project.currentDocBlocks?.length || 0}:${(project.currentText || '').length}`;
  useEffect(() => {
    if (!editorRef.current) return;
    if (hydratedVersionRef.current === versionKey) return;
    const html = blocksToEditableHtml(
      project.currentDocBlocks || [],
      project.currentText || project.originalText || '',
      true
    );
    editorRef.current.innerHTML = html;
    hydratedVersionRef.current = versionKey;
    setDirty(false);
    const txt = editorRef.current.innerText || '';
    const words = txt.trim() ? txt.trim().split(/\s+/).length : 0;
    setLiveWordCount(words);
  }, [versionKey, project.currentDocBlocks, project.currentText, project.originalText]);

  // Exact MS Word physical dimensions at 96 DPI (swaps width/height in Landscape)
  const PX_PER_INCH = 96;
  const baseWidthIn = config.paperSize === 'a4' ? 8.27 : 8.5;
  const baseHeightIn = config.paperSize === 'a4' ? 11.69 : 11.0;
  const paperWidthIn = config.orientation === 'portrait' ? baseWidthIn : baseHeightIn;
  const paperWidthPx =
    config.viewLayout === 'web'
      ? 1040
      : config.orientation === 'portrait'
        ? config.paperSize === 'a4'
          ? 794
          : 816
        : config.paperSize === 'a4'
          ? 1123
          : 1056;
  const paperHeightPx =
    config.orientation === 'portrait'
      ? config.paperSize === 'a4'
        ? 1123
        : 1056
      : config.paperSize === 'a4'
        ? 794
        : 816;

  const activeMargins = MARGIN_PRESETS_IN[config.marginPreset];
  const topPx = Math.round(activeMargins.top * PX_PER_INCH);
  const bottomPx = Math.round(activeMargins.bottom * PX_PER_INCH);
  const leftPx = Math.round(activeMargins.left * PX_PER_INCH);
  const rightPx = Math.round(activeMargins.right * PX_PER_INCH);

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
        topIn: activeMargins.top,
        bottomIn: activeMargins.bottom,
        leftIn: activeMargins.left,
        rightIn: activeMargins.right,
        lineSpacing: config.lineSpacing,
        strictTnr12: config.fontFamily === 'Times New Roman' && config.fontSizePt === 12,
        dominantFont: config.fontFamily,
        dominantFontSizePt: config.fontSizePt,
        criticalCount,
        majorCount,
        approvedCount,
        totalIssues: issues.length,
      }),
    [
      project.guidelineProfile,
      activeMargins,
      config.lineSpacing,
      config.fontFamily,
      config.fontSizePt,
      criticalCount,
      majorCount,
      approvedCount,
      issues.length,
    ]
  );

  // Horizontal inch ruler ticks
  const quarterInchCount = Math.floor(paperWidthIn * 4);
  const rulerTicks = useMemo(
    () =>
      Array.from({ length: quarterInchCount + 1 }, (_, qIdx) => {
        const inchPos = qIdx / 4;
        return {
          qIdx,
          inchPos,
          xPx: inchPos * PX_PER_INCH,
          isWholeInch: qIdx % 4 === 0,
          isHalfInch: qIdx % 2 === 0 && qIdx % 4 !== 0,
        };
      }),
    [quarterInchCount]
  );

  // Estimate page count from live word count
  const estimatedPageCount = Math.max(pages.length, Math.max(1, Math.ceil(liveWordCount / 320)));

  // Save & restore selection Range so Ribbon/Modal actions insert at exact cursor position
  const saveCurrentSelection = useCallback(() => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editorRef.current?.contains(sel.anchorNode)) {
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
    }
  }, []);

  const restoreSelection = useCallback(() => {
    editorRef.current?.focus();
    const sel = window.getSelection();
    if (sel && savedRangeRef.current && editorRef.current?.contains(savedRangeRef.current.startContainer)) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
    }
  }, []);

  const syncWordCountAndDirty = useCallback(() => {
    if (!editorRef.current) return;
    const txt = editorRef.current.innerText || '';
    const words = txt.trim() ? txt.trim().split(/\s+/).length : 0;
    setLiveWordCount(words);
    setDirty(true);
  }, []);

  // Core execCommand dispatcher for Bold, Italic, Underline, Align, Lists, Font, Colors, Undo, Redo, etc.
  const handleExecCommand = useCallback(
    (cmd: string, value?: string) => {
      if (config.readOnlyLock && cmd !== 'selectAll') {
        showToast(
          lang === 'ne'
            ? 'एडिटिङ लक छ — Review ट्याबबाट Restrict Editing हटाउनुहोस्।'
            : 'Editing is restricted — unlock from Review tab.'
        );
        return;
      }
      restoreSelection();
      try {
        if (cmd === 'fontSizePt' && value) {
          // Wrap selection in exact pt span or apply to active block
          const sel = window.getSelection();
          if (sel && !sel.isCollapsed && sel.rangeCount > 0) {
            const range = sel.getRangeAt(0);
            const span = document.createElement('span');
            span.style.fontSize = `${value}pt`;
            try {
              range.surroundContents(span);
            } catch {
              const frag = range.extractContents();
              span.appendChild(frag);
              range.insertNode(span);
            }
          } else {
            updateConfig({ fontSizePt: Number(value) || 12 });
          }
        } else if (cmd === 'lineHeight' && value) {
          const sel = window.getSelection();
          let node: Node | null = sel?.anchorNode || null;
          while (
            node &&
            node !== editorRef.current &&
            !(
              node instanceof HTMLElement &&
              ['P', 'H1', 'H2', 'H3', 'DIV', 'LI', 'BLOCKQUOTE'].includes(node.tagName)
            )
          ) {
            node = node.parentNode;
          }
          if (node instanceof HTMLElement && node !== editorRef.current) {
            node.style.lineHeight = value;
          } else {
            updateConfig({ lineSpacing: Number(value) || 1.5 });
          }
        } else {
          document.execCommand(cmd, false, value);
        }
        saveCurrentSelection();
        syncWordCountAndDirty();
      } catch {
        // Fallback silently for unsupported execCommand edge cases
      }
    },
    [config.readOnlyLock, lang, restoreSelection, saveCurrentSelection, showToast, syncWordCountAndDirty, updateConfig]
  );

  // MS Word Quick Styles (Normal, No Spacing, Heading 1, Heading 2, Heading 3, Title, Quote)
  const handleApplyStyle = useCallback(
    (style: 'normal' | 'no_spacing' | 'h1' | 'h2' | 'h3' | 'title' | 'quote') => {
      if (config.readOnlyLock) return;
      restoreSelection();
      const sel = window.getSelection();
      let block: HTMLElement | null = null;
      let node: Node | null = sel?.anchorNode || null;
      while (
        node &&
        node !== editorRef.current &&
        !(
          node instanceof HTMLElement &&
          ['P', 'H1', 'H2', 'H3', 'DIV', 'BLOCKQUOTE'].includes(node.tagName)
        )
      ) {
        node = node.parentNode;
      }
      if (node instanceof HTMLElement && node !== editorRef.current) {
        block = node;
      }

      if (style === 'h1') {
        document.execCommand('formatBlock', false, '<h1>');
      } else if (style === 'h2') {
        document.execCommand('formatBlock', false, '<h2>');
      } else if (style === 'h3') {
        document.execCommand('formatBlock', false, '<h3>');
      } else if (style === 'quote') {
        document.execCommand('formatBlock', false, '<blockquote>');
      } else {
        document.execCommand('formatBlock', false, '<p>');
      }

      // Apply exact MS Word / APA 7 typography styling to the active block
      const selAfter = window.getSelection();
      let target: Node | null = selAfter?.anchorNode || block;
      while (
        target &&
        target !== editorRef.current &&
        !(
          target instanceof HTMLElement &&
          ['P', 'H1', 'H2', 'H3', 'DIV', 'BLOCKQUOTE'].includes(target.tagName)
        )
      ) {
        target = target.parentNode;
      }
      if (target instanceof HTMLElement && target !== editorRef.current) {
        if (style === 'h1') {
          target.style.fontSize = '14pt';
          target.style.fontWeight = '700';
          target.style.textAlign = 'center';
          target.style.marginTop = '12pt';
          target.style.marginBottom = '8pt';
        } else if (style === 'h2') {
          target.style.fontSize = '12pt';
          target.style.fontWeight = '700';
          target.style.textAlign = 'left';
          target.style.marginTop = '10pt';
          target.style.marginBottom = '6pt';
        } else if (style === 'h3') {
          target.style.fontSize = '12pt';
          target.style.fontWeight = '700';
          target.style.fontStyle = 'italic';
          target.style.textAlign = 'left';
        } else if (style === 'title') {
          target.style.fontSize = '16pt';
          target.style.fontWeight = '700';
          target.style.textAlign = 'center';
          target.style.marginBottom = '10pt';
        } else if (style === 'no_spacing') {
          target.style.fontSize = '12pt';
          target.style.fontWeight = '400';
          target.style.lineHeight = '1.15';
          target.style.marginBottom = '0pt';
        } else if (style === 'quote') {
          target.style.fontSize = '12pt';
          target.style.fontStyle = 'italic';
          target.style.marginLeft = '0.5in';
          target.style.borderLeft = '2px solid #94A3B8';
          target.style.paddingLeft = '10pt';
        } else {
          target.style.fontSize = '12pt';
          target.style.fontWeight = '400';
          target.style.fontStyle = 'normal';
          target.style.lineHeight = String(config.lineSpacing);
          target.style.marginBottom = '6pt';
        }
      }
      saveCurrentSelection();
      syncWordCountAndDirty();
    },
    [config.lineSpacing, config.readOnlyLock, restoreSelection, saveCurrentSelection, syncWordCountAndDirty]
  );

  // Change Case (UPPER, lower, Title Case) on selected text
  const handleChangeCase = useCallback(
    (mode: 'upper' | 'lower' | 'title') => {
      if (config.readOnlyLock) return;
      restoreSelection();
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) {
        showToast(
          lang === 'ne'
            ? 'पहिले केस परिवर्तन गर्ने टेक्स्ट सेलेक्ट गर्नुहोस्।'
            : 'Select text first to change its letter case.'
        );
        return;
      }
      const selected = sel.toString();
      const transformed =
        mode === 'upper'
          ? selected.toUpperCase()
          : mode === 'lower'
            ? selected.toLowerCase()
            : selected.replace(/\w\S*/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
      document.execCommand('insertText', false, transformed);
      syncWordCountAndDirty();
    },
    [config.readOnlyLock, lang, restoreSelection, showToast, syncWordCountAndDirty]
  );

  // Insert arbitrary rich HTML at exact cursor position
  const handleInsertHtml = useCallback(
    (html: string) => {
      if (config.readOnlyLock) return;
      restoreSelection();
      const ok = document.execCommand('insertHTML', false, html);
      if (!ok && editorRef.current) {
        editorRef.current.insertAdjacentHTML('beforeend', html);
      }
      saveCurrentSelection();
      syncWordCountAndDirty();
    },
    [config.readOnlyLock, restoreSelection, saveCurrentSelection, syncWordCountAndDirty]
  );

  // Insert APA 7 formatted editable table (rows x cols)
  const handleInsertTable = useCallback(
    (rows: number, cols: number) => {
      const headerCells = Array.from(
        { length: cols },
        (_, c) =>
          `<th style="padding:5pt 6pt;border-bottom:1px solid #0F172A;font-weight:700;text-align:left;">Header ${c + 1}</th>`
      ).join('');
      const bodyRows = Array.from({ length: Math.max(1, rows - 1) }, (_, r) => {
        const tds = Array.from(
          { length: cols },
          (_, c) =>
            `<td style="padding:4pt 6pt;border-bottom:1px solid #E2E8F0;text-align:left;">Value ${r + 1}.${c + 1}</td>`
        ).join('');
        return `<tr>${tds}</tr>`;
      }).join('');

      const tableHtml = `<p style="font-weight:700;margin:10pt 0 2pt 0;">Table X</p><p style="font-style:italic;margin:0 0 6pt 0;">APA 7th Edition Statistical / Summary Table Title</p><table style="width:100%;border-collapse:collapse;border-top:2px solid #0F172A;border-bottom:2px solid #0F172A;margin:6pt 0 12pt 0;font-family:'Times New Roman',Times,serif;font-size:11.5pt;"><thead><tr>${headerCells}</tr></thead><tbody>${bodyRows}</tbody></table><p><br/></p>`;
      handleInsertHtml(tableHtml);
      showToast(
        lang === 'ne'
          ? `${rows}×${cols} APA 7 टेबल थपियो।`
          : `Inserted ${rows}×${cols} APA 7 Table.`
      );
    },
    [handleInsertHtml, lang, showToast]
  );

  // Insert local image into the document as a clean APA Figure
  const handleUploadImage = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = typeof reader.result === 'string' ? reader.result : '';
        if (!dataUrl) return;
        const caption = file.name.replace(/\.[^.]+$/, '');
        const imgHtml = `<figure style="text-align:center;margin:12pt 0;"><img src="${dataUrl}" alt="${escapeHtmlBasic(
          caption
        )}" style="max-width:85%;border:1px solid #CBD5E1;padding:3px;background:#FFFFFF;" /><figcaption style="font-style:italic;font-size:11pt;color:#334155;margin-top:4pt;">Figure: ${escapeHtmlBasic(
          caption
        )}</figcaption></figure><p><br/></p>`;
        handleInsertHtml(imgHtml);
        showToast(lang === 'ne' ? 'तस्वीर डकुमेन्टमा थपियो।' : 'Picture inserted into document.');
      };
      reader.readAsDataURL(file);
    },
    [handleInsertHtml, lang, showToast]
  );

  // Insert Auto Table of Contents from live headings
  const handleInsertToc = useCallback(() => {
    if (!editorRef.current) return;
    const headings = Array.from(editorRef.current.querySelectorAll('h1, h2, h3'));
    const entries =
      headings.length > 0
        ? headings.map((h) => {
            const level = h.tagName === 'H1' ? 0 : h.tagName === 'H2' ? 16 : 32;
            const label = (h.textContent || '').trim();
            return `<div style="display:flex;justify-content:space-between;padding-left:${level}px;margin:3pt 0;font-weight:${
              level === 0 ? '700' : '400'
            };"><span>${escapeHtmlBasic(label)}</span><span>....</span></div>`;
          })
        : [
            `<div style="margin:3pt 0;">CHAPTER 1: INTRODUCTION .... 1</div>`,
            `<div style="margin:3pt 0;">CHAPTER 2: LITERATURE REVIEW .... 12</div>`,
            `<div style="margin:3pt 0;">CHAPTER 3: METHODOLOGY .... 28</div>`,
          ];

    const tocHtml = `<div style="border:1px solid #CBD5E1;background:#F8FAFC;padding:12pt;margin:12pt 0;font-family:'Times New Roman',Times,serif;font-size:12pt;"><div style="font-weight:700;text-align:center;margin-bottom:8pt;font-size:13pt;">TABLE OF CONTENTS</div>${entries.join(
      ''
    )}</div><p><br/></p>`;
    handleInsertHtml(tocHtml);
    showToast(lang === 'ne' ? 'Table of Contents थपियो।' : 'Table of Contents inserted.');
  }, [handleInsertHtml, lang, showToast]);

  // Rich HTML + Plain Text Copy (1:1 identical paste into MS Word / Google Docs!)
  const handleCopyRich = useCallback(async () => {
    if (!editorRef.current) return;
    const sel = window.getSelection();
    let htmlToCopy = '';
    let textToCopy = '';

    if (sel && !sel.isCollapsed && sel.rangeCount > 0 && editorRef.current.contains(sel.anchorNode)) {
      const container = document.createElement('div');
      container.appendChild(sel.getRangeAt(0).cloneContents());
      htmlToCopy = container.innerHTML;
      textToCopy = sel.toString();
    } else {
      htmlToCopy = editorRef.current.innerHTML;
      textToCopy = editorRef.current.innerText;
    }

    const ok = await copyRichHtmlToClipboard(htmlToCopy, textToCopy);
    if (ok) {
      setCopiedRich(true);
      setTimeout(() => setCopiedRich(false), 2400);
      showToast(
        lang === 'ne'
          ? 'MS Word फर्म्याटसहित कपी भयो ✓ — अब सीधै MS Word वा Google Docs मा Ctrl+V पेस्ट गर्नुहोस्!'
          : 'Copied with exact MS Word formatting ✓ — Paste directly into MS Word or Google Docs (Ctrl+V)!'
      );
    }
  }, [lang, showToast]);

  // Cut Selection (copies rich HTML first, then removes selection)
  const handleCutSelection = useCallback(async () => {
    if (config.readOnlyLock) return;
    restoreSelection();
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) return;
    await handleCopyRich();
    document.execCommand('delete');
    syncWordCountAndDirty();
  }, [config.readOnlyLock, handleCopyRich, restoreSelection, syncWordCountAndDirty]);

  // Paste from Clipboard (supports rich Ctrl+V or programmatic text paste)
  const handlePastePrompt = useCallback(async () => {
    if (config.readOnlyLock) return;
    restoreSelection();
    try {
      const txt = await navigator.clipboard.readText();
      if (txt) {
        document.execCommand('insertText', false, txt);
        syncWordCountAndDirty();
        showToast(lang === 'ne' ? 'क्लिपबोर्डबाट पेस्ट भयो ✓' : 'Pasted from clipboard ✓');
        return;
      }
    } catch {
      // Browser may block programmatic clipboard read in iframe
    }
    showToast(
      lang === 'ne'
        ? 'सटीक MS Word फर्म्याट पेस्ट गर्न कीबोर्डमा Ctrl+V (वा Cmd+V) थिच्नुहोस्।'
        : 'Press Ctrl+V (or Cmd+V) to paste directly with full formatting.'
    );
  }, [config.readOnlyLock, lang, restoreSelection, showToast, syncWordCountAndDirty]);

  // Save Live Edits safely as new Version in PostgreSQL (V1 original untouched)
  const handleSaveDraft = useCallback(async () => {
    if (!editorRef.current || saving) return;
    setSaving(true);
    try {
      const { blocks, plainText } = editableHtmlToBlocks(editorRef.current);
      const ok = await onSaveEditorDraft(
        blocks,
        plainText,
        lang === 'ne'
          ? `MS Word Editor बाट सेभ गरिएको ड्राफ्ट`
          : `Saved from MS Word 365 Editor`
      );
      if (ok) {
        setDirty(false);
        showToast(
          lang === 'ne'
            ? `नयाँ सुरक्षित भर्सन सेभ भयो ✓ (Original V1 सुरक्षित छ)`
            : `Saved as new safe version ✓ (Original V1 preserved)`
        );
      }
    } finally {
      setSaving(false);
    }
  }, [lang, onSaveEditorDraft, saving, showToast]);

  // Debounced AutoSave when AutoSave toggle is ON in Quick Access Toolbar
  useEffect(() => {
    if (!config.autoSave || !dirty || saving) return;
    const timer = setTimeout(() => {
      void handleSaveDraft();
    }, 4000);
    return () => clearTimeout(timer);
  }, [config.autoSave, dirty, saving, handleSaveDraft]);

  // Keyboard shortcuts (Ctrl+S Save, Ctrl+F Find/Replace, Esc close menus)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleSaveDraft();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'h') {
        e.preventDefault();
        setShowFindReplace(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSaveDraft]);

  // Read Aloud using browser SpeechSynthesis
  const handleReadAloud = useCallback(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const sel = window.getSelection();
    const textToRead =
      sel && !sel.isCollapsed
        ? sel.toString()
        : (editorRef.current?.innerText || '').slice(0, 1400);
    if (!textToRead.trim()) return;
    const utter = new SpeechSynthesisUtterance(textToRead);
    utter.rate = 0.96;
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utter);
  }, [speaking]);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Open Inline Citation modal
  const openCitationModal = useCallback(() => {
    saveCurrentSelection();
    setShowCitationModal(true);
  }, [saveCurrentSelection]);

  const confirmInsertCitation = () => {
    const author = citeAuthor.trim() || 'Author';
    const year = citeYear.trim() || String(new Date().getFullYear());
    const pg = citePage.trim() ? `, p. ${citePage.trim()}` : '';
    const citationHtml = `<span>(${escapeHtmlBasic(author)}, ${escapeHtmlBasic(year)}${escapeHtmlBasic(
      pg
    )})</span> `;
    setShowCitationModal(false);
    setCiteAuthor('');
    setCitePage('');
    handleInsertHtml(citationHtml);
    showToast(lang === 'ne' ? 'APA 7 साइटेसन थपियो ✓' : 'APA 7 citation inserted ✓');
  };

  // Open Inline Comment modal
  const openCommentModal = useCallback(() => {
    saveCurrentSelection();
    const sel = window.getSelection();
    const quote = sel && !sel.isCollapsed ? sel.toString().slice(0, 120) : '';
    setCommentQuote(quote);
    setCommentDraft('');
    setShowCommentModal(true);
  }, [saveCurrentSelection]);

  const confirmAddComment = () => {
    if (!commentDraft.trim()) return;
    const newComment: EditorComment = {
      id: `cmt-${Date.now()}`,
      quote: commentQuote || (lang === 'ne' ? 'डकुमेन्ट नोट' : 'Document Note'),
      text: commentDraft.trim(),
      author: 'Thesis Reviewer',
      createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      resolved: false,
    };
    setComments((prev) => [newComment, ...prev]);
    setShowCommentModal(false);
    setSidebarTab('comments');
    updateConfig({ showNavPane: true, showComments: true });
    showToast(lang === 'ne' ? 'कमेन्ट थपियो ✓' : 'Comment added ✓');
  };

  // Find & Replace across live editor text nodes cleanly
  const handleReplaceAll = () => {
    if (!editorRef.current || !findText) return;
    const escapedFind = findText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escapedFind, 'gi');
    let replacedCount = 0;

    const walker = document.createTreeWalker(editorRef.current, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    let current = walker.nextNode();
    while (current) {
      nodes.push(current as Text);
      current = walker.nextNode();
    }
    nodes.forEach((txtNode) => {
      const val = txtNode.nodeValue || '';
      if (regex.test(val)) {
        const matches = val.match(regex);
        replacedCount += matches ? matches.length : 0;
        txtNode.nodeValue = val.replace(regex, replaceText);
      }
    });

    if (replacedCount > 0) {
      syncWordCountAndDirty();
      showToast(
        lang === 'ne'
          ? `${replacedCount} ठाउँमा "${findText}" लाई "${replaceText}" ले बदलियो ✓`
          : `Replaced ${replacedCount} occurrence(s) of "${findText}" ✓`
      );
    } else {
      showToast(
        lang === 'ne'
          ? `"${findText}" डकुमेन्टमा भेटिएन।`
          : `"${findText}" not found in document.`
      );
    }
  };

  // Scroll to heading or approximate page inside the live editor
  const scrollToHeadingText = (headingText: string, pageIdx?: number) => {
    if (pageIdx) setActivePageIndex(pageIdx);
    if (!editorRef.current) return;
    const cleanTarget = headingText.trim().toLowerCase().slice(0, 32);
    const nodes = Array.from(editorRef.current.querySelectorAll('h1, h2, h3, p, table, figure'));
    const match = nodes.find((el) =>
      (el.textContent || '').trim().toLowerCase().includes(cleanTarget)
    );
    if (match) {
      match.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    // Fallback proportional scroll by page index
    if (pageIdx && pages.length > 1) {
      const ratio = (pageIdx - 1) / Math.max(1, pages.length - 1);
      const scrollParent = editorRef.current.closest('main');
      if (scrollParent) {
        scrollParent.scrollTo({
          top: Math.round(ratio * scrollParent.scrollHeight),
          behavior: 'smooth',
        });
      }
    }
  };

  // Sync top title bar search query to Find bar
  const handleTopSearchChange = (q: string) => {
    setSearchQuery(q);
    if (q.trim()) {
      setFindText(q);
      setShowFindReplace(true);
    }
  };

  const handleIssueApplyCopy = async (iss: ValidationIssue) => {
    await onAcceptAndCopyIssue(iss);
    setCopiedIssueId(iss.id);
    setTimeout(() => setCopiedIssueId(null), 2200);
  };

  const pendingIssues = useMemo(
    () => issues.filter((i) => i.decisionStatus === 'pending'),
    [issues]
  );

  // Subtle MS Word drafting gridlines background when View -> Gridlines is checked
  const gridBgStyle: React.CSSProperties = config.showGridlines
    ? {
        backgroundImage:
          'linear-gradient(to right, rgba(148,163,184,0.18) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.18) 1px, transparent 1px)',
        backgroundSize: '24px 24px',
      }
    : {};

  // Page border style from Design -> Page Borders
  const pageBorderFrame =
    config.pageBorder === 'box'
      ? 'border border-slate-900'
      : config.pageBorder === 'double'
        ? 'border-4 border-double border-slate-900'
        : '';

  return (
    <div
      className="fixed inset-0 z-50 bg-[#E6E8EC] flex flex-col font-sans select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Microsoft Word 365 Rich Document Editor"
    >
      {/* COMPLETE AUTHENTIC 10-TAB MICROSOFT WORD 365 RIBBON + TITLE BAR + QUICK ACCESS TOOLBAR */}
      <WordRibbon
        lang={lang}
        fileName={project.fileName}
        versionNumber={project.versionNumber}
        wordCount={liveWordCount}
        saving={saving}
        dirty={dirty}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        config={config}
        onConfigChange={updateConfig}
        searchQuery={searchQuery}
        onSearchQueryChange={handleTopSearchChange}
        onExecCommand={handleExecCommand}
        onApplyStyle={handleApplyStyle}
        onChangeCase={handleChangeCase}
        onCopyRich={() => void handleCopyRich()}
        onCutSelection={() => void handleCutSelection()}
        onPastePrompt={() => void handlePastePrompt()}
        onSaveDraft={() => void handleSaveDraft()}
        onExportDocx={onExportDocx}
        onInsertTable={handleInsertTable}
        onInsertHtml={handleInsertHtml}
        onUploadImage={handleUploadImage}
        onInsertCitation={openCitationModal}
        onInsertToc={handleInsertToc}
        onAddComment={openCommentModal}
        onToggleFindReplace={() => setShowFindReplace((v) => !v)}
        onReadAloud={handleReadAloud}
        speaking={speaking}
        onOpenFolderTab={() => {
          updateConfig({ showNavPane: true, focusMode: false });
          setSidebarTab('folder');
        }}
        onClose={onClose}
        copiedRich={copiedRich}
      />

      {/* Inline Find & Replace Strip (Zero window.prompt) */}
      {showFindReplace && (
        <div className="bg-amber-50/95 border-b border-amber-300 px-4 py-1.5 flex flex-wrap items-center gap-2 text-xs shrink-0">
          <span className="font-semibold text-amber-950 inline-flex items-center gap-1">
            <Search className="w-3.5 h-3.5" />
            {lang === 'ne' ? 'खोज्नुहोस् र बदल्नुहोस्:' : 'Find & Replace:'}
          </span>
          <input
            type="text"
            value={findText}
            onChange={(e) => setFindText(e.target.value)}
            placeholder={lang === 'ne' ? 'खोज्ने शब्द...' : 'Find text...'}
            className="px-2 py-1 text-xs bg-white border border-slate-300 rounded w-44 outline-none focus:border-[#2B579A]"
          />
          <input
            type="text"
            value={replaceText}
            onChange={(e) => setReplaceText(e.target.value)}
            placeholder={lang === 'ne' ? 'नयाँ शब्द...' : 'Replace with...'}
            className="px-2 py-1 text-xs bg-white border border-slate-300 rounded w-44 outline-none focus:border-[#2B579A]"
          />
          <button
            type="button"
            onClick={handleReplaceAll}
            className="px-2.5 py-1 text-xs font-semibold bg-[#2B579A] hover:bg-[#1E447E] text-white rounded inline-flex items-center gap-1"
          >
            <Replace className="w-3.5 h-3.5" />
            {lang === 'ne' ? 'सबै बदल्नुहोस्' : 'Replace All'}
          </button>
          <button
            type="button"
            onClick={() => setShowFindReplace(false)}
            className="ml-auto p-1 text-slate-500 hover:text-slate-900 rounded"
            title="Close Find & Replace"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Optional Track Changes / Focus Mode Notice Strip */}
      {(config.trackChanges || config.readOnlyLock || config.focusMode) && (
        <div className="bg-slate-800 text-slate-100 px-4 py-1 text-[11px] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-3">
            {config.trackChanges && (
              <span className="inline-flex items-center gap-1.5 text-amber-300 font-semibold">
                ● Track Changes ON — {lang === 'ne' ? 'तपाईंको सबै परिवर्तन नयाँ भर्सनमा सुरक्षित हुनेछ' : 'Edits will be safely versioned on Save'}
              </span>
            )}
            {config.readOnlyLock && (
              <span className="inline-flex items-center gap-1.5 text-red-300 font-semibold">
                🔒 Restrict Editing Active (Read-Only)
              </span>
            )}
            {config.focusMode && (
              <span className="inline-flex items-center gap-1.5 text-sky-300 font-semibold">
                Focus Mode Active
              </span>
            )}
          </div>
          {config.focusMode && (
            <button
              type="button"
              onClick={() => updateConfig({ focusMode: false, showNavPane: true })}
              className="px-2 py-0.5 text-[11px] bg-white/15 hover:bg-white/25 rounded text-white"
            >
              Exit Focus Mode
            </button>
          )}
        </div>
      )}

      {/* MAIN WORKSPACE BODY: Left MS Docs Navigation / Folder / Comments Pane + Live Editable MS Word Sheet */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* Minimal Left Navigation & MS Docs Document Folder Sidebar */}
        {config.showNavPane && !config.focusMode && (
          <aside className="w-60 bg-white border-r border-slate-200 flex flex-col shrink-0 overflow-hidden">
            {/* Sleek Collapsible 1-Line APA 7 Grade Strip */}
            <div className="px-3 py-2 bg-slate-50/80 border-b border-slate-200 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => setShowApaDetails((v) => !v)}
                  className="font-semibold text-slate-800 inline-flex items-center gap-1.5 hover:text-[#185ABD]"
                  title="Toggle APA 7 checklist details"
                >
                  <Award className="w-3.5 h-3.5 text-[#185ABD]" />
                  <span>APA 7 · {apaGrade.letterGrade}</span>
                  <span className="font-mono text-[#185ABD]">{apaGrade.score}%</span>
                </button>
                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => scrollToHeadingText('chapter 1', chapterOnePageIndex)}
                    className="text-[#185ABD] hover:underline font-medium"
                    title={`Jump to Chapter 1 (Page ${chapterOnePageIndex})`}
                  >
                    Ch.1
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateConfig({ showAuditHighlights: !config.showAuditHighlights })
                    }
                    className={`font-medium ${
                      config.showAuditHighlights ? 'text-red-700' : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {pendingIssues.length > 0 ? `${pendingIssues.length} err` : 'OK'}
                  </button>
                </div>
              </div>
              {showApaDetails && (
                <div className="space-y-1 pt-1 border-t border-slate-200/70">
                  {apaGrade.checks.map((chk) => (
                    <div key={chk.id} className="flex items-start gap-1.5 text-[11px] leading-snug">
                      {chk.passed ? (
                        <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="w-3 h-3 text-red-600 shrink-0 mt-0.5" />
                      )}
                      <span className={chk.passed ? 'text-slate-600' : 'text-red-900 font-medium'}>
                        {lang === 'ne' ? chk.labelNe : chk.labelEn}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Clean Icon-Only 4-Tab Sidebar Switcher (Hover reveals labels) */}
            <div className="grid grid-cols-4 border-b border-slate-200 bg-white">
              {(
                [
                  {
                    id: 'pages',
                    icon: Layers,
                    title: lang === 'ne' ? `पेजहरू (${pages.length})` : `Pages (${pages.length})`,
                  },
                  {
                    id: 'structure',
                    icon: ListTree,
                    title: lang === 'ne' ? 'डकुमेन्ट स्ट्रक्चर / शीर्षक' : 'Headings & Structure',
                  },
                  {
                    id: 'folder',
                    icon: FolderOpen,
                    title: lang === 'ne' ? 'MS Docs फोल्डर (भर्सनहरू)' : 'MS Docs Folder (Versions)',
                  },
                  {
                    id: 'comments',
                    icon: MessageSquare,
                    title: lang === 'ne' ? `कमेन्ट र नोट (${comments.length})` : `Comments (${comments.length})`,
                  },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = sidebarTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    title={tab.title}
                    aria-label={tab.title}
                    onClick={() => setSidebarTab(tab.id)}
                    className={`py-2 flex items-center justify-center border-b-2 transition-colors relative ${
                      active
                        ? 'border-[#185ABD] text-[#185ABD]'
                        : 'border-transparent text-slate-500 hover:text-slate-900 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {tab.id === 'comments' && comments.length > 0 && (
                      <span className="ml-1 text-[10px] font-mono font-bold">{comments.length}</span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Sidebar Body */}
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {sidebarTab === 'pages' && (
                <>
                  {pages.map((pg) => {
                    const isSelected = activePageIndex === pg.pageIndex;
                    const pendingMistakes = pg.issues.filter(
                      (i) => i.decisionStatus === 'pending'
                    ).length;
                    return (
                      <button
                        key={pg.pageIndex}
                        type="button"
                        onClick={() => scrollToHeadingText(pg.sectionTitle, pg.pageIndex)}
                        className={`w-full text-left p-2 rounded-lg border transition-colors ${
                          isSelected
                            ? 'bg-sky-50 border-[#2B579A] ring-1 ring-[#2B579A]/20'
                            : 'bg-white border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900">
                            {lang === 'ne' ? `पेज ${pg.pageIndex}` : `Page ${pg.pageIndex}`}
                            <span className="ml-1 font-mono text-[10px] font-normal text-slate-500">
                              ({pg.printedLabel})
                            </span>
                          </span>
                          {pendingMistakes > 0 ? (
                            <span className="px-1.5 py-0.5 text-[10px] font-bold bg-red-100 text-red-800 rounded">
                              {pendingMistakes} {lang === 'ne' ? 'गल्ती' : 'err'}
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-emerald-100 text-emerald-800 rounded">
                              OK ✓
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-600 truncate mt-0.5">
                          {pg.isChapterOneStart ? '★ ' : ''}
                          {pg.sectionTitle}
                        </div>
                      </button>
                    );
                  })}
                </>
              )}

              {sidebarTab === 'structure' && (
                <div className="space-y-1">
                  {outline.length === 0 ? (
                    <p className="text-xs text-slate-500 p-2">
                      {lang === 'ne'
                        ? 'डकुमेन्टका शीर्षक र तालिकाहरू यहाँ देखिन्छन्।'
                        : 'Document headings, chapters, tables, and figures appear here.'}
                    </p>
                  ) : (
                    outline.map((node) => (
                      <button
                        key={node.id}
                        type="button"
                        onClick={() => scrollToHeadingText(node.title, node.pageIndex)}
                        className={`w-full text-left px-2.5 py-1.5 rounded-md text-xs hover:bg-slate-100 flex items-center justify-between gap-2 ${
                          node.level === 1
                            ? 'font-bold text-slate-900'
                            : node.level === 2
                              ? 'pl-5 font-medium text-slate-700'
                              : 'pl-8 text-slate-600'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5 truncate">
                          {node.kind === 'chapter' && (
                            <BookOpen className="w-3 h-3 text-[#2B579A] shrink-0" />
                          )}
                          {node.kind === 'table' && (
                            <TableIcon className="w-3 h-3 text-emerald-700 shrink-0" />
                          )}
                          {node.kind === 'figure' && (
                            <ImageIcon className="w-3 h-3 text-sky-700 shrink-0" />
                          )}
                          {node.kind === 'flowchart' && (
                            <GitBranch className="w-3 h-3 text-indigo-700 shrink-0" />
                          )}
                          <span className="truncate">{node.title}</span>
                        </span>
                        <span className="font-mono text-[10px] text-slate-400 shrink-0">
                          p.{node.pageIndex}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}

              {sidebarTab === 'folder' && (
                <div className="space-y-2 p-0.5">
                  <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
                    <FolderOpen className="w-3.5 h-3.5 text-amber-600" />
                    {lang === 'ne'
                      ? 'MS Docs डकुमेन्ट फोल्डर (सबै भर्सन)'
                      : 'MS Docs Document Folder (Versions)'}
                  </div>
                  {versions.map((v) => {
                    const isActive = v.versionNumber === project.versionNumber;
                    return (
                      <div
                        key={v.id}
                        className={`p-2.5 rounded-lg border text-xs space-y-1.5 ${
                          isActive
                            ? 'bg-emerald-50/70 border-emerald-400'
                            : 'bg-white border-slate-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900 inline-flex items-center gap-1.5">
                            <FileCheck2 className="w-3.5 h-3.5 text-[#2B579A]" />
                            V{v.versionNumber}
                          </span>
                          {isActive ? (
                            <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100 px-1.5 py-0.5 rounded">
                              Active
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onRestoreVersion(v.versionNumber)}
                              className="text-[10px] font-semibold text-[#2B579A] hover:underline inline-flex items-center gap-1"
                            >
                              <RotateCcw className="w-3 h-3" />
                              {lang === 'ne' ? 'खोल्नुहोस्' : 'Open'}
                            </button>
                          )}
                        </div>
                        <div className="text-[11px] font-medium text-slate-800 leading-snug">
                          {v.label}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {new Date(v.createdAt).toLocaleString()}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {sidebarTab === 'comments' && (
                <div className="space-y-2 p-0.5">
                  <button
                    type="button"
                    onClick={openCommentModal}
                    className="w-full py-1.5 px-2.5 text-xs font-semibold bg-[#2B579A] hover:bg-[#1E447E] text-white rounded-md inline-flex items-center justify-center gap-1.5"
                  >
                    <MessageSquarePlus className="w-3.5 h-3.5" />
                    {lang === 'ne' ? 'नयाँ कमेन्ट थप्नुहोस्' : 'New Review Comment'}
                  </button>
                  {comments.length === 0 ? (
                    <p className="text-xs text-slate-500 text-center py-6">
                      {lang === 'ne'
                        ? 'कुनै टेक्स्ट सेलेक्ट गरेर राइट-क्लिक वा माथिको बटनबाट कमेन्ट थप्नुहोस्।'
                        : 'Select any text and right-click or click above to add a review comment.'}
                    </p>
                  ) : (
                    comments.map((cmt) => (
                      <div
                        key={cmt.id}
                        className={`p-2.5 rounded-lg border text-xs space-y-1.5 ${
                          cmt.resolved
                            ? 'bg-slate-50 border-slate-200 opacity-70'
                            : 'bg-amber-50/50 border-amber-200'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[10px] text-slate-500">
                          <span className="font-bold text-slate-800">{cmt.author}</span>
                          <span>{cmt.createdAt}</span>
                        </div>
                        <div className="text-[11px] italic text-slate-600 border-l-2 border-[#2B579A] pl-2 line-clamp-2">
                          “{cmt.quote}”
                        </div>
                        <p className="text-xs text-slate-900">{cmt.text}</p>
                        <div className="flex items-center justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() =>
                              setComments((prev) =>
                                prev.map((c) =>
                                  c.id === cmt.id ? { ...c, resolved: !c.resolved } : c
                                )
                              )
                            }
                            className="text-[10px] font-semibold text-emerald-700 hover:underline"
                          >
                            {cmt.resolved ? 'Reopen' : 'Resolve'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setComments((prev) => prev.filter((c) => c.id !== cmt.id))
                            }
                            className="text-slate-400 hover:text-red-600"
                            title="Delete comment"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </aside>
        )}

        {/* MAIN LIVE EDITABLE EXACT 1:1 MS WORD A4 / LETTER CANVAS */}
        <main className="flex-1 overflow-auto px-4 py-3 bg-[#E6E8EC]">
          <div
            className="mx-auto flex flex-col items-center space-y-2"
            style={{
              width: `${paperWidthPx}px`,
              minWidth: `${paperWidthPx}px`,
              ...(config.zoomPct !== 100
                ? ({ zoom: config.zoomPct / 100 } as React.CSSProperties)
                : {}),
            }}
          >
            {/* Authentic MS Word Horizontal Inch Ruler */}
            {config.showRuler && config.viewLayout === 'print' && (
              <div
                aria-hidden="true"
                className="sticky top-0 z-20 relative h-6 bg-white border border-slate-300 border-b-slate-400 shadow-xs select-none overflow-hidden shrink-0"
                style={{ width: `${paperWidthPx}px` }}
              >
                <div
                  className="absolute top-0 bottom-0 left-0 bg-[#DADCE0]"
                  style={{ width: `${leftPx}px` }}
                />
                <div
                  className="absolute top-0 bottom-0 right-0 bg-[#DADCE0]"
                  style={{ width: `${rightPx}px` }}
                />
                {rulerTicks.map((t) =>
                  t.xPx <= paperWidthPx - 2 ? (
                    <div
                      key={t.qIdx}
                      className="absolute bottom-0 flex flex-col items-center"
                      style={{ left: `${t.xPx}px` }}
                    >
                      {t.isWholeInch && t.inchPos > 0 && t.inchPos < paperWidthIn - 0.15 && (
                        <span className="text-[9px] text-slate-600 leading-none mb-0.5 -translate-x-1/2">
                          {t.inchPos}
                        </span>
                      )}
                      <div
                        className={`w-px bg-slate-500 ${
                          t.isWholeInch ? 'h-2.5' : t.isHalfInch ? 'h-2' : 'h-1'
                        }`}
                      />
                    </div>
                  ) : null
                )}
                {/* Left Indent Marker */}
                <div
                  className="absolute top-0.5 -translate-x-1/2 flex flex-col items-center"
                  style={{ left: `${leftPx}px` }}
                >
                  <div className="w-2.5 h-1 bg-[#2B579A] rounded-xs" />
                  <div
                    className="w-0 h-0 mt-0.5"
                    style={{
                      borderLeft: '4px solid transparent',
                      borderRight: '4px solid transparent',
                      borderTop: '5px solid #2B579A',
                    }}
                  />
                </div>
                {/* Right Indent Marker */}
                <div
                  className="absolute top-2 -translate-x-1/2"
                  style={{ left: `${paperWidthPx - rightPx}px` }}
                >
                  <div
                    className="w-0 h-0"
                    style={{
                      borderLeft: '4px solid transparent',
                      borderRight: '4px solid transparent',
                      borderTop: '5px solid #2B579A',
                    }}
                  />
                </div>
              </div>
            )}

            {/* Physical Editable Exact 1:1 MS Word Document Sheet */}
            <article
              className={`border border-slate-300 shadow-[0_3px_14px_rgba(15,23,42,0.18)] relative box-border shrink-0 select-text ${
                config.viewLayout === 'read' ? 'rounded-xl' : ''
              }`}
              style={{
                width: `${paperWidthPx}px`,
                minWidth: `${paperWidthPx}px`,
                minHeight: `${paperHeightPx}px`,
                backgroundColor: config.pageColor,
                paddingTop: `${topPx}px`,
                paddingBottom: `${bottomPx}px`,
                paddingLeft: `${leftPx}px`,
                paddingRight: `${rightPx}px`,
                ...gridBgStyle,
              }}
            >
              {/* Diagonal MS Word Watermark Overlay */}
              {config.watermark && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none select-none fixed sm:absolute inset-0 flex items-center justify-center overflow-hidden z-0"
                >
                  <span className="text-[76px] font-bold tracking-[0.22em] text-slate-400/20 -rotate-45 uppercase">
                    {config.watermark}
                  </span>
                </div>
              )}

              {/* Optional Line Numbers Gutter (Layout -> Line Numbers) */}
              {config.showLineNumbers && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none select-none absolute left-4 text-right font-mono text-[10px] text-slate-400 leading-[24px] w-7"
                  style={{ top: `${topPx}px` }}
                >
                  {Array.from({ length: 42 }, (_, idx) => (
                    <div key={idx}>{idx + 1}</div>
                  ))}
                </div>
              )}

              {/* Subtle APA 7 Running Header */}
              <div
                aria-hidden="true"
                className="absolute left-0 right-0 flex items-center justify-between text-[9.5pt] text-slate-400 select-none"
                style={{
                  top: '34px',
                  paddingLeft: `${leftPx}px`,
                  paddingRight: `${rightPx}px`,
                  fontFamily: `"${config.fontFamily}", "Times New Roman", serif`,
                }}
              >
                <span className="uppercase tracking-wide truncate max-w-[75%]">
                  {project.title.slice(0, 56)}
                </span>
                <span>{project.fileName}</span>
              </div>

              {/* LIVE CONTENTEDITABLE MS WORD DOCUMENT CANVAS */}
              <div
                ref={editorRef}
                contentEditable={!config.readOnlyLock}
                suppressContentEditableWarning
                spellCheck
                onInput={syncWordCountAndDirty}
                onMouseUp={saveCurrentSelection}
                onKeyUp={saveCurrentSelection}
                onContextMenu={(e) => {
                  e.preventDefault();
                  saveCurrentSelection();
                  setContextMenu({ x: e.clientX, y: e.clientY });
                }}
                className={`relative z-10 outline-none text-slate-950 ${pageBorderFrame} ${
                  pageBorderFrame ? 'p-4' : ''
                } ${config.showParagraphMarks ? 'word-show-pilcrow' : ''}`}
                style={{
                  fontFamily: `"${config.fontFamily}", "Times New Roman", Times, serif`,
                  fontSize: `${config.fontSizePt}pt`,
                  lineHeight: config.lineSpacing,
                  columnCount: config.columns,
                  columnGap: config.columns > 1 ? '0.35in' : undefined,
                  columnRule: config.columns > 1 ? '1px solid #E2E8F0' : undefined,
                  paddingLeft: config.indentLeftIn ? `${config.indentLeftIn}in` : undefined,
                }}
              />

              {/* Subtle Inline CSS for Paragraph Marks (¶) when toggled in Home tab */}
              {config.showParagraphMarks && (
                <style>{`
                  .word-show-pilcrow p::after,
                  .word-show-pilcrow h1::after,
                  .word-show-pilcrow h2::after,
                  .word-show-pilcrow h3::after {
                    content: " ¶";
                    color: #2B579A;
                    opacity: 0.45;
                    font-family: sans-serif;
                    font-size: 10pt;
                    font-weight: 400;
                  }
                `}</style>
              )}
            </article>

            {/* Optional Audit Mistakes & Apply+Copy Panel (toggled from Review tab or Sidebar) */}
            {config.showAuditHighlights && pendingIssues.length > 0 && (
              <section className="w-full bg-white border border-red-200 rounded-xl p-4 space-y-3 shadow-sm select-text">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xs font-bold text-red-900 inline-flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-red-600" />
                    {lang === 'ne'
                      ? `डकुमेन्टमा भेटिएका ${pendingIssues.length} वटा गल्ती र APA 7 सुधार`
                      : `${pendingIssues.length} Pending Audit Mistake(s) & APA 7 Fixes`}
                  </h2>
                  <button
                    type="button"
                    onClick={() => updateConfig({ showAuditHighlights: false })}
                    className="text-xs text-slate-500 hover:text-slate-900"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
                  {pendingIssues.map((iss) => (
                    <div
                      key={iss.id}
                      className="p-3 rounded-lg bg-red-50/50 border border-red-200 text-xs space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">
                          {iss.issueCode} · {iss.ruleTitle}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleIssueApplyCopy(iss)}
                          className="px-2.5 py-1 text-[11px] font-semibold bg-emerald-700 hover:bg-emerald-800 text-white rounded inline-flex items-center gap-1"
                        >
                          {copiedIssueId === iss.id ? (
                            <Check className="w-3 h-3" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          {copiedIssueId === iss.id
                            ? lang === 'ne'
                              ? 'एप्लाई र कपी भयो ✓'
                              : 'Applied & Copied ✓'
                            : lang === 'ne'
                              ? 'एप्लाई + कपी'
                              : 'Apply & Copy'}
                        </button>
                      </div>
                      <p className="text-slate-700 leading-relaxed">
                        {lang === 'ne' && iss.problemExplanationNe
                          ? iss.problemExplanationNe
                          : iss.problemExplanation}
                      </p>
                      {iss.suggestedFix && (
                        <div className="p-2 bg-white border border-emerald-200 rounded font-serif text-[11pt] text-slate-900">
                          {iss.suggestedFix}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        </main>
      </div>

      {/* AUTHENTIC BOTTOM MICROSOFT WORD STATUS BAR */}
      <footer className="h-7 bg-[#2B579A] text-white px-3 flex items-center justify-between text-[11px] shrink-0 select-none">
        <div className="flex items-center gap-4">
          <span>
            {lang === 'ne'
              ? `पेज ${activePageIndex} / ${estimatedPageCount}`
              : `Page ${activePageIndex} of ${estimatedPageCount}`}
          </span>
          <span className="font-mono">
            {liveWordCount.toLocaleString()} {lang === 'ne' ? 'शब्द' : 'words'}
          </span>
          <span className="hidden sm:inline text-sky-200">
            {config.paperSize.toUpperCase()} · {config.orientation} · {config.columns} Col ·{' '}
            {config.fontFamily} {config.fontSizePt}pt
          </span>
          <span className="hidden md:inline text-emerald-200 font-semibold">
            {saving
              ? lang === 'ne'
                ? 'सेभ हुँदैछ...'
                : 'Saving...'
              : dirty
                ? lang === 'ne'
                  ? '● सेभ हुन बाँकी (Ctrl+S)'
                  : '● Unsaved edits (Ctrl+S)'
                : lang === 'ne'
                  ? `✓ V${project.versionNumber} सुरक्षित छ`
                  : `✓ Saved V${project.versionNumber}`}
          </span>
        </div>

        <div className="flex items-center gap-3">
          {/* Quick View Layout Buttons (Read Mode | Print Layout | Web Layout) */}
          <div className="flex items-center gap-0.5 bg-white/10 rounded px-1 py-0.5">
            <button
              type="button"
              onClick={() => updateConfig({ viewLayout: 'read' })}
              className={`px-1.5 py-0.5 rounded text-[10px] inline-flex items-center gap-1 ${
                config.viewLayout === 'read' ? 'bg-white text-[#2B579A] font-bold' : 'text-white/90 hover:bg-white/15'
              }`}
              title="Read Mode"
            >
              <BookOpen className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => updateConfig({ viewLayout: 'print' })}
              className={`px-1.5 py-0.5 rounded text-[10px] inline-flex items-center gap-1 ${
                config.viewLayout === 'print' ? 'bg-white text-[#2B579A] font-bold' : 'text-white/90 hover:bg-white/15'
              }`}
              title="Print Layout (1:1 Exact)"
            >
              <Printer className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => updateConfig({ viewLayout: 'web' })}
              className={`px-1.5 py-0.5 rounded text-[10px] inline-flex items-center gap-1 ${
                config.viewLayout === 'web' ? 'bg-white text-[#2B579A] font-bold' : 'text-white/90 hover:bg-white/15'
              }`}
              title="Web Layout"
            >
              <Monitor className="w-3 h-3" />
            </button>
          </div>

          {/* MS Word Zoom Slider (60% – 160%) */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => updateConfig({ zoomPct: Math.max(60, config.zoomPct - 10) })}
              className="px-1 hover:bg-white/15 rounded font-bold"
              title="Zoom Out"
            >
              −
            </button>
            <input
              type="range"
              min={60}
              max={160}
              step={5}
              value={config.zoomPct}
              onChange={(e) => updateConfig({ zoomPct: Number(e.target.value) })}
              className="w-20 accent-white cursor-pointer"
              aria-label="Zoom Percentage"
            />
            <button
              type="button"
              onClick={() => updateConfig({ zoomPct: Math.min(160, config.zoomPct + 10) })}
              className="px-1 hover:bg-white/15 rounded font-bold"
              title="Zoom In"
            >
              <Plus className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => updateConfig({ zoomPct: 100 })}
              className="font-mono text-[11px] min-w-[42px] text-right hover:underline"
              title="Reset to 100% 1:1"
            >
              {config.zoomPct}%
            </button>
          </div>
        </div>
      </footer>

      {/* AUTHENTIC MS WORD RIGHT-CLICK CONTEXT MENU + FLOATING MINI FORMATTING TOOLBAR */}
      {contextMenu && (
        <WordContextMenu
          lang={lang}
          x={contextMenu.x}
          y={contextMenu.y}
          onClose={() => setContextMenu(null)}
          onExecCommand={handleExecCommand}
          onCopyRich={() => void handleCopyRich()}
          onCut={() => void handleCutSelection()}
          onPastePlain={() => void handlePastePrompt()}
          onSetLineSpacing={(val) => {
            updateConfig({ lineSpacing: val });
            handleExecCommand('lineHeight', String(val));
          }}
          onInsertTable={() => handleInsertTable(3, 3)}
          onInsertCitation={openCitationModal}
          onInsertPageBreak={() =>
            handleInsertHtml(
              '<hr data-page-break="true" style="border:none;border-top:2px dashed #94A3B8;margin:18pt 0;page-break-after:always;" /><p><br/></p>'
            )
          }
          onAddComment={openCommentModal}
          onReadSelection={handleReadAloud}
        />
      )}

      {/* INLINE APA 7 CITATION INSERT MODAL (Zero window.prompt) */}
      {showCitationModal && (
        <div className="fixed inset-0 z-[90] bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-300 rounded-xl shadow-2xl w-full max-w-sm p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {lang === 'ne' ? 'APA 7 साइटेसन थप्नुहोस्' : 'Insert APA 7th Citation'}
              </h3>
              <button
                type="button"
                onClick={() => setShowCitationModal(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {lang === 'ne' ? 'लेखक (Author Surname)' : 'Author Surname(s)'}
                </label>
                <input
                  type="text"
                  value={citeAuthor}
                  onChange={(e) => setCiteAuthor(e.target.value)}
                  placeholder="e.g., Hair et al."
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded outline-none focus:border-[#2B579A]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {lang === 'ne' ? 'वर्ष (Year)' : 'Year'}
                  </label>
                  <input
                    type="text"
                    value={citeYear}
                    onChange={(e) => setCiteYear(e.target.value)}
                    placeholder="2024"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded outline-none focus:border-[#2B579A]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {lang === 'ne' ? 'पेज (ऐच्छिक)' : 'Page (Optional)'}
                  </label>
                  <input
                    type="text"
                    value={citePage}
                    onChange={(e) => setCitePage(e.target.value)}
                    placeholder="45"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded outline-none focus:border-[#2B579A]"
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowCitationModal(false)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded hover:bg-slate-50"
              >
                {lang === 'ne' ? 'रद्द' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={confirmInsertCitation}
                className="px-3 py-1.5 text-xs font-semibold bg-[#2B579A] hover:bg-[#1E447E] text-white rounded"
              >
                {lang === 'ne' ? 'साइटेसन राख्नुहोस्' : 'Insert Citation'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* INLINE REVIEW COMMENT MODAL (Zero window.prompt) */}
      {showCommentModal && (
        <div className="fixed inset-0 z-[90] bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-300 rounded-xl shadow-2xl w-full max-w-sm p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {lang === 'ne' ? 'नयाँ रिभ्यू कमेन्ट थप्नुहोस्' : 'Add Review Comment'}
              </h3>
              <button
                type="button"
                onClick={() => setShowCommentModal(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {commentQuote && (
              <div className="text-xs italic text-slate-600 bg-slate-50 border-l-2 border-[#2B579A] p-2 rounded">
                “{commentQuote}”
              </div>
            )}
            <textarea
              rows={3}
              value={commentDraft}
              onChange={(e) => setCommentDraft(e.target.value)}
              placeholder={
                lang === 'ne'
                  ? 'यहाँ आफ्नो सल्लाह वा रिभ्यू नोट लेख्नुहोस्...'
                  : 'Type your supervisor note or revision comment...'
              }
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded outline-none focus:border-[#2B579A]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCommentModal(false)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded hover:bg-slate-50"
              >
                {lang === 'ne' ? 'रद्द' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={confirmAddComment}
                className="px-3 py-1.5 text-xs font-semibold bg-[#2B579A] hover:bg-[#1E447E] text-white rounded"
              >
                {lang === 'ne' ? 'कमेन्ट सेभ गर्नुहोस्' : 'Save Comment'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Subtle Floating Confirmation Toast */}
      {toastMsg && (
        <div className="fixed bottom-10 left-1/2 -translate-x-1/2 z-[95] bg-slate-900 text-white text-xs font-medium px-4 py-2 rounded-lg shadow-xl border border-slate-700">
          {toastMsg}
        </div>
      )}
    </div>
  );
};
