import React, { useEffect, useRef } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  Bold,
  BookOpen,
  Clipboard,
  Copy,
  FilePlus2,
  Highlighter,
  Italic,
  List,
  MessageSquarePlus,
  RemoveFormatting,
  Scissors,
  Table as TableIcon,
  Underline,
  Volume2,
} from 'lucide-react';
import type { Lang } from '../shared/academicRules';

interface WordContextMenuProps {
  lang: Lang;
  x: number;
  y: number;
  onClose: () => void;
  onExecCommand: (cmd: string, value?: string) => void;
  onCopyRich: () => void;
  onCut: () => void;
  onPastePlain: () => void;
  onSetLineSpacing: (val: number) => void;
  onInsertTable: () => void;
  onInsertCitation: () => void;
  onInsertPageBreak: () => void;
  onAddComment: () => void;
  onReadSelection: () => void;
}

export const WordContextMenu: React.FC<WordContextMenuProps> = ({
  lang,
  x,
  y,
  onClose,
  onExecCommand,
  onCopyRich,
  onCut,
  onPastePlain,
  onSetLineSpacing,
  onInsertTable,
  onInsertCitation,
  onInsertPageBreak,
  onAddComment,
  onReadSelection,
}) => {
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [onClose]);

  // Keep menu inside viewport bounds cleanly
  const safeX = Math.min(x, typeof window !== 'undefined' ? window.innerWidth - 280 : x);
  const safeY = Math.min(y, typeof window !== 'undefined' ? window.innerHeight - 380 : y);

  const runAndClose = (fn: () => void) => {
    fn();
    onClose();
  };

  return (
    <div
      ref={menuRef}
      style={{ top: `${Math.max(10, safeY)}px`, left: `${Math.max(10, safeX)}px` }}
      className="fixed z-[80] space-y-1.5 font-sans select-none"
    >
      {/* Authentic MS Word Floating Mini Formatting Toolbar */}
      <div className="bg-white border border-slate-300 rounded-lg shadow-lg px-2 py-1.5 flex items-center gap-0.5">
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            runAndClose(() => onExecCommand('bold'));
          }}
          className="p-1.5 rounded hover:bg-slate-100"
          title="Bold"
        >
          <Bold className="w-3.5 h-3.5 text-slate-900" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            runAndClose(() => onExecCommand('italic'));
          }}
          className="p-1.5 rounded hover:bg-slate-100"
          title="Italic"
        >
          <Italic className="w-3.5 h-3.5 text-slate-900" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            runAndClose(() => onExecCommand('underline'));
          }}
          className="p-1.5 rounded hover:bg-slate-100"
          title="Underline"
        >
          <Underline className="w-3.5 h-3.5 text-slate-900" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            runAndClose(() => onExecCommand('hiliteColor', '#FEF08A'));
          }}
          className="p-1.5 rounded hover:bg-yellow-100"
          title="Highlight"
        >
          <Highlighter className="w-3.5 h-3.5 text-amber-600" />
        </button>
        <div className="h-4 w-px bg-slate-200 mx-0.5" />
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            runAndClose(() => onExecCommand('justifyLeft'));
          }}
          className="p-1.5 rounded hover:bg-slate-100"
          title="Align Left"
        >
          <AlignLeft className="w-3.5 h-3.5 text-slate-700" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            runAndClose(() => onExecCommand('justifyCenter'));
          }}
          className="p-1.5 rounded hover:bg-slate-100"
          title="Center"
        >
          <AlignCenter className="w-3.5 h-3.5 text-slate-700" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            runAndClose(() => onExecCommand('justifyFull'));
          }}
          className="p-1.5 rounded hover:bg-slate-100"
          title="Justify"
        >
          <AlignJustify className="w-3.5 h-3.5 text-slate-700" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            runAndClose(() => onExecCommand('insertUnorderedList'));
          }}
          className="p-1.5 rounded hover:bg-slate-100"
          title="Bullets"
        >
          <List className="w-3.5 h-3.5 text-slate-700" />
        </button>
      </div>

      {/* Authentic MS Word Right-Click Menu */}
      <div className="w-64 bg-white border border-slate-300 rounded-lg shadow-xl py-1.5 text-xs text-slate-800">
        <button
          type="button"
          onClick={() => runAndClose(onCut)}
          className="w-full px-3 py-1.5 hover:bg-[#E1ECFA] flex items-center justify-between"
        >
          <span className="inline-flex items-center gap-2">
            <Scissors className="w-3.5 h-3.5 text-slate-600" />
            {lang === 'ne' ? 'कट (Cut)' : 'Cut'}
          </span>
          <span className="text-[10px] text-slate-400">Ctrl+X</span>
        </button>

        <button
          type="button"
          onClick={() => runAndClose(onCopyRich)}
          className="w-full px-3 py-1.5 hover:bg-[#E1ECFA] flex items-center justify-between font-medium text-[#185ABD]"
        >
          <span className="inline-flex items-center gap-2">
            <Copy className="w-3.5 h-3.5" />
            {lang === 'ne' ? 'कपी (MS Word फर्म्याट)' : 'Copy (Keep MS Word Format)'}
          </span>
          <span className="text-[10px] text-slate-400">Ctrl+C</span>
        </button>

        <button
          type="button"
          onClick={() => runAndClose(onPastePlain)}
          className="w-full px-3 py-1.5 hover:bg-[#E1ECFA] flex items-center justify-between"
        >
          <span className="inline-flex items-center gap-2">
            <Clipboard className="w-3.5 h-3.5 text-amber-700" />
            {lang === 'ne' ? 'पेस्ट गर्नुहोस् (Paste)' : 'Paste from Clipboard'}
          </span>
          <span className="text-[10px] text-slate-400">Ctrl+V</span>
        </button>

        <div className="my-1 border-t border-slate-200" />

        <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
          {lang === 'ne' ? 'लाइन स्पेसिङ (Line Spacing)' : 'Paragraph Spacing'}
        </div>
        <div className="px-3 pb-1 flex items-center gap-1">
          {[1.0, 1.5, 2.0].map((sp) => (
            <button
              key={sp}
              type="button"
              onClick={() => runAndClose(() => onSetLineSpacing(sp))}
              className="flex-1 py-1 text-[11px] font-mono font-semibold border border-slate-200 rounded hover:bg-[#E1ECFA] hover:border-[#185ABD]"
            >
              {sp.toFixed(1)}x
            </button>
          ))}
        </div>

        <div className="my-1 border-t border-slate-200" />

        <button
          type="button"
          onClick={() => runAndClose(onInsertTable)}
          className="w-full px-3 py-1.5 hover:bg-[#E1ECFA] flex items-center gap-2"
        >
          <TableIcon className="w-3.5 h-3.5 text-[#185ABD]" />
          {lang === 'ne' ? 'APA 7 टेबल राख्नुहोस् (3×3)' : 'Insert APA 7 Table (3×3)'}
        </button>

        <button
          type="button"
          onClick={() => runAndClose(onInsertCitation)}
          className="w-full px-3 py-1.5 hover:bg-[#E1ECFA] flex items-center gap-2"
        >
          <BookOpen className="w-3.5 h-3.5 text-emerald-700" />
          {lang === 'ne' ? 'Citation जोड्नुहोस् (Author, Year)' : 'Insert Citation (Author, Year)'}
        </button>

        <button
          type="button"
          onClick={() => runAndClose(onInsertPageBreak)}
          className="w-full px-3 py-1.5 hover:bg-[#E1ECFA] flex items-center gap-2"
        >
          <FilePlus2 className="w-3.5 h-3.5 text-slate-600" />
          {lang === 'ne' ? 'नयाँ पेज ब्रेक (Page Break)' : 'Insert Page Break'}
        </button>

        <button
          type="button"
          onClick={() => runAndClose(onAddComment)}
          className="w-full px-3 py-1.5 hover:bg-[#E1ECFA] flex items-center gap-2"
        >
          <MessageSquarePlus className="w-3.5 h-3.5 text-emerald-700" />
          {lang === 'ne' ? 'नयाँ कमेन्ट थप्नुहोस्' : 'New Comment'}
        </button>

        <div className="my-1 border-t border-slate-200" />

        <button
          type="button"
          onClick={() => runAndClose(() => onExecCommand('removeFormat'))}
          className="w-full px-3 py-1.5 hover:bg-[#E1ECFA] flex items-center gap-2"
        >
          <RemoveFormatting className="w-3.5 h-3.5 text-rose-600" />
          {lang === 'ne' ? 'फर्म्याटिङ हटाउनुहोस्' : 'Clear Formatting'}
        </button>

        <button
          type="button"
          onClick={() => runAndClose(onReadSelection)}
          className="w-full px-3 py-1.5 hover:bg-[#E1ECFA] flex items-center gap-2"
        >
          <Volume2 className="w-3.5 h-3.5 text-[#185ABD]" />
          {lang === 'ne' ? 'चयन गरिएको पाठ सुन्नुहोस्' : 'Read Aloud'}
        </button>

        <button
          type="button"
          onClick={() => runAndClose(() => onExecCommand('selectAll'))}
          className="w-full px-3 py-1.5 hover:bg-[#E1ECFA] flex items-center justify-between"
        >
          <span>{lang === 'ne' ? 'सबै चयन गर्नुहोस्' : 'Select All'}</span>
          <span className="text-[10px] text-slate-400">Ctrl+A</span>
        </button>
      </div>
    </div>
  );
};
