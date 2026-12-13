import type {
  DocParagraphBlock,
  DocRun,
  DocTableCell,
  DocumentBlock,
} from '../types';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderRunHtml(r: DocRun, strictTnr12: boolean, isH1 = false): string {
  const family = strictTnr12
    ? 'Times New Roman, Times, serif'
    : r.fontFamily
      ? `${r.fontFamily}, Times New Roman, serif`
      : 'Times New Roman, Times, serif';
  const sizePt = strictTnr12 ? (isH1 ? 14 : 12) : r.fontSizePt || 12;

  let content = escapeHtml(r.text);
  if (r.bold) content = `<strong>${content}</strong>`;
  if (r.italic) content = `<em>${content}</em>`;
  if (r.underline) content = `<u>${content}</u>`;
  if (r.superscript) content = `<sup>${content}</sup>`;
  if (r.subscript) content = `<sub>${content}</sub>`;

  return `<span style="font-family:${family};font-size:${sizePt}pt;">${content}</span>`;
}

function renderParagraphHtml(
  p: DocParagraphBlock,
  strictTnr12: boolean,
  inTable = false
): string {
  if (p.isSpacer || p.runs.length === 0) {
    return `<p style="margin:0;line-height:${inTable ? 0.6 : 0.85};"><br/></p>`;
  }

  const align = p.align || 'left';
  const lh = inTable ? 1.25 : p.lineHeight || 1.5;
  const mt = p.spaceBeforePt
    ? `${Math.min(14, p.spaceBeforePt)}pt`
    : p.headingLevel === 1
      ? '10pt'
      : p.headingLevel === 2
        ? '8pt'
        : '0';
  const mb = inTable
    ? '2pt'
    : p.spaceAfterPt !== undefined
      ? `${Math.min(10, p.spaceAfterPt)}pt`
      : '4pt';
  const indent = p.firstLineIndentIn && !inTable ? `${p.firstLineIndentIn}in` : '0';
  const ml = p.leftIndentIn && !inTable ? `${p.leftIndentIn}in` : '0';

  const tag =
    p.headingLevel === 1
      ? 'h1'
      : p.headingLevel === 2
        ? 'h2'
        : p.headingLevel === 3
          ? 'h3'
          : 'p';

  const prefix = p.listPrefix ? `<span>${escapeHtml(p.listPrefix)} </span>` : '';
  const runsHtml = p.runs.map((r) => renderRunHtml(r, strictTnr12, p.headingLevel === 1)).join('');

  return `<${tag} data-block-id="${escapeHtml(p.id)}" style="text-align:${align};line-height:${lh};margin-top:${mt};margin-bottom:${mb};text-indent:${indent};margin-left:${ml};font-family:Times New Roman,Times,serif;font-size:${p.headingLevel === 1 ? '14pt' : '12pt'};">${prefix}${runsHtml}</${tag}>`;
}

/**
 * Converts structured DocumentBlock[] into clean MS Word / Google Docs-compatible rich HTML
 * so editing in the browser AND pasting into MS Word / Google Docs preserves bold, italic,
 * underline, alignments, indents, tables, images, and flowcharts verbatim!
 */
export function blocksToEditableHtml(
  blocks: DocumentBlock[],
  plainFallback: string,
  strictTnr12 = true
): string {
  const rawEffective: DocumentBlock[] =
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

  // Collapse consecutive empty spacer paragraphs so documents never show bloated empty voids
  const effective = rawEffective.filter((blk, i, arr) => {
    const isBlank = blk.type === 'paragraph' && (blk.isSpacer || blk.runs.length === 0);
    if (!isBlank) return true;
    if (i === 0 || i === arr.length - 1) return false;
    const prev = arr[i - 1];
    const prevBlank = prev?.type === 'paragraph' && (prev.isSpacer || prev.runs.length === 0);
    return !prevBlank;
  });

  return effective
    .map((block) => {
      if (block.type === 'paragraph') {
        return renderParagraphHtml(block, strictTnr12, false);
      }
      if (block.type === 'pageBreak') {
        return `<hr data-page-break="true" style="border:none;border-top:2px dashed #94A3B8;margin:12pt 0;page-break-after:always;" />`;
      }
      if (block.type === 'table') {
        const rowsHtml = block.rows
          .map((row, rIdx) => {
            const borderBottom =
              rIdx === 0 ? '1px solid #0F172A' : '1px solid #E2E8F0';
            const cellsHtml = row
              .map((cell) => {
                const cellTag = cell.isHeader || rIdx === 0 ? 'th' : 'td';
                const colSpanAttr = cell.colSpan && cell.colSpan > 1 ? ` colspan="${cell.colSpan}"` : '';
                const inner = cell.paragraphs
                  .map((cp) => renderParagraphHtml(cp, strictTnr12, true))
                  .join('');
                return `<${cellTag}${colSpanAttr} style="padding:4pt 6pt;text-align:left;vertical-align:top;border-bottom:${borderBottom};font-weight:${
                  cell.isHeader || rIdx === 0 ? '700' : '400'
                };">${inner}</${cellTag}>`;
              })
              .join('');
            return `<tr>${cellsHtml}</tr>`;
          })
          .join('');
        return `<table data-block-id="${escapeHtml(block.id)}" style="width:100%;border-collapse:collapse;border-top:2px solid #0F172A;border-bottom:2px solid #0F172A;margin:10pt 0;font-family:Times New Roman,Times,serif;font-size:11.5pt;"><tbody>${rowsHtml}</tbody></table>`;
      }
      if (block.type === 'image') {
        const align = block.align || 'center';
        const wStyle = block.widthPx ? `width:${block.widthPx}px;max-width:100%;` : 'max-width:100%;';
        const caption = block.alt
          ? `<figcaption style="font-style:italic;font-size:11pt;color:#334155;margin-top:4pt;">${escapeHtml(block.alt)}</figcaption>`
          : '';
        return `<figure data-block-id="${escapeHtml(block.id)}" style="text-align:${align};margin:12pt 0;"><img src="${block.dataUrl}" alt="${escapeHtml(
          block.alt || 'Thesis Figure'
        )}" style="${wStyle}border:1px solid #CBD5E1;padding:2px;background:#FFFFFF;" />${caption}</figure>`;
      }
      if (block.type === 'flowchart') {
        const nodesHtml = block.nodes
          .map(
            (n) =>
              `<span style="display:inline-block;padding:6pt 10pt;border:1px solid #1E293B;background:#FFFFFF;margin:3pt;font-family:Times New Roman,Times,serif;font-size:11pt;">${escapeHtml(n)}</span>`
          )
          .join('<span style="margin:0 4pt;font-weight:bold;">→</span>');
        return `<div data-flowchart="true" data-block-id="${escapeHtml(
          block.id
        )}" style="border:1px solid #CBD5E1;background:#F8FAFC;padding:10pt;margin:12pt 0;text-align:center;"><div style="font-size:10pt;font-weight:bold;color:#1E3A5F;margin-bottom:6pt;">${escapeHtml(
          block.title || 'Conceptual Framework / Flowchart'
        )}</div><div>${nodesHtml}</div></div>`;
      }
      return '';
    })
    .join('\n');
}

function extractRunsFromElement(
  el: Node,
  inherited: {
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
    superscript?: boolean;
    subscript?: boolean;
    fontFamily?: string;
    fontSizePt?: number;
  } = {}
): DocRun[] {
  if (el.nodeType === Node.TEXT_NODE) {
    const txt = el.textContent || '';
    if (!txt) return [];
    return [
      {
        text: txt,
        bold: inherited.bold || undefined,
        italic: inherited.italic || undefined,
        underline: inherited.underline || undefined,
        superscript: inherited.superscript || undefined,
        subscript: inherited.subscript || undefined,
        fontFamily: inherited.fontFamily,
        fontSizePt: inherited.fontSizePt,
      },
    ];
  }

  if (el.nodeType !== Node.ELEMENT_NODE) return [];
  const elem = el as HTMLElement;
  const tag = elem.tagName.toLowerCase();
  if (tag === 'br') return [];

  const nextStyle = { ...inherited };
  if (tag === 'b' || tag === 'strong' || elem.style.fontWeight === 'bold' || Number(elem.style.fontWeight) >= 600) {
    nextStyle.bold = true;
  }
  if (tag === 'i' || tag === 'em' || elem.style.fontStyle === 'italic') {
    nextStyle.italic = true;
  }
  if (tag === 'u' || (elem.style.textDecoration || '').includes('underline')) {
    nextStyle.underline = true;
  }
  if (tag === 'sup') nextStyle.superscript = true;
  if (tag === 'sub') nextStyle.subscript = true;
  if (elem.style.fontFamily) {
    nextStyle.fontFamily = elem.style.fontFamily.split(',')[0].replace(/['"]/g, '').trim();
  }
  if (elem.style.fontSize && elem.style.fontSize.endsWith('pt')) {
    const parsed = parseFloat(elem.style.fontSize);
    if (Number.isFinite(parsed)) nextStyle.fontSizePt = parsed;
  }

  const out: DocRun[] = [];
  elem.childNodes.forEach((child) => {
    out.push(...extractRunsFromElement(child, nextStyle));
  });
  return out;
}

/**
 * Converts edited contentEditable DOM back into structured DocumentBlock[] and clean plainText
 * so saving to PostgreSQL and exporting to .docx preserve every formatting change!
 */
export function editableHtmlToBlocks(rootEl: HTMLElement): {
  blocks: DocumentBlock[];
  plainText: string;
} {
  const blocks: DocumentBlock[] = [];
  const plainLines: string[] = [];
  let counter = 0;

  const parseParagraphNode = (node: HTMLElement): DocParagraphBlock => {
    counter++;
    const tag = node.tagName.toLowerCase();
    const headingLevel: 1 | 2 | 3 | undefined =
      tag === 'h1' ? 1 : tag === 'h2' ? 2 : tag === 'h3' ? 3 : undefined;
    const runs = extractRunsFromElement(node);
    const alignRaw = node.style.textAlign;
    const align =
      alignRaw === 'center' || alignRaw === 'right' || alignRaw === 'justify'
        ? alignRaw
        : 'left';
    const lhNum = parseFloat(node.style.lineHeight);
    const lineHeight = Number.isFinite(lhNum) && lhNum >= 1 && lhNum <= 3 ? lhNum : 1.5;

    const text = runs.map((r) => r.text).join('').trim();
    return {
      type: 'paragraph',
      id: node.getAttribute('data-block-id') || `ed-p-${counter}`,
      runs,
      align,
      headingLevel,
      lineHeight,
      isSpacer: !text,
    };
  };

  rootEl.childNodes.forEach((child) => {
    if (child.nodeType === Node.TEXT_NODE) {
      const txt = (child.textContent || '').trim();
      if (txt) {
        counter++;
        blocks.push({
          type: 'paragraph',
          id: `ed-txt-${counter}`,
          runs: [{ text: txt, fontFamily: 'Times New Roman', fontSizePt: 12 }],
          lineHeight: 1.5,
        });
        plainLines.push(txt);
      }
      return;
    }

    if (child.nodeType !== Node.ELEMENT_NODE) return;
    const elem = child as HTMLElement;
    const tag = elem.tagName.toLowerCase();

    if (tag === 'hr' || elem.getAttribute('data-page-break') === 'true') {
      counter++;
      blocks.push({ type: 'pageBreak', id: `ed-pb-${counter}` });
      return;
    }

    if (tag === 'table') {
      counter++;
      const rows: DocTableCell[][] = [];
      elem.querySelectorAll('tr').forEach((tr, rIdx) => {
        const rowCells: DocTableCell[] = [];
        const rowPlain: string[] = [];
        tr.querySelectorAll('th, td').forEach((tdEl) => {
          const td = tdEl as HTMLElement;
          const runs = extractRunsFromElement(td);
          const cellText = runs.map((r) => r.text).join('').trim();
          rowPlain.push(cellText);
          rowCells.push({
            isHeader: td.tagName.toLowerCase() === 'th' || rIdx === 0,
            colSpan: td.getAttribute('colspan') ? Number(td.getAttribute('colspan')) : undefined,
            paragraphs: [
              {
                type: 'paragraph',
                id: `ed-tc-${counter}-${rIdx}-${rowCells.length}`,
                runs,
                lineHeight: 1.3,
              },
            ],
          });
        });
        if (rowCells.length > 0) {
          rows.push(rowCells);
          plainLines.push(rowPlain.join(' | '));
        }
      });
      if (rows.length > 0) {
        blocks.push({
          type: 'table',
          id: elem.getAttribute('data-block-id') || `ed-tbl-${counter}`,
          rows,
        });
      }
      return;
    }

    if (tag === 'figure' || tag === 'img') {
      const img = tag === 'img' ? (elem as HTMLImageElement) : elem.querySelector('img');
      if (img && img.src) {
        counter++;
        const caption = elem.querySelector('figcaption')?.textContent?.trim() || img.alt || '';
        blocks.push({
          type: 'image',
          id: elem.getAttribute('data-block-id') || `ed-img-${counter}`,
          dataUrl: img.src,
          alt: caption || undefined,
          align: 'center',
        });
        if (caption) plainLines.push(caption);
        return;
      }
    }

    if (tag === 'ul' || tag === 'ol') {
      elem.querySelectorAll('li').forEach((li, liIdx) => {
        counter++;
        const runs = extractRunsFromElement(li);
        const prefix = tag === 'ol' ? `${liIdx + 1}.` : '•';
        const txt = runs.map((r) => r.text).join('').trim();
        blocks.push({
          type: 'paragraph',
          id: `ed-li-${counter}`,
          runs,
          listPrefix: prefix,
          lineHeight: 1.5,
        });
        if (txt) plainLines.push(`${prefix} ${txt}`);
      });
      return;
    }

    const pBlock = parseParagraphNode(elem);
    blocks.push(pBlock);
    const lineText = pBlock.runs.map((r) => r.text).join('').trim();
    if (lineText) plainLines.push(lineText);
  });

  return {
    blocks,
    plainText: plainLines.join('\n'),
  };
}

/**
 * Copies rich HTML + Plain Text simultaneously to the system clipboard so pasting directly into
 * Microsoft Word or Google Docs preserves Bold, Italic, Underline, Font Size, Alignments & Tables!
 */
export async function copyRichHtmlToClipboard(html: string, plainText: string): Promise<boolean> {
  const wrappedHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{font-family:"Times New Roman",Times,serif;font-size:12pt;color:#000000;line-height:1.5;}table{border-collapse:collapse;width:100%;border-top:2px solid #000;border-bottom:2px solid #000;}th,td{padding:4pt 6pt;text-align:left;vertical-align:top;}</style></head><body><!--StartFragment-->${html}<!--EndFragment--></body></html>`;

  try {
    if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
      const htmlBlob = new Blob([wrappedHtml], { type: 'text/html' });
      const textBlob = new Blob([plainText], { type: 'text/plain' });
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': htmlBlob,
          'text/plain': textBlob,
        }),
      ]);
      return true;
    }
  } catch {
    // Fallback below if browser restricts rich clipboard write in iframe
  }

  try {
    await navigator.clipboard.writeText(plainText);
    return true;
  } catch {
    return false;
  }
}
