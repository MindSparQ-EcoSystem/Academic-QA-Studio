import React, { useState } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  BookMarked,
  BookOpen,
  CaseSensitive,
  Check,
  Clipboard,
  Columns2,
  Columns3,
  Copy,
  Download,
  Eye,
  FileCheck2,
  FilePlus2,
  FileText,
  FolderOpen,
  Grid3X3,
  Hash,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  Image as ImageIcon,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Keyboard,
  LayoutGrid,
  Link2,
  List,
  ListOrdered,
  Lock,
  Maximize2,
  MessageSquare,
  MessageSquarePlus,
  Minus,
  Monitor,
  Paintbrush,
  Palette,
  PanelLeft,
  Pilcrow,
  Printer,
  Quote,
  Redo2,
  RefreshCw,
  RemoveFormatting,
  Replace,
  Ruler,
  Save,
  Scissors,
  Search,
  Sparkles,
  Square,
  Stamp,
  Strikethrough,
  Subscript,
  Superscript,
  Table as TableIcon,
  Type as TypeIcon,
  Underline,
  Undo2,
  Unlock,
  UserPlus,
  Volume2,
  X,
} from 'lucide-react';
import type { Lang } from '../shared/academicRules';
import { IconTooltipButton } from './IconTooltipButton';

export type WordRibbonTab =
  | 'File'
  | 'Home'
  | 'Insert'
  | 'Design'
  | 'Layout'
  | 'References'
  | 'Mailings'
  | 'Review'
  | 'View'
  | 'Help';

export interface WordEditorConfig {
  fontFamily: string;
  fontSizePt: number;
  lineSpacing: number;
  paperSize: 'a4' | 'letter';
  orientation: 'portrait' | 'landscape';
  marginPreset: 'lincoln' | 'apa7' | 'narrow' | 'wide';
  columns: 1 | 2 | 3;
  watermark: '' | 'DRAFT' | 'CONFIDENTIAL' | 'DO NOT COPY';
  pageColor: string;
  pageBorder: 'none' | 'box' | 'double';
  showRuler: boolean;
  showGridlines: boolean;
  showNavPane: boolean;
  showLineNumbers: boolean;
  showParagraphMarks: boolean;
  showComments: boolean;
  showAuditHighlights: boolean;
  trackChanges: boolean;
  readOnlyLock: boolean;
  viewLayout: 'print' | 'read' | 'web';
  focusMode: boolean;
  citationStyle: string;
  zoomPct: number;
  autoSave: boolean;
  indentLeftIn: number;
  spaceAfterPt: number;
}

interface WordRibbonProps {
  lang: Lang;
  fileName: string;
  versionNumber: number;
  wordCount: number;
  saving: boolean;
  dirty: boolean;
  activeTab: WordRibbonTab;
  onTabChange: (tab: WordRibbonTab) => void;
  config: WordEditorConfig;
  onConfigChange: (patch: Partial<WordEditorConfig>) => void;
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  onExecCommand: (cmd: string, value?: string) => void;
  onApplyStyle: (style: 'normal' | 'no_spacing' | 'h1' | 'h2' | 'h3' | 'title' | 'quote') => void;
  onChangeCase: (mode: 'upper' | 'lower' | 'title') => void;
  onCopyRich: () => void;
  onCutSelection: () => void;
  onPastePrompt: () => void;
  onSaveDraft: () => void;
  onExportDocx: () => void;
  onInsertTable: (rows: number, cols: number) => void;
  onInsertHtml: (html: string) => void;
  onUploadImage: (file: File) => void;
  onInsertCitation: () => void;
  onInsertToc: () => void;
  onAddComment: () => void;
  onToggleFindReplace: () => void;
  onReadAloud: () => void;
  speaking: boolean;
  onOpenFolderTab: () => void;
  onClose: () => void;
  copiedRich: boolean;
}

const TABS: WordRibbonTab[] = [
  'File',
  'Home',
  'Insert',
  'Design',
  'Layout',
  'References',
  'Mailings',
  'Review',
  'View',
  'Help',
];

const SYMBOLS = ['±', '≤', '≥', '≠', 'α', 'β', 'σ', 'μ', 'χ²', 'R²', 'η²', '—', '©', '™'];

const Sep = () => <div className="h-5 w-px bg-slate-200 mx-1 shrink-0" aria-hidden="true" />;

export const WordRibbon: React.FC<WordRibbonProps> = ({
  lang,
  fileName,
  versionNumber,
  wordCount,
  saving,
  dirty,
  activeTab,
  onTabChange,
  config,
  onConfigChange,
  onExecCommand,
  onApplyStyle,
  onChangeCase,
  onCopyRich,
  onCutSelection,
  onPastePrompt,
  onSaveDraft,
  onExportDocx,
  onInsertTable,
  onInsertHtml,
  onUploadImage,
  onInsertCitation,
  onInsertToc,
  onAddComment,
  onToggleFindReplace,
  onReadAloud,
  speaking,
  onOpenFolderTab,
  onClose,
  copiedRich,
}) => {
  const [showTablePicker, setShowTablePicker] = useState(false);
  const [tableHover, setTableHover] = useState({ r: 3, c: 3 });
  const [showSymbols, setShowSymbols] = useState(false);

  return (
    <header className="bg-white border-b border-slate-200 select-none shrink-0 font-sans text-slate-800 relative z-30">
      {/* Row 1: Ultra-Clean Unified Top Bar */}
      <div className="h-10 px-3 border-b border-slate-100 flex items-center justify-between gap-2">
        {/* Left: Document Identity + Minimal Quick Access Icons */}
        <div className="flex items-center gap-1.5 min-w-0 shrink-0">
          <div className="w-6 h-6 rounded bg-[#185ABD] text-white font-bold text-[11px] flex items-center justify-center shrink-0">
            W
          </div>
          <span
            className="text-xs font-semibold text-slate-900 truncate max-w-[140px] lg:max-w-[180px]"
            title={fileName}
          >
            {fileName}
          </span>
          <span className="text-[11px] font-mono text-slate-400">
            V{versionNumber}
            {dirty ? ' •' : ''}
          </span>

          <Sep />

          <IconTooltipButton
            label={
              config.autoSave
                ? lang === 'ne'
                  ? 'AutoSave चालु छ'
                  : 'AutoSave: ON'
                : lang === 'ne'
                  ? 'AutoSave बन्द छ'
                  : 'AutoSave: OFF'
            }
            active={config.autoSave}
            onClick={() => onConfigChange({ autoSave: !config.autoSave })}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${config.autoSave ? 'text-[#185ABD]' : ''}`} />
          </IconTooltipButton>

          <IconTooltipButton
            label={saving ? 'Saving...' : lang === 'ne' ? 'नयाँ भर्सन सेभ गर्नुहोस्' : 'Save New Version'}
            shortcut="Ctrl+S"
            active={dirty}
            disabled={saving}
            onClick={onSaveDraft}
          >
            <Save className={`w-3.5 h-3.5 ${dirty ? 'text-[#185ABD]' : ''}`} />
          </IconTooltipButton>

          <IconTooltipButton
            label={lang === 'ne' ? 'अन्डू' : 'Undo'}
            shortcut="Ctrl+Z"
            preserveFocus
            onClick={() => onExecCommand('undo')}
          >
            <Undo2 className="w-3.5 h-3.5" />
          </IconTooltipButton>

          <IconTooltipButton
            label={lang === 'ne' ? 'रिडू' : 'Redo'}
            shortcut="Ctrl+Y"
            preserveFocus
            onClick={() => onExecCommand('redo')}
          >
            <Redo2 className="w-3.5 h-3.5" />
          </IconTooltipButton>
        </div>

        {/* Center: Clean Borderless 10-Tab Strip */}
        <nav className="flex items-center gap-0.5 h-full" aria-label="Word Ribbon Tabs">
          {TABS.map((tab) => {
            const isActive = activeTab === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => onTabChange(tab)}
                className={`h-full px-2.5 text-xs transition-colors relative whitespace-nowrap ${
                  isActive
                    ? 'font-semibold text-[#185ABD] after:absolute after:bottom-0 after:left-2 after:right-2 after:h-[2px] after:bg-[#185ABD]'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                {tab}
              </button>
            );
          })}
        </nav>

        {/* Right: Minimal Icon-Only Primary Actions */}
        <div className="flex items-center gap-1 shrink-0">
          <IconTooltipButton
            label={lang === 'ne' ? 'खोज्नुहोस् र बदल्नुहोस्' : 'Find & Replace'}
            shortcut="Ctrl+H"
            onClick={onToggleFindReplace}
          >
            <Search className="w-3.5 h-3.5" />
          </IconTooltipButton>

          <IconTooltipButton
            label={
              copiedRich
                ? lang === 'ne'
                  ? 'MS Word फर्म्याटसहित कपी भयो ✓'
                  : 'Copied for MS Word ✓'
                : lang === 'ne'
                  ? 'MS Word मा पेस्ट गर्न फर्म्याटसहित कपी'
                  : 'Copy Formatted for MS Word'
            }
            tone={copiedRich ? 'success' : 'primary'}
            onClick={onCopyRich}
          >
            {copiedRich ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          </IconTooltipButton>

          <IconTooltipButton
            label={lang === 'ne' ? 'Word (.docx) डाउनलोड' : 'Download .docx'}
            onClick={onExportDocx}
          >
            <Download className="w-3.5 h-3.5" />
          </IconTooltipButton>

          <Sep />

          <IconTooltipButton
            label={lang === 'ne' ? 'प्रिभ्यू एडिटर बन्द गर्नुहोस्' : 'Close Editor'}
            shortcut="Esc"
            tone="danger"
            onClick={onClose}
          >
            <X className="w-4 h-4" />
          </IconTooltipButton>
        </div>
      </div>

      {/* Row 2: Slim 38px Minimal Icon-First Contextual Toolbar */}
      <div className="min-h-[38px] px-3 py-0.5 bg-[#F8F9FA] flex flex-wrap items-center gap-0.5">
        {/* FILE TAB */}
        {activeTab === 'File' && (
          <>
            <IconTooltipButton
              label={lang === 'ne' ? 'नयाँ सुरक्षित भर्सन सेभ' : 'Save New Version'}
              shortcut="Ctrl+S"
              tone="primary"
              disabled={saving}
              onClick={onSaveDraft}
            >
              <Save className="w-4 h-4" />
            </IconTooltipButton>
            <IconTooltipButton
              label={lang === 'ne' ? 'Word (.docx) डाउनलोड' : 'Export as Word (.docx)'}
              onClick={onExportDocx}
            >
              <Download className="w-4 h-4 text-emerald-700" />
            </IconTooltipButton>
            <IconTooltipButton
              label={lang === 'ne' ? 'MS Word फर्म्याटसहित कपी' : 'Copy Formatted for MS Word'}
              onClick={onCopyRich}
            >
              <Copy className="w-4 h-4 text-[#185ABD]" />
            </IconTooltipButton>
            <IconTooltipButton
              label={lang === 'ne' ? 'प्रिन्ट / PDF सेभ' : 'Print / Save PDF'}
              shortcut="Ctrl+P"
              onClick={() => window.print()}
            >
              <Printer className="w-4 h-4" />
            </IconTooltipButton>
            <IconTooltipButton
              label={lang === 'ne' ? 'MS Docs फोल्डर (भर्सन इतिहास)' : 'Open Document Folder (Versions)'}
              onClick={onOpenFolderTab}
            >
              <FolderOpen className="w-4 h-4 text-amber-600" />
            </IconTooltipButton>
            <Sep />
            <span className="text-xs text-slate-500 px-2">
              {fileName} · V{versionNumber} · {wordCount.toLocaleString()} words · Original V1 protected
            </span>
          </>
        )}

        {/* HOME TAB (Pure Minimal Icon Bar) */}
        {activeTab === 'Home' && (
          <>
            {/* Clipboard */}
            <IconTooltipButton label="Paste" shortcut="Ctrl+V" onClick={onPastePrompt}>
              <Clipboard className="w-3.5 h-3.5" />
            </IconTooltipButton>
            <IconTooltipButton label="Cut" shortcut="Ctrl+X" onClick={onCutSelection}>
              <Scissors className="w-3.5 h-3.5" />
            </IconTooltipButton>
            <IconTooltipButton label="Copy (MS Word Format)" shortcut="Ctrl+C" onClick={onCopyRich}>
              <Copy className="w-3.5 h-3.5 text-[#185ABD]" />
            </IconTooltipButton>
            <IconTooltipButton
              label="Clear Formatting"
              preserveFocus
              onClick={() => onExecCommand('removeFormat')}
            >
              <Paintbrush className="w-3.5 h-3.5" />
            </IconTooltipButton>

            <Sep />

            {/* Font Family & Size */}
            <select
              value={config.fontFamily}
              onChange={(e) => {
                onConfigChange({ fontFamily: e.target.value });
                onExecCommand('fontName', e.target.value);
              }}
              aria-label="Font Family"
              title="Font Family"
              className="h-7 px-2 text-xs border border-slate-200 rounded bg-white text-slate-800 w-36 focus:outline-none focus:border-[#185ABD]"
            >
              <option value="Times New Roman">Times New Roman</option>
              <option value="Aptos">Aptos</option>
              <option value="Calibri">Calibri</option>
              <option value="Arial">Arial</option>
              <option value="Georgia">Georgia</option>
              <option value="Cambria">Cambria</option>
              <option value="Garamond">Garamond</option>
            </select>

            <select
              value={config.fontSizePt}
              onChange={(e) => {
                const sz = Number(e.target.value);
                onConfigChange({ fontSizePt: sz });
                onExecCommand('fontSizePt', String(sz));
              }}
              aria-label="Font Size"
              title="Font Size (pt)"
              className="h-7 px-1.5 text-xs border border-slate-200 rounded bg-white text-slate-800 w-14 font-mono focus:outline-none focus:border-[#185ABD] ml-1"
            >
              {[9, 10, 11, 12, 13, 14, 16, 18, 20, 24, 28, 36].map((pt) => (
                <option key={pt} value={pt}>
                  {pt}
                </option>
              ))}
            </select>

            <Sep />

            {/* Character Formatting Icons */}
            <IconTooltipButton label="Bold" shortcut="Ctrl+B" preserveFocus onClick={() => onExecCommand('bold')}>
              <Bold className="w-3.5 h-3.5" />
            </IconTooltipButton>
            <IconTooltipButton label="Italic" shortcut="Ctrl+I" preserveFocus onClick={() => onExecCommand('italic')}>
              <Italic className="w-3.5 h-3.5" />
            </IconTooltipButton>
            <IconTooltipButton label="Underline" shortcut="Ctrl+U" preserveFocus onClick={() => onExecCommand('underline')}>
              <Underline className="w-3.5 h-3.5" />
            </IconTooltipButton>
            <IconTooltipButton label="Strikethrough" preserveFocus onClick={() => onExecCommand('strikeThrough')}>
              <Strikethrough className="w-3.5 h-3.5" />
            </IconTooltipButton>
            <IconTooltipButton label="Subscript" preserveFocus onClick={() => onExecCommand('subscript')}>
              <Subscript className="w-3.5 h-3.5" />
            </IconTooltipButton>
            <IconTooltipButton label="Superscript" preserveFocus onClick={() => onExecCommand('superscript')}>
              <Superscript className="w-3.5 h-3.5" />
            </IconTooltipButton>
            <IconTooltipButton label="Title Case" onClick={() => onChangeCase('title')}>
              <CaseSensitive className="w-3.5 h-3.5" />
            </IconTooltipButton>
            <IconTooltipButton
              label="Highlight Yellow"
              preserveFocus
              onClick={() => onExecCommand('hiliteColor', '#FEF08A')}
            >
              <Highlighter className="w-3.5 h-3.5 text-amber-600" />
            </IconTooltipButton>
            <div className="relative inline-flex items-center group">
              <label
                className="w-8 h-8 rounded-md hover:bg-slate-100 cursor-pointer inline-flex items-center justify-center relative"
                aria-label="Font Color"
              >
                <TypeIcon className="w-3.5 h-3.5 text-slate-800" />
                <input
                  type="color"
                  defaultValue="#000000"
                  onChange={(e) => onExecCommand('foreColor', e.target.value)}
                  className="absolute inset-0 opacity-0 cursor-pointer"
                />
                <span className="absolute bottom-1.5 left-2 right-2 h-0.5 bg-red-600 rounded-full" />
              </label>
              <span
                role="tooltip"
                className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-100 absolute top-full mt-1.5 left-1/2 -translate-x-1/2 z-[100] px-2.5 py-1 rounded-md bg-slate-900 text-white text-[11px] font-medium whitespace-nowrap shadow-lg"
              >
                Font Color
              </span>
            </div>

            <Sep />

            {/* Alignment & Lists */}
            <IconTooltipButton label="Align Left" preserveFocus onClick={() => onExecCommand('justifyLeft')}>
              <AlignLeft className="w-3.5 h-3.5" />
            </IconTooltipButton>
            <IconTooltipButton label="Center" preserveFocus onClick={() => onExecCommand('justifyCenter')}>
              <AlignCenter className="w-3.5 h-3.5" />
            </IconTooltipButton>
            <IconTooltipButton label="Align Right" preserveFocus onClick={() => onExecCommand('justifyRight')}>
              <AlignRight className="w-3.5 h-3.5" />
            </IconTooltipButton>
            <IconTooltipButton label="Justify" shortcut="Ctrl+J" preserveFocus onClick={() => onExecCommand('justifyFull')}>
              <AlignJustify className="w-3.5 h-3.5" />
            </IconTooltipButton>

            <Sep />

            <IconTooltipButton label="Bullets" preserveFocus onClick={() => onExecCommand('insertUnorderedList')}>
              <List className="w-3.5 h-3.5" />
            </IconTooltipButton>
            <IconTooltipButton label="Numbered List" preserveFocus onClick={() => onExecCommand('insertOrderedList')}>
              <ListOrdered className="w-3.5 h-3.5" />
            </IconTooltipButton>
            <IconTooltipButton label="Decrease Indent" preserveFocus onClick={() => onExecCommand('outdent')}>
              <IndentDecrease className="w-3.5 h-3.5" />
            </IconTooltipButton>
            <IconTooltipButton label="Increase Indent" preserveFocus onClick={() => onExecCommand('indent')}>
              <IndentIncrease className="w-3.5 h-3.5" />
            </IconTooltipButton>
            <select
              value={config.lineSpacing}
              onChange={(e) => {
                const v = Number(e.target.value);
                onConfigChange({ lineSpacing: v });
                onExecCommand('lineHeight', String(v));
              }}
              aria-label="Line Spacing"
              title="Line Spacing"
              className="h-7 px-1.5 text-[11px] border border-slate-200 rounded bg-white font-mono ml-0.5"
            >
              <option value={1.0}>1.0×</option>
              <option value={1.15}>1.15×</option>
              <option value={1.5}>1.5×</option>
              <option value={2.0}>2.0×</option>
              <option value={2.5}>2.5×</option>
            </select>
            <IconTooltipButton
              label="Show/Hide Paragraph Marks (¶)"
              active={config.showParagraphMarks}
              onClick={() => onConfigChange({ showParagraphMarks: !config.showParagraphMarks })}
            >
              <Pilcrow className="w-3.5 h-3.5" />
            </IconTooltipButton>

            <Sep />

            {/* Compact Heading Styles */}
            <IconTooltipButton label="Heading 1 (14pt Centered)" preserveFocus onClick={() => onApplyStyle('h1')}>
              <Heading1 className="w-3.5 h-3.5" />
            </IconTooltipButton>
            <IconTooltipButton label="Heading 2 (12pt Bold)" preserveFocus onClick={() => onApplyStyle('h2')}>
              <Heading2 className="w-3.5 h-3.5" />
            </IconTooltipButton>
            <IconTooltipButton label="Heading 3 (12pt Bold Italic)" preserveFocus onClick={() => onApplyStyle('h3')}>
              <Heading3 className="w-3.5 h-3.5" />
            </IconTooltipButton>
            <IconTooltipButton label="Normal Body Text" preserveFocus onClick={() => onApplyStyle('normal')}>
              <RemoveFormatting className="w-3.5 h-3.5" />
            </IconTooltipButton>

            <Sep />

            {/* Find / Read Aloud */}
            <IconTooltipButton label="Find & Replace" shortcut="Ctrl+H" onClick={onToggleFindReplace}>
              <Replace className="w-3.5 h-3.5" />
            </IconTooltipButton>
            <IconTooltipButton
              label={speaking ? 'Stop Reading' : 'Read Aloud'}
              active={speaking}
              onClick={onReadAloud}
            >
              {speaking ? <Square className="w-3.5 h-3.5 text-red-600" /> : <Volume2 className="w-3.5 h-3.5" />}
            </IconTooltipButton>
          </>
        )}

        {/* INSERT TAB (Pure Minimal Icon Bar) */}
        {activeTab === 'Insert' && (
          <>
            <IconTooltipButton
              label="Insert Cover Page"
              onClick={() =>
                onInsertHtml(
                  '<div style="text-align:center;margin:24pt 0;"><h1 style="font-size:16pt;font-weight:bold;">THESIS TITLE HERE</h1><p style="font-size:12pt;margin-top:12pt;">Submitted by: Student Name</p><p style="font-size:12pt;">Lincoln University College</p></div><hr data-page-break="true" style="border:none;border-top:2px dashed #94A3B8;margin:18pt 0;page-break-after:always;" />'
                )
              }
            >
              <FileText className="w-4 h-4 text-[#185ABD]" />
            </IconTooltipButton>
            <IconTooltipButton
              label="Insert Page Break"
              onClick={() =>
                onInsertHtml(
                  '<hr data-page-break="true" style="border:none;border-top:2px dashed #94A3B8;margin:18pt 0;page-break-after:always;" /><p style="line-height:1.5;"><br/></p>'
                )
              }
            >
              <FilePlus2 className="w-4 h-4" />
            </IconTooltipButton>

            <Sep />

            {/* Table Grid Picker */}
            <div className="relative">
              <IconTooltipButton
                label="Insert APA 7 Table Grid"
                active={showTablePicker}
                onClick={() => setShowTablePicker((v) => !v)}
              >
                <TableIcon className="w-4 h-4 text-[#185ABD]" />
              </IconTooltipButton>
              {showTablePicker && (
                <div className="absolute left-0 top-full mt-2 z-[95] bg-white border border-slate-200 rounded-lg shadow-xl p-2.5">
                  <div className="text-[11px] font-semibold text-slate-800 mb-1.5 whitespace-nowrap">
                    APA 7 Table ({tableHover.r} × {tableHover.c})
                  </div>
                  <div className="grid grid-cols-6 gap-1">
                    {Array.from({ length: 30 }, (_, idx) => {
                      const r = Math.floor(idx / 6) + 1;
                      const c = (idx % 6) + 1;
                      const active = r <= tableHover.r && c <= tableHover.c;
                      return (
                        <button
                          key={idx}
                          type="button"
                          onMouseEnter={() => setTableHover({ r, c })}
                          onClick={() => {
                            onInsertTable(r, c);
                            setShowTablePicker(false);
                          }}
                          className={`w-4 h-4 border rounded-xs ${
                            active ? 'bg-[#185ABD] border-[#185ABD]' : 'bg-slate-50 border-slate-300'
                          }`}
                        />
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Picture Upload Icon */}
            <div className="relative inline-flex items-center group">
              <label className="w-8 h-8 rounded-md hover:bg-slate-100 cursor-pointer inline-flex items-center justify-center text-emerald-700">
                <ImageIcon className="w-4 h-4" />
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) onUploadImage(f);
                    e.target.value = '';
                  }}
                />
              </label>
              <span
                role="tooltip"
                className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-100 absolute top-full mt-1.5 left-1/2 -translate-x-1/2 z-[100] px-2.5 py-1 rounded-md bg-slate-900 text-white text-[11px] font-medium whitespace-nowrap shadow-lg"
              >
                Insert Picture
              </span>
            </div>

            <IconTooltipButton
              label="Insert Conceptual Flowchart (SmartArt)"
              onClick={() =>
                onInsertHtml(
                  '<div data-flowchart="true" style="border:1px solid #CBD5E1;background:#F8FAFC;padding:10pt;margin:10pt 0;text-align:center;"><div style="font-size:10pt;font-weight:bold;color:#1E3A5F;margin-bottom:6pt;">Figure X: Conceptual Framework</div><span style="display:inline-block;padding:6pt 10pt;border:1px solid #1E293B;background:#FFF;">Independent Variable</span><span style="margin:0 6pt;font-weight:bold;">→</span><span style="display:inline-block;padding:6pt 10pt;border:1px solid #1E293B;background:#FFF;">Mediator</span><span style="margin:0 6pt;font-weight:bold;">→</span><span style="display:inline-block;padding:6pt 10pt;border:1px solid #1E293B;background:#FFF;">Dependent Variable</span></div>'
                )
              }
            >
              <LayoutGrid className="w-4 h-4 text-[#185ABD]" />
            </IconTooltipButton>

            <IconTooltipButton
              label="Insert Horizontal Divider"
              onClick={() =>
                onInsertHtml('<hr style="border:none;border-top:1px solid #334155;margin:10pt 0;" />')
              }
            >
              <Minus className="w-4 h-4" />
            </IconTooltipButton>

            <Sep />

            <IconTooltipButton
              label="Insert DOI Link"
              onClick={() =>
                onInsertHtml(
                  '<a href="https://doi.org/" style="color:#185ABD;text-decoration:underline;">https://doi.org/10.xxxx</a> '
                )
              }
            >
              <Link2 className="w-4 h-4 text-[#185ABD]" />
            </IconTooltipButton>
            <IconTooltipButton label="Add Review Comment" onClick={onAddComment}>
              <MessageSquarePlus className="w-4 h-4 text-emerald-700" />
            </IconTooltipButton>
            <IconTooltipButton
              label="Insert Text Box / Callout"
              onClick={() =>
                onInsertHtml(
                  `<div style="border:1px solid #94A3B8;background:#F8FAFC;padding:8pt;margin:8pt 0;font-style:italic;">Research Note (${new Date().toLocaleDateString()})</div>`
                )
              }
            >
              <Quote className="w-4 h-4" />
            </IconTooltipButton>

            <Sep />

            <IconTooltipButton
              label="Insert APA Statistical Equation (β, t, p, R²)"
              onClick={() =>
                onInsertHtml(
                  ' <em>β</em> = 0.45, <em>t</em> = 4.12, <em>p</em> &lt; .001, <em>R</em><sup>2</sup> = 0.54 '
                )
              }
            >
              <span className="font-serif font-bold text-sm text-[#185ABD]">π</span>
            </IconTooltipButton>

            <div className="relative">
              <IconTooltipButton
                label="Insert Academic Symbol"
                active={showSymbols}
                onClick={() => setShowSymbols((s) => !s)}
              >
                <span className="font-serif font-bold text-sm">Ω</span>
              </IconTooltipButton>
              {showSymbols && (
                <div className="absolute left-0 top-full mt-2 z-[95] bg-white border border-slate-200 rounded-lg shadow-xl p-2 flex flex-wrap gap-1 w-56">
                  {SYMBOLS.map((sym) => (
                    <button
                      key={sym}
                      type="button"
                      onClick={() => {
                        onInsertHtml(sym);
                        setShowSymbols(false);
                      }}
                      className="w-7 h-7 border border-slate-200 rounded hover:bg-sky-50 font-serif text-sm font-semibold"
                    >
                      {sym}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {/* DESIGN TAB */}
        {activeTab === 'Design' && (
          <>
            <select
              aria-label="Document Theme Preset"
              title="Document Theme Preset"
              defaultValue=""
              onChange={(e) => {
                const map: Record<string, { fontFamily: string; lineSpacing: number }> = {
                  lincoln: { fontFamily: 'Times New Roman', lineSpacing: 1.5 },
                  apa7: { fontFamily: 'Times New Roman', lineSpacing: 2.0 },
                  modern: { fontFamily: 'Aptos', lineSpacing: 1.5 },
                  georgia: { fontFamily: 'Georgia', lineSpacing: 1.5 },
                };
                if (map[e.target.value]) onConfigChange(map[e.target.value]);
              }}
              className="h-7 px-2 text-xs border border-slate-200 rounded bg-white text-slate-800"
            >
              <option value="" disabled>
                Theme Preset...
              </option>
              <option value="lincoln">Lincoln Thesis (TNR 1.5×)</option>
              <option value="apa7">APA 7 Standard (TNR 2.0×)</option>
              <option value="modern">Modern Clean (Aptos 1.5×)</option>
              <option value="georgia">Formal Serif (Georgia 1.5×)</option>
            </select>

            <Sep />

            <div className="inline-flex items-center gap-1" title="Page Watermark">
              <Stamp className="w-3.5 h-3.5 text-slate-500 ml-1" />
              <select
                value={config.watermark}
                onChange={(e) =>
                  onConfigChange({ watermark: e.target.value as WordEditorConfig['watermark'] })
                }
                aria-label="Watermark"
                className="h-7 px-2 text-xs border border-slate-200 rounded bg-white"
              >
                <option value="">No Watermark</option>
                <option value="DRAFT">DRAFT</option>
                <option value="CONFIDENTIAL">CONFIDENTIAL</option>
                <option value="DO NOT COPY">DO NOT COPY</option>
              </select>
            </div>

            <div className="inline-flex items-center gap-1 ml-1" title="Page Background Color">
              <Palette className="w-3.5 h-3.5 text-slate-500 ml-1" />
              <select
                value={config.pageColor}
                onChange={(e) => onConfigChange({ pageColor: e.target.value })}
                aria-label="Page Color"
                className="h-7 px-2 text-xs border border-slate-200 rounded bg-white"
              >
                <option value="#FFFFFF">White Paper</option>
                <option value="#FAF8F5">Warm Ivory</option>
                <option value="#F8FAFC">Soft Slate</option>
              </select>
            </div>

            <select
              value={config.pageBorder}
              onChange={(e) =>
                onConfigChange({ pageBorder: e.target.value as WordEditorConfig['pageBorder'] })
              }
              aria-label="Page Borders"
              title="Page Borders"
              className="h-7 px-2 text-xs border border-slate-200 rounded bg-white ml-1"
            >
              <option value="none">No Border</option>
              <option value="box">Thin Border</option>
              <option value="double">Double Formal Border</option>
            </select>
          </>
        )}

        {/* LAYOUT TAB */}
        {activeTab === 'Layout' && (
          <>
            <select
              value={config.marginPreset}
              onChange={(e) =>
                onConfigChange({ marginPreset: e.target.value as WordEditorConfig['marginPreset'] })
              }
              aria-label="Page Margins"
              title="Page Margins"
              className="h-7 px-2 text-xs border border-slate-200 rounded bg-white"
            >
              <option value="lincoln">Margins: Lincoln (1.5&quot; L)</option>
              <option value="apa7">Margins: APA 7 (1.0&quot;)</option>
              <option value="narrow">Margins: Narrow (0.5&quot;)</option>
              <option value="wide">Margins: Wide (2.0&quot;)</option>
            </select>

            <select
              value={config.orientation}
              onChange={(e) =>
                onConfigChange({ orientation: e.target.value as 'portrait' | 'landscape' })
              }
              aria-label="Page Orientation"
              title="Orientation"
              className="h-7 px-2 text-xs border border-slate-200 rounded bg-white ml-1"
            >
              <option value="portrait">Portrait</option>
              <option value="landscape">Landscape</option>
            </select>

            <select
              value={config.paperSize}
              onChange={(e) => onConfigChange({ paperSize: e.target.value as 'a4' | 'letter' })}
              aria-label="Paper Size"
              title="Paper Size"
              className="h-7 px-2 text-xs border border-slate-200 rounded bg-white ml-1"
            >
              <option value="a4">A4 (210×297mm)</option>
              <option value="letter">US Letter</option>
            </select>

            <Sep />

            <IconTooltipButton
              label="1 Column"
              active={config.columns === 1}
              onClick={() => onConfigChange({ columns: 1 })}
            >
              <FileText className="w-3.5 h-3.5" />
            </IconTooltipButton>
            <IconTooltipButton
              label="2 Columns"
              active={config.columns === 2}
              onClick={() => onConfigChange({ columns: 2 })}
            >
              <Columns2 className="w-3.5 h-3.5" />
            </IconTooltipButton>
            <IconTooltipButton
              label="3 Columns"
              active={config.columns === 3}
              onClick={() => onConfigChange({ columns: 3 })}
            >
              <Columns3 className="w-3.5 h-3.5" />
            </IconTooltipButton>

            <Sep />

            <IconTooltipButton
              label="Toggle Line Numbers"
              active={config.showLineNumbers}
              onClick={() => onConfigChange({ showLineNumbers: !config.showLineNumbers })}
            >
              <Hash className="w-3.5 h-3.5" />
            </IconTooltipButton>

            <div className="inline-flex items-center gap-1 ml-2 text-[11px] text-slate-500">
              <span>Indent:</span>
              <input
                type="number"
                min={0}
                max={2}
                step={0.25}
                value={config.indentLeftIn}
                onChange={(e) => onConfigChange({ indentLeftIn: Number(e.target.value) })}
                title="Left Indent (inches)"
                className="w-14 h-7 px-1.5 border border-slate-200 rounded bg-white font-mono text-slate-800"
              />
            </div>
          </>
        )}

        {/* REFERENCES TAB */}
        {activeTab === 'References' && (
          <>
            <IconTooltipButton label="Insert Table of Contents" onClick={onInsertToc}>
              <BookMarked className="w-4 h-4 text-[#185ABD]" />
            </IconTooltipButton>
            <IconTooltipButton
              label="Insert Footnote"
              onClick={() => onInsertHtml('<sup style="color:#185ABD;font-weight:bold;">[1]</sup> ')}
            >
              <span className="font-serif font-bold text-xs text-[#185ABD]">ab¹</span>
            </IconTooltipButton>

            <Sep />

            <IconTooltipButton
              label="Insert In-Text Citation (Author, Year)"
              tone="accent"
              onClick={onInsertCitation}
            >
              <Quote className="w-4 h-4" />
            </IconTooltipButton>

            <select
              value={config.citationStyle}
              onChange={(e) => onConfigChange({ citationStyle: e.target.value })}
              aria-label="Citation Style"
              title="Citation Style"
              className="h-7 px-2 text-xs border border-slate-200 rounded bg-white mx-1"
            >
              <option value="APA 7th">APA 7th</option>
              <option value="MLA 9th">MLA 9th</option>
              <option value="Chicago">Chicago</option>
              <option value="Harvard">Harvard</option>
              <option value="IEEE">IEEE</option>
            </select>

            <IconTooltipButton
              label="Insert APA 7 References Template"
              onClick={() =>
                onInsertHtml(
                  '<h1 style="text-align:center;font-weight:bold;font-size:14pt;margin-top:16pt;">References</h1><p style="padding-left:0.5in;text-indent:-0.5in;line-height:2.0;">Author, A. A. (2024). <em>Title of research article</em>. Journal Name, 12(3), 45–60. https://doi.org/10.xxxx</p>'
                )
              }
            >
              <BookOpen className="w-4 h-4" />
            </IconTooltipButton>

            <IconTooltipButton
              label="Insert APA Table Caption"
              onClick={() =>
                onInsertHtml(
                  '<p style="font-weight:bold;margin-bottom:2pt;">Table 4.1</p><p style="font-style:italic;margin-bottom:6pt;">Descriptive Statistics and Reliability Summary</p>'
                )
              }
            >
              <FileCheck2 className="w-4 h-4" />
            </IconTooltipButton>
          </>
        )}

        {/* MAILINGS TAB */}
        {activeTab === 'Mailings' && (
          <>
            {[
              { label: 'Insert «Student Name»', val: '<strong>[Student Full Name]</strong> ' },
              { label: 'Insert «University»', val: '<strong>Lincoln University College</strong> ' },
              { label: 'Insert «Supervisor»', val: '<strong>Dr. [Supervisor Name]</strong> ' },
              { label: 'Insert «Submission Date»', val: `<strong>${new Date().toLocaleDateString()}</strong> ` },
            ].map((fld) => (
              <IconTooltipButton
                key={fld.label}
                label={fld.label}
                onClick={() => onInsertHtml(fld.val)}
              >
                <UserPlus className="w-3.5 h-3.5" />
              </IconTooltipButton>
            ))}
            <span className="text-xs text-slate-400 ml-2">
              Hover icons to insert academic thesis merge fields
            </span>
          </>
        )}

        {/* REVIEW TAB */}
        {activeTab === 'Review' && (
          <>
            <IconTooltipButton
              label={
                config.showAuditHighlights
                  ? 'Hide APA Audit Mistakes'
                  : 'Show APA Audit Mistakes'
              }
              active={config.showAuditHighlights}
              onClick={() => onConfigChange({ showAuditHighlights: !config.showAuditHighlights })}
            >
              <Sparkles className="w-4 h-4" />
            </IconTooltipButton>
            <IconTooltipButton
              label={speaking ? 'Stop Read Aloud' : 'Read Aloud'}
              active={speaking}
              onClick={onReadAloud}
            >
              {speaking ? <Square className="w-3.5 h-3.5 text-red-600" /> : <Volume2 className="w-4 h-4" />}
            </IconTooltipButton>

            <Sep />

            <IconTooltipButton label="Add New Comment" onClick={onAddComment}>
              <MessageSquarePlus className="w-4 h-4 text-emerald-700" />
            </IconTooltipButton>
            <IconTooltipButton
              label="Toggle Comments Panel"
              active={config.showComments}
              onClick={() => onConfigChange({ showComments: !config.showComments })}
            >
              <MessageSquare className="w-4 h-4" />
            </IconTooltipButton>

            <Sep />

            <IconTooltipButton
              label={config.trackChanges ? 'Track Changes: ON' : 'Track Changes: OFF'}
              active={config.trackChanges}
              onClick={() => onConfigChange({ trackChanges: !config.trackChanges })}
            >
              <Eye className="w-4 h-4" />
            </IconTooltipButton>
            <IconTooltipButton
              label={config.readOnlyLock ? 'Unlock Editing' : 'Lock (Read-Only)'}
              active={config.readOnlyLock}
              onClick={() => onConfigChange({ readOnlyLock: !config.readOnlyLock })}
            >
              {config.readOnlyLock ? (
                <Lock className="w-4 h-4 text-red-600" />
              ) : (
                <Unlock className="w-4 h-4" />
              )}
            </IconTooltipButton>
          </>
        )}

        {/* VIEW TAB */}
        {activeTab === 'View' && (
          <>
            <IconTooltipButton
              label="Print Layout (Exact A4/Letter)"
              active={config.viewLayout === 'print'}
              onClick={() => onConfigChange({ viewLayout: 'print' })}
            >
              <Printer className="w-4 h-4" />
            </IconTooltipButton>
            <IconTooltipButton
              label="Read Mode"
              active={config.viewLayout === 'read'}
              onClick={() => onConfigChange({ viewLayout: 'read' })}
            >
              <BookOpen className="w-4 h-4" />
            </IconTooltipButton>
            <IconTooltipButton
              label="Web Layout"
              active={config.viewLayout === 'web'}
              onClick={() => onConfigChange({ viewLayout: 'web' })}
            >
              <Monitor className="w-4 h-4" />
            </IconTooltipButton>
            <IconTooltipButton
              label={config.focusMode ? 'Exit Focus Mode' : 'Focus Mode'}
              active={config.focusMode}
              onClick={() => onConfigChange({ focusMode: !config.focusMode })}
            >
              <Maximize2 className="w-4 h-4" />
            </IconTooltipButton>

            <Sep />

            <IconTooltipButton
              label="Toggle Inch Ruler"
              active={config.showRuler}
              onClick={() => onConfigChange({ showRuler: !config.showRuler })}
            >
              <Ruler className="w-4 h-4" />
            </IconTooltipButton>
            <IconTooltipButton
              label="Toggle Gridlines"
              active={config.showGridlines}
              onClick={() => onConfigChange({ showGridlines: !config.showGridlines })}
            >
              <Grid3X3 className="w-4 h-4" />
            </IconTooltipButton>
            <IconTooltipButton
              label="Toggle Navigation Pane"
              active={config.showNavPane}
              onClick={() => onConfigChange({ showNavPane: !config.showNavPane })}
            >
              <PanelLeft className="w-4 h-4" />
            </IconTooltipButton>

            <Sep />

            <select
              value={config.zoomPct}
              onChange={(e) => onConfigChange({ zoomPct: Number(e.target.value) })}
              aria-label="Zoom"
              title="Zoom Level"
              className="h-7 px-2 text-xs font-mono border border-slate-200 rounded bg-white"
            >
              {[75, 90, 100, 115, 125, 150].map((z) => (
                <option key={z} value={z}>
                  {z}%
                </option>
              ))}
            </select>
          </>
        )}

        {/* HELP TAB */}
        {activeTab === 'Help' && (
          <div className="flex items-center gap-3 text-xs text-slate-600 px-1">
            <Keyboard className="w-4 h-4 text-[#185ABD] shrink-0" />
            <span>
              <code>Ctrl+B</code> Bold · <code>Ctrl+I</code> Italic · <code>Ctrl+U</code> Underline ·{' '}
              <code>Ctrl+S</code> Save · <code>Ctrl+H</code> Find/Replace ·{' '}
              <code>Right-Click</code> Word Context Menu
            </span>
          </div>
        )}
      </div>
    </header>
  );
};
