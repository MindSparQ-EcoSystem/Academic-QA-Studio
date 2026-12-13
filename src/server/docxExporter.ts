import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  convertInchesToTwip,
} from 'docx';
import type { DocParagraphBlock, DocumentBlock } from '../types.ts';
import { buildRichBlocksFromPlainText, patchOriginalDocxBuffer } from './docxPreserver.ts';

function mapAlignment(align?: 'left' | 'center' | 'right' | 'justify') {
  if (align === 'center') return AlignmentType.CENTER;
  if (align === 'right') return AlignmentType.RIGHT;
  if (align === 'justify') return AlignmentType.JUSTIFIED;
  return AlignmentType.LEFT;
}

function buildDocxParagraph(p: DocParagraphBlock): Paragraph {
  const lineTwips = Math.round((p.lineHeight || 2.0) * 240);
  const runs =
    p.runs.length > 0
      ? p.runs.map(
          (r) =>
            new TextRun({
              text: r.text,
              bold: Boolean(r.bold),
              italics: Boolean(r.italic),
              underline: r.underline ? {} : undefined,
              superScript: Boolean(r.superscript),
              subScript: Boolean(r.subscript),
              font: 'Times New Roman',
              size: Math.round((r.fontSizePt || 12) * 2),
            })
        )
      : [new TextRun({ text: '', font: 'Times New Roman', size: 24 })];

  return new Paragraph({
    heading:
      p.headingLevel === 1
        ? HeadingLevel.HEADING_1
        : p.headingLevel === 2
          ? HeadingLevel.HEADING_2
          : p.headingLevel === 3
            ? HeadingLevel.HEADING_3
            : undefined,
    alignment: mapAlignment(p.align),
    indent:
      p.firstLineIndentIn || p.leftIndentIn
        ? {
            firstLine: p.firstLineIndentIn
              ? convertInchesToTwip(p.firstLineIndentIn)
              : undefined,
            left: p.leftIndentIn ? convertInchesToTwip(p.leftIndentIn) : undefined,
          }
        : undefined,
    spacing: {
      before: p.spaceBeforePt ? Math.round(p.spaceBeforePt * 20) : 0,
      after: p.spaceAfterPt ? Math.round(p.spaceAfterPt * 20) : 0,
      line: lineTwips,
    },
    children: runs,
  });
}

export async function generateApa7DocxBuffer(params: {
  title: string;
  text: string;
  blocks?: DocumentBlock[];
  originalDocxBase64?: string;
  replacements?: { originalText: string; replacementText: string }[];
  guidelineProfile: string;
  versionNumber: number;
}): Promise<Buffer> {
  // 1. Highest Fidelity Path: Surgically patch user's original .docx archive in place
  // Preserves 100% of original flowcharts, SmartArt, images, tables, bold, italic, headers, footers, and spacing!
  if (params.originalDocxBase64 && params.originalDocxBase64.length > 100) {
    return patchOriginalDocxBuffer(
      params.originalDocxBase64,
      params.replacements || []
    );
  }

  // 2. Rich Block Export Path (for PDF/TXT/Demo imports): preserves Bold, Italic, Tables, Images, Spacing in Times New Roman 12pt
  const isLincoln = params.guidelineProfile === 'lincoln_apa7';
  const leftMarginInches = isLincoln ? 1.5 : 1.0;

  const blocks =
    params.blocks && params.blocks.length > 0
      ? params.blocks
      : buildRichBlocksFromPlainText(params.text);

  const children: (Paragraph | Table)[] = [];

  for (const block of blocks) {
    if (block.type === 'paragraph') {
      children.push(buildDocxParagraph(block));
    } else if (block.type === 'pageBreak') {
      children.push(new Paragraph({ pageBreakBefore: true, children: [] }));
    } else if (block.type === 'table') {
      const tableRows = block.rows.map(
        (row) =>
          new TableRow({
            children: row.map(
              (cell) =>
                new TableCell({
                  columnSpan: cell.colSpan,
                  borders: {
                    top: { style: BorderStyle.SINGLE, size: 4, color: '334155' },
                    bottom: { style: BorderStyle.SINGLE, size: 4, color: '334155' },
                    left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                    right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                  },
                  children:
                    cell.paragraphs.length > 0
                      ? cell.paragraphs.map(buildDocxParagraph)
                      : [new Paragraph({ children: [] })],
                })
            ),
          })
      );
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: tableRows,
        })
      );
    } else if (block.type === 'image') {
      const dataMatch = block.dataUrl.match(/^data:image\/(png|jpeg|jpg|gif);base64,(.+)$/i);
      if (dataMatch) {
        const imgType = dataMatch[1].toLowerCase() === 'jpeg' ? 'jpg' : (dataMatch[1].toLowerCase() as 'png' | 'jpg' | 'gif');
        const imgBuf = Buffer.from(dataMatch[2], 'base64');
        const w = Math.min(480, block.widthPx || 420);
        children.push(
          new Paragraph({
            alignment: mapAlignment(block.align || 'center'),
            spacing: { before: 120, after: 120 },
            children: [
              new ImageRun({
                data: imgBuf,
                type: imgType,
                transformation: { width: w, height: Math.round(w * 0.62) },
              }),
            ],
          })
        );
      }
    } else if (block.type === 'flowchart') {
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 180, after: 180, line: 360 },
          children: [
            new TextRun({
              text: `${block.title || 'Conceptual Framework'}: ${block.nodes.join('  →  ')}`,
              bold: true,
              font: 'Times New Roman',
              size: 24,
            }),
          ],
        })
      );
    }
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: convertInchesToTwip(1.0),
              right: convertInchesToTwip(1.0),
              bottom: convertInchesToTwip(1.0),
              left: convertInchesToTwip(leftMarginInches),
            },
          },
        },
        children,
      },
    ],
  });

  return Packer.toBuffer(doc);
}
