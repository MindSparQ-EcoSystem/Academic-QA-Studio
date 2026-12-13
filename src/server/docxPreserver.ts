import JSZip from 'jszip';
import type {
  DocFlowchartBlock,
  DocImageBlock,
  DocParagraphBlock,
  DocRun,
  DocTableBlock,
  DocTableCell,
  DocumentBlock,
  PageLayoutMeta,
} from '../types.ts';

export interface DeterministicFormatFinding {
  issueCode: string;
  category: 'formatting' | 'apa7' | 'tables_figures';
  severity: 'critical' | 'major' | 'minor';
  pageNumber: number;
  sectionName: string;
  originalText: string;
  problemExplanation: string;
  problemExplanationNe: string;
  ruleId: string;
  ruleTitle: string;
  ruleEvidence: string;
  suggestedFix: string;
  googleDocsSteps: string;
  msWordSteps: string;
}

export interface ParsedDocxResult {
  plainText: string;
  blocks: DocumentBlock[];
  formatFindings: DeterministicFormatFinding[];
  detectedFonts: string[];
  detectedFontSizes: number[];
  tableCount: number;
  figureCount: number;
  pageLayout: PageLayoutMeta;
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function encodeXmlEntities(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// Extract top-level balanced XML elements matching given tag names inside a container string
function extractChildElements(xml: string, allowedTags: Set<string>): { tag: string; content: string; full: string }[] {
  const results: { tag: string; content: string; full: string }[] = [];
  let pos = 0;
  const len = xml.length;

  while (pos < len) {
    const openIdx = xml.indexOf('<', pos);
    if (openIdx === -1) break;
    if (xml[openIdx + 1] === '/' || xml[openIdx + 1] === '?' || xml[openIdx + 1] === '!') {
      const closeComment = xml.indexOf('>', openIdx + 1);
      pos = closeComment === -1 ? len : closeComment + 1;
      continue;
    }

    const tagMatch = xml.slice(openIdx + 1, openIdx + 80).match(/^([a-zA-Z0-9_:-]+)/);
    if (!tagMatch) {
      pos = openIdx + 1;
      continue;
    }
    const tag = tagMatch[1];
    const gtIdx = xml.indexOf('>', openIdx + 1);
    if (gtIdx === -1) break;

    const isSelfClosing = xml[gtIdx - 1] === '/';
    if (isSelfClosing) {
      if (allowedTags.has(tag)) {
        results.push({ tag, content: '', full: xml.slice(openIdx, gtIdx + 1) });
      }
      pos = gtIdx + 1;
      continue;
    }

    // Find matching closing tag accounting for nesting of the same tag
    let depth = 1;
    let scan = gtIdx + 1;
    const openToken = `<${tag}`;
    const closeToken = `</${tag}>`;

    while (depth > 0 && scan < len) {
      const nextOpen = xml.indexOf(openToken, scan);
      const nextClose = xml.indexOf(closeToken, scan);
      if (nextClose === -1) {
        scan = len;
        break;
      }
      if (nextOpen !== -1 && nextOpen < nextClose) {
        const afterChar = xml[nextOpen + openToken.length];
        if (afterChar === ' ' || afterChar === '>' || afterChar === '/' || afterChar === '\t' || afterChar === '\n') {
          const endOfOpen = xml.indexOf('>', nextOpen);
          if (endOfOpen !== -1 && xml[endOfOpen - 1] !== '/') {
            depth++;
          }
          scan = endOfOpen === -1 ? nextOpen + openToken.length : endOfOpen + 1;
          continue;
        }
        scan = nextOpen + openToken.length;
        continue;
      }
      depth--;
      if (depth === 0) {
        const fullEnd = nextClose + closeToken.length;
        if (allowedTags.has(tag)) {
          results.push({
            tag,
            content: xml.slice(gtIdx + 1, nextClose),
            full: xml.slice(openIdx, fullEnd),
          });
        }
        pos = fullEnd;
      } else {
        scan = nextClose + closeToken.length;
      }
    }
    if (depth > 0) break;
  }

  return results;
}

interface StyleMeta {
  bold?: boolean;
  italic?: boolean;
  fontFamily?: string;
  fontSizePt?: number;
  align?: 'left' | 'center' | 'right' | 'justify';
  headingLevel?: 1 | 2 | 3 | 4;
}

function parseStylesXml(stylesXml: string): { defaultStyle: StyleMeta; styleMap: Map<string, StyleMeta> } {
  const defaultStyle: StyleMeta = { fontFamily: 'Times New Roman', fontSizePt: 12 };
  const styleMap = new Map<string, StyleMeta>();

  const docDefMatch = stylesXml.match(/<w:rPrDefault>([\s\S]*?)<\/w:rPrDefault>/);
  if (docDefMatch) {
    const rPr = docDefMatch[1];
    const fontMatch = rPr.match(/w:ascii="([^"]+)"/) || rPr.match(/w:hAnsi="([^"]+)"/);
    if (fontMatch) defaultStyle.fontFamily = fontMatch[1];
    const szMatch = rPr.match(/<w:sz\s+w:val="(\d+)"/);
    if (szMatch) defaultStyle.fontSizePt = Number(szMatch[1]) / 2;
  }

  const styles = extractChildElements(stylesXml, new Set(['w:style']));
  for (const st of styles) {
    const idMatch = st.full.match(/w:styleId="([^"]+)"/);
    if (!idMatch) continue;
    const styleId = idMatch[1];
    const nameMatch = st.content.match(/<w:name\s+w:val="([^"]+)"/);
    const styleName = (nameMatch?.[1] || styleId).toLowerCase();

    const meta: StyleMeta = {};
    if (/heading\s*1|title/i.test(styleName)) meta.headingLevel = 1;
    else if (/heading\s*2/i.test(styleName)) meta.headingLevel = 2;
    else if (/heading\s*3/i.test(styleName)) meta.headingLevel = 3;
    else if (/heading\s*4/i.test(styleName)) meta.headingLevel = 4;

    const rPrMatch = st.content.match(/<w:rPr>([\s\S]*?)<\/w:rPr>/);
    if (rPrMatch) {
      const rPr = rPrMatch[1];
      if (/<w:b(?:\s+w:val="(?:1|true|on)")?\s*\/>/i.test(rPr)) meta.bold = true;
      if (/<w:i(?:\s+w:val="(?:1|true|on)")?\s*\/>/i.test(rPr)) meta.italic = true;
      const fontMatch = rPr.match(/w:ascii="([^"]+)"/) || rPr.match(/w:hAnsi="([^"]+)"/);
      if (fontMatch) meta.fontFamily = fontMatch[1];
      const szMatch = rPr.match(/<w:sz\s+w:val="(\d+)"/);
      if (szMatch) meta.fontSizePt = Number(szMatch[1]) / 2;
    }

    const pPrMatch = st.content.match(/<w:pPr>([\s\S]*?)<\/w:pPr>/);
    if (pPrMatch) {
      const jcMatch = pPrMatch[1].match(/<w:jc\s+w:val="([^"]+)"/);
      if (jcMatch) {
        const v = jcMatch[1].toLowerCase();
        if (v === 'center') meta.align = 'center';
        else if (v === 'right') meta.align = 'right';
        else if (v === 'both' || v === 'distribute') meta.align = 'justify';
        else meta.align = 'left';
      }
    }

    styleMap.set(styleId, meta);
  }

  return { defaultStyle, styleMap };
}

function parseRelsXml(relsXml: string): Map<string, string> {
  const map = new Map<string, string>();
  const regex = /<Relationship\b[^>]*>/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(relsXml)) !== null) {
    const tag = m[0];
    const id = tag.match(/Id="([^"]+)"/)?.[1];
    const target = tag.match(/Target="([^"]+)"/)?.[1];
    if (id && target) map.set(id, target);
  }
  return map;
}

function getMimeFromTarget(target: string): string {
  const ext = (target.split('.').pop() || '').toLowerCase();
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'svg') return 'image/svg+xml';
  if (ext === 'bmp') return 'image/bmp';
  return 'image/png';
}

function parseRunStyle(
  rXml: string,
  inherited: StyleMeta,
  defaultStyle: StyleMeta
): Omit<DocRun, 'text'> {
  const rPrMatch = rXml.match(/<w:rPr>([\s\S]*?)<\/w:rPr>/);
  const rPr = rPrMatch?.[1] || '';

  let bold = inherited.bold ?? false;
  if (/<w:b\s+w:val="(?:0|false|off)"\s*\/>/i.test(rPr)) bold = false;
  else if (/<w:b(?:\s+w:val="(?:1|true|on)")?\s*\/>/i.test(rPr)) bold = true;

  let italic = inherited.italic ?? false;
  if (/<w:i\s+w:val="(?:0|false|off)"\s*\/>/i.test(rPr)) italic = false;
  else if (/<w:i(?:\s+w:val="(?:1|true|on)")?\s*\/>/i.test(rPr)) italic = true;

  const underline =
    /<w:u\b/.test(rPr) && !/<w:u\s+w:val="none"/i.test(rPr);

  const vertAlign = rPr.match(/<w:vertAlign\s+w:val="([^"]+)"/)?.[1];
  const superscript = vertAlign === 'superscript';
  const subscript = vertAlign === 'subscript';

  const fontMatch =
    rPr.match(/w:ascii="([^"]+)"/) ||
    rPr.match(/w:hAnsi="([^"]+)"/) ||
    rPr.match(/w:cs="([^"]+)"/);
  const fontFamily = fontMatch?.[1] || inherited.fontFamily || defaultStyle.fontFamily || 'Times New Roman';

  const szMatch = rPr.match(/<w:sz\s+w:val="(\d+)"/);
  const fontSizePt = szMatch
    ? Number(szMatch[1]) / 2
    : (inherited.fontSizePt ?? defaultStyle.fontSizePt ?? 12);

  return {
    bold: bold || undefined,
    italic: italic || undefined,
    underline: underline || undefined,
    superscript: superscript || undefined,
    subscript: subscript || undefined,
    fontFamily,
    fontSizePt,
  };
}

export async function parseDocxFidelity(buffer: Buffer): Promise<ParsedDocxResult> {
  const zip = await JSZip.loadAsync(buffer);
  const docFile = zip.file('word/document.xml');
  if (!docFile) {
    throw new Error('Invalid .docx archive: missing word/document.xml');
  }
  const docXml = await docFile.async('string');
  const stylesXml = (await zip.file('word/styles.xml')?.async('string')) || '';
  const relsXml = (await zip.file('word/_rels/document.xml.rels')?.async('string')) || '';

  const { defaultStyle, styleMap } = parseStylesXml(stylesXml);
  const relsMap = parseRelsXml(relsXml);

  // Cache embedded images as data URLs (cap individual image size to 1.5MB for fast rendering)
  const imageDataUrlCache = new Map<string, string>();
  for (const [rId, target] of relsMap.entries()) {
    if (!/\.(png|jpe?g|gif|webp|svg|bmp)$/i.test(target)) continue;
    const normalizedPath = target.startsWith('/') ? target.slice(1) : `word/${target.replace(/^\.\.\//, '')}`;
    const imgZip = zip.file(normalizedPath);
    if (!imgZip) continue;
    try {
      const imgBuf = await imgZip.async('nodebuffer');
      if (imgBuf.length <= 1_500_000) {
        const mime = getMimeFromTarget(target);
        imageDataUrlCache.set(rId, `data:${mime};base64,${imgBuf.toString('base64')}`);
      }
    } catch {
      // skip unreadable media
    }
  }

  const bodyMatch = docXml.match(/<w:body[^>]*>([\s\S]*?)<\/w:body>/);
  const bodyXml = bodyMatch ? bodyMatch[1] : docXml;

  const topElements = extractChildElements(bodyXml, new Set(['w:p', 'w:tbl']));
  const blocks: DocumentBlock[] = [];
  const plainLines: string[] = [];
  const detectedFontsSet = new Set<string>();
  const detectedSizesSet = new Set<number>();
  const formatFindings: DeterministicFormatFinding[] = [];

  let blockCounter = 0;
  let currentPageEstimate = 1;
  let wordsSoFar = 0;
  let tableCount = 0;
  let figureCount = 0;
  let fontMismatchCount = 0;
  let sizeMismatchCount = 0;

  const parseParagraphXml = (pXml: string, insideTable = false): {
    paragraph: DocParagraphBlock;
    extraBlocks: (DocImageBlock | DocFlowchartBlock | { type: 'pageBreak'; id: string })[];
    plain: string;
  } => {
    const pPrMatch = pXml.match(/<w:pPr>([\s\S]*?)<\/w:pPr>/);
    const pPr = pPrMatch?.[1] || '';

    const pStyleId = pPr.match(/<w:pStyle\s+w:val="([^"]+)"/)?.[1];
    const inherited: StyleMeta = (pStyleId && styleMap.get(pStyleId)) || {};

    let align = inherited.align;
    const jcMatch = pPr.match(/<w:jc\s+w:val="([^"]+)"/);
    if (jcMatch) {
      const v = jcMatch[1].toLowerCase();
      if (v === 'center') align = 'center';
      else if (v === 'right') align = 'right';
      else if (v === 'both' || v === 'distribute') align = 'justify';
      else align = 'left';
    }

    const spacingTag = pPr.match(/<w:spacing\b[^>]*>/)?.[0] || '';
    const beforeTwips = Number(spacingTag.match(/w:before="(\d+)"/)?.[1] || 0);
    const afterTwips = Number(spacingTag.match(/w:after="(\d+)"/)?.[1] || 0);
    const lineVal = Number(spacingTag.match(/w:line="(\d+)"/)?.[1] || 0);
    const lineRule = spacingTag.match(/w:lineRule="([^"]+)"/)?.[1] || 'auto';

    let lineHeight: number | undefined;
    if (lineVal > 0 && lineRule === 'auto') {
      lineHeight = Number(Math.max(1.0, Math.min(2.6, lineVal / 240)).toFixed(2));
    }

    const indTag = pPr.match(/<w:ind\b[^>]*>/)?.[0] || '';
    const firstLineTwips = Number(indTag.match(/w:firstLine="(\d+)"/)?.[1] || 0);
    const leftTwips = Number(indTag.match(/w:left="(\d+)"/)?.[1] || 0);

    const hasListNum = /<w:numPr>/.test(pPr);

    const runs: DocRun[] = [];
    const extraBlocks: (DocImageBlock | DocFlowchartBlock | { type: 'pageBreak'; id: string })[] = [];

    // Extract runs (including inside hyperlinks)
    const runContainers = extractChildElements(pXml, new Set(['w:r', 'w:hyperlink']));
    const runXmlList: string[] = [];
    for (const rc of runContainers) {
      if (rc.tag === 'w:r') {
        runXmlList.push(rc.content);
      } else {
        const innerRuns = extractChildElements(rc.content, new Set(['w:r']));
        for (const ir of innerRuns) runXmlList.push(ir.content);
      }
    }

    for (const rContent of runXmlList) {
      // Check for page break
      if (/<w:br\b[^>]*w:type="page"/i.test(rContent)) {
        extraBlocks.push({ type: 'pageBreak', id: `pb-${++blockCounter}` });
        currentPageEstimate++;
      }

      // Check for embedded images or flowcharts inside <w:drawing> / <w:pict>
      if (/<w:drawing\b|<w:pict\b/.test(rContent)) {
        const embedIds: string[] = [];
        const blipRegex = /(?:r:embed|r:id)="([^"]+)"/g;
        let bm: RegExpExecArray | null;
        while ((bm = blipRegex.exec(rContent)) !== null) {
          embedIds.push(bm[1]);
        }

        let foundImage = false;
        for (const rId of embedIds) {
          const dataUrl = imageDataUrlCache.get(rId);
          if (dataUrl) {
            foundImage = true;
            figureCount++;
            const cxMatch = rContent.match(/<wp:extent\b[^>]*cx="(\d+)"/);
            const widthPx = cxMatch
              ? Math.min(640, Math.max(120, Math.round(Number(cxMatch[1]) / 9525)))
              : undefined;
            extraBlocks.push({
              type: 'image',
              id: `img-${++blockCounter}`,
              dataUrl,
              alt: `Figure ${figureCount}`,
              widthPx,
              align: align === 'right' ? 'right' : align === 'left' ? 'left' : 'center',
            });
          }
        }

        // Extract Word DrawingML / Flowchart shape text nodes if present (e.g. conceptual framework boxes)
        if (!foundImage) {
          const shapeNodes: string[] = [];
          const txBoxes = extractChildElements(rContent, new Set(['w:txbxContent', 'wps:txbx', 'a:txBody']));
          if (txBoxes.length > 0) {
            for (const tb of txBoxes) {
              const texts = Array.from(tb.content.matchAll(/<(?:w:t|a:t)\b[^>]*>([\s\S]*?)<\/(?:w:t|a:t)>/g))
                .map((m) => decodeXmlEntities(m[1]).trim())
                .filter(Boolean);
              if (texts.length > 0) shapeNodes.push(texts.join(' '));
            }
          } else {
            const allAt = Array.from(rContent.matchAll(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/g))
              .map((m) => decodeXmlEntities(m[1]).trim())
              .filter(Boolean);
            if (allAt.length > 0) shapeNodes.push(...allAt);
          }

          if (shapeNodes.length > 0) {
            figureCount++;
            extraBlocks.push({
              type: 'flowchart',
              id: `flow-${++blockCounter}`,
              title: `Flowchart / Diagram (Figure ${figureCount})`,
              nodes: shapeNodes.slice(0, 16),
            });
          }
        }
      }

      // Extract run text (<w:t>, <w:tab/>, <w:br/>) excluding nested drawing textboxes
      const rWithoutDrawings = rContent
        .replace(/<w:drawing[\s\S]*?<\/w:drawing>/g, '')
        .replace(/<w:pict[\s\S]*?<\/w:pict>/g, '');

      const style = parseRunStyle(rWithoutDrawings, inherited, defaultStyle);
      const tokenRegex = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:br(?:\s+w:type="textWrapping")?\s*\/>/g;
      let tm: RegExpExecArray | null;
      let runText = '';
      while ((tm = tokenRegex.exec(rWithoutDrawings)) !== null) {
        if (tm[0].startsWith('<w:tab')) runText += '    ';
        else if (tm[0].startsWith('<w:br')) runText += '\n';
        else if (tm[1] !== undefined) runText += decodeXmlEntities(tm[1]);
      }

      if (runText.length > 0) {
        if (style.fontFamily) detectedFontsSet.add(style.fontFamily);
        if (style.fontSizePt) detectedSizesSet.add(style.fontSizePt);

        // Merge consecutive runs with identical styling
        const prev = runs[runs.length - 1];
        if (
          prev &&
          prev.bold === style.bold &&
          prev.italic === style.italic &&
          prev.underline === style.underline &&
          prev.superscript === style.superscript &&
          prev.subscript === style.subscript &&
          prev.fontFamily === style.fontFamily &&
          prev.fontSizePt === style.fontSizePt
        ) {
          prev.text += runText;
        } else {
          runs.push({ text: runText, ...style });
        }
      }
    }

    const plain = runs.map((r) => r.text).join('');
    const trimmed = plain.trim();

    // Deterministic font & size check on body paragraphs (non-table, substantial text)
    if (!insideTable && trimmed.length >= 25 && !inherited.headingLevel) {
      const nonTnrRun = runs.find(
        (r) =>
          r.text.trim().length >= 12 &&
          r.fontFamily &&
          !/times\s*new\s*roman/i.test(r.fontFamily)
      );
      if (nonTnrRun && fontMismatchCount < 4) {
        fontMismatchCount++;
        const snippet = nonTnrRun.text.trim().slice(0, 120);
        formatFindings.push({
          issueCode: `FMT-FONT-${String(fontMismatchCount).padStart(2, '0')}`,
          category: 'formatting',
          severity: 'major',
          pageNumber: currentPageEstimate,
          sectionName: 'Typography & Font Standard',
          originalText: snippet,
          problemExplanation: `Font family "${nonTnrRun.fontFamily}" detected instead of required "Times New Roman" (Lincoln University & APA 7 standard).`,
          problemExplanationNe: `यो भागमा "Times New Roman" को सट्टा "${nonTnrRun.fontFamily}" फन्ट प्रयोग भएको छ। लिन्कन युनिभर्सिटी र APA 7 नियम अनुसार सम्पूर्ण थेसिस Times New Roman मा हुनुपर्छ।`,
          ruleId: 'LINCOLN-FMT-002',
          ruleTitle: 'Times New Roman 12pt Font Standard',
          ruleEvidence: `Detected OOXML font: ${nonTnrRun.fontFamily} (Expected: Times New Roman)`,
          suggestedFix: snippet,
          googleDocsSteps:
            '1. Select this text (or press Ctrl+A for whole document).\n2. Open the Font dropdown in Google Docs toolbar -> select "Times New Roman".\n3. Keep existing Bold/Italic emphasis intact.',
          msWordSteps:
            '1. Select this paragraph in Microsoft Word (or Ctrl+A).\n2. Go to Home > Font -> choose "Times New Roman".\n3. Do not clear Bold or Italic styling on headings or statistical symbols.',
        });
      }

      const wrongSizeRun = runs.find(
        (r) =>
          r.text.trim().length >= 15 &&
          typeof r.fontSizePt === 'number' &&
          Math.abs(r.fontSizePt - 12) >= 0.5
      );
      if (wrongSizeRun && sizeMismatchCount < 4) {
        sizeMismatchCount++;
        const snippet = wrongSizeRun.text.trim().slice(0, 120);
        formatFindings.push({
          issueCode: `FMT-SIZE-${String(sizeMismatchCount).padStart(2, '0')}`,
          category: 'formatting',
          severity: 'major',
          pageNumber: currentPageEstimate,
          sectionName: 'Typography & Font Size',
          originalText: snippet,
          problemExplanation: `Body text font size is ${wrongSizeRun.fontSizePt}pt instead of the required 12pt Times New Roman standard.`,
          problemExplanationNe: `यो अनुच्छेदको फन्ट साइज ${wrongSizeRun.fontSizePt}pt छ, तर लिन्कन युनिभर्सिटी र APA 7 अनुसार मुख्य लेख १२pt (Times New Roman 12pt) हुनुपर्छ।`,
          ruleId: 'LINCOLN-FMT-002',
          ruleTitle: '12pt Body Text Size Requirement',
          ruleEvidence: `Detected OOXML size: ${wrongSizeRun.fontSizePt}pt (Expected: 12pt)`,
          suggestedFix: snippet,
          googleDocsSteps:
            '1. Highlight this passage in Google Docs.\n2. Change the Font Size box in the top toolbar to "12".\n3. Verify Bold/Italic styles remain preserved.',
          msWordSteps:
            '1. Select this passage in Microsoft Word.\n2. Go to Home > Font Size -> set to "12" (Times New Roman).\n3. Keep Bold and Italic formatting unchanged.',
        });
      }
    }

    const paragraph: DocParagraphBlock = {
      type: 'paragraph',
      id: `p-${++blockCounter}`,
      runs,
      align,
      headingLevel: inherited.headingLevel,
      spaceBeforePt: beforeTwips > 0 ? Number((beforeTwips / 20).toFixed(1)) : undefined,
      spaceAfterPt: afterTwips > 0 ? Number((afterTwips / 20).toFixed(1)) : undefined,
      lineHeight,
      firstLineIndentIn: firstLineTwips > 0 ? Number((firstLineTwips / 1440).toFixed(2)) : undefined,
      leftIndentIn: leftTwips > 0 ? Number((leftTwips / 1440).toFixed(2)) : undefined,
      isSpacer: trimmed.length === 0 && extraBlocks.length === 0,
      listPrefix: hasListNum ? '• ' : undefined,
    };

    return { paragraph, extraBlocks, plain };
  };

  for (const el of topElements) {
    if (el.tag === 'w:p') {
      const { paragraph, extraBlocks, plain } = parseParagraphXml(el.content, false);
      if (plain.trim().length > 0 || paragraph.isSpacer) {
        blocks.push(paragraph);
      }
      if (plain.trim().length > 0) {
        plainLines.push(plain);
        wordsSoFar += plain.trim().split(/\s+/).length;
        if (wordsSoFar >= 260) {
          currentPageEstimate++;
          wordsSoFar = 0;
        }
      } else if (paragraph.isSpacer) {
        plainLines.push('');
      }
      for (const eb of extraBlocks) {
        blocks.push(eb);
        if (eb.type === 'flowchart') {
          plainLines.push(`[Flowchart: ${eb.nodes.join(' -> ')}]`);
        }
      }
    } else if (el.tag === 'w:tbl') {
      tableCount++;
      const trList = extractChildElements(el.content, new Set(['w:tr']));
      const tableRows: DocTableCell[][] = [];
      for (let rIdx = 0; rIdx < trList.length; rIdx++) {
        const tr = trList[rIdx];
        const isHeaderRow = rIdx === 0 || /<w:tblHeader\b/.test(tr.content);
        const tcList = extractChildElements(tr.content, new Set(['w:tc']));
        const cells: DocTableCell[] = [];
        const rowPlain: string[] = [];

        for (const tc of tcList) {
          const gridSpanMatch = tc.content.match(/<w:gridSpan\s+w:val="(\d+)"/);
          const colSpan = gridSpanMatch ? Number(gridSpanMatch[1]) : undefined;
          const cellPs = extractChildElements(tc.content, new Set(['w:p']));
          const parsedCellPs: DocParagraphBlock[] = [];
          const cellTexts: string[] = [];

          for (const cp of cellPs) {
            const { paragraph, plain } = parseParagraphXml(cp.content, true);
            parsedCellPs.push(paragraph);
            if (plain.trim()) cellTexts.push(plain.trim());
          }
          cells.push({
            paragraphs: parsedCellPs,
            colSpan,
            isHeader: isHeaderRow,
          });
          rowPlain.push(cellTexts.join(' '));
        }

        if (cells.length > 0) {
          tableRows.push(cells);
          plainLines.push(rowPlain.join(' | '));
        }
      }

      if (tableRows.length > 0) {
        const tblBlock: DocTableBlock = {
          type: 'table',
          id: `tbl-${++blockCounter}`,
          rows: tableRows,
        };
        blocks.push(tblBlock);
      }
    }
  }

  // Extract real OOXML page margins from <w:sectPr><w:pgMar .../></w:sectPr> (1440 twips = 1 inch)
  const pgMarMatch = docXml.match(/<w:pgMar\b([^>]*)\/?>/);
  const pgMarAttrs = pgMarMatch?.[1] || '';
  const parseInchAttr = (attr: string, fallback: number) => {
    const m = pgMarAttrs.match(new RegExp(`w:${attr}="(\\d+)"`));
    return m ? Number((Number(m[1]) / 1440).toFixed(2)) : fallback;
  };
  const topMarginIn = parseInchAttr('top', 1.0);
  const bottomMarginIn = parseInchAttr('bottom', 1.0);
  const leftMarginIn = parseInchAttr('left', 1.5);
  const rightMarginIn = parseInchAttr('right', 1.0);

  // Compute dominant body line spacing, font family, and font size
  const bodyParagraphs = blocks.filter(
    (b): b is DocParagraphBlock => b.type === 'paragraph' && !b.isSpacer && b.runs.length > 0 && !b.headingLevel
  );
  const spacingValues = bodyParagraphs
    .map((p) => p.lineHeight)
    .filter((v): v is number => typeof v === 'number' && v > 0);
  const dominantLineSpacing =
    spacingValues.length > 0
      ? Number(
          (
            spacingValues.reduce((acc, v) => acc + v, 0) / spacingValues.length
          ).toFixed(2)
        )
      : 1.5;

  const dominantFont =
    Array.from(detectedFontsSet)[0] || defaultStyle.fontFamily || 'Times New Roman';
  const dominantFontSizePt =
    Array.from(detectedSizesSet)[0] || defaultStyle.fontSizePt || 12;

  const pageLayout: PageLayoutMeta = {
    topMarginIn,
    bottomMarginIn,
    leftMarginIn,
    rightMarginIn,
    dominantFont,
    dominantFontSizePt,
    dominantLineSpacing,
    sourceDetected: pgMarMatch ? 'ooxml' : 'standard_profile',
  };

  // Emit deterministic margin diagnostics when OOXML explicitly differs from Lincoln/APA 7 standard
  if (pgMarMatch) {
    if (Math.abs(rightMarginIn - 1.0) >= 0.05) {
      formatFindings.push({
        issueCode: 'FMT-MAR-R',
        category: 'formatting',
        severity: 'major',
        pageNumber: 1,
        sectionName: 'Page Setup & Margins',
        originalText: plainLines.find((l) => l.trim().length > 20)?.slice(0, 100) || 'Page Margins',
        problemExplanation: `Right margin is ${rightMarginIn}" instead of the required 1.0" (2.54 cm).`,
        problemExplanationNe: `दायाँ मार्जिन (Right Margin) ${rightMarginIn}" छ, जुन १.० इन्च (2.54 cm) हुनुपर्छ।`,
        ruleId: 'LINCOLN-FMT-001',
        ruleTitle: 'Right Page Margin Must Be 1.0 Inch',
        ruleEvidence: `Detected OOXML Right Margin: ${rightMarginIn}" (Expected: 1.0")`,
        suggestedFix: 'Set Right Margin to exactly 1.0" (2.54 cm) in Layout → Margins → Custom Margins.',
        googleDocsSteps: '1. Go to File → Page setup.\n2. Change Right margin to 1.0 inches.\n3. Click OK.',
        msWordSteps: '1. Go to Layout → Margins → Custom Margins.\n2. Set Top: 1.0", Bottom: 1.0", Left: 1.5", Right: 1.0".\n3. Apply to Whole Document.',
      });
    }
    if (Math.abs(leftMarginIn - 1.5) >= 0.08 && Math.abs(leftMarginIn - 1.0) >= 0.08) {
      formatFindings.push({
        issueCode: 'FMT-MAR-L',
        category: 'formatting',
        severity: 'major',
        pageNumber: 1,
        sectionName: 'Page Setup & Margins',
        originalText: plainLines.find((l) => l.trim().length > 20)?.slice(0, 100) || 'Left Margin',
        problemExplanation: `Left binding margin is ${leftMarginIn}" instead of Lincoln University standard 1.5" (3.81 cm) or APA 7 1.0".`,
        problemExplanationNe: `बायाँ बाइन्डिङ मार्जिन (Left Margin) ${leftMarginIn}" छ। लिन्कन युनिभर्सिटी नियम अनुसार बायाँ मार्जिन १.५ इन्च (3.81 cm) हुनुपर्छ।`,
        ruleId: 'LINCOLN-FMT-001',
        ruleTitle: 'Left Binding Margin (1.5 Inches)',
        ruleEvidence: `Detected OOXML Left Margin: ${leftMarginIn}" (Expected: 1.5" for binding)`,
        suggestedFix: 'Set Left Margin to 1.5" (3.81 cm) for thesis binding.',
        googleDocsSteps: '1. Go to File → Page setup.\n2. Change Left margin to 1.5 inches.\n3. Click OK.',
        msWordSteps: '1. Open Layout → Margins → Custom Margins.\n2. Set Left margin to 1.5".\n3. Click OK.',
      });
    }
  }

  if (spacingValues.length >= 2 && dominantLineSpacing < 1.45) {
    formatFindings.push({
      issueCode: 'FMT-SPACE-01',
      category: 'formatting',
      severity: 'major',
      pageNumber: 1,
      sectionName: 'Line Spacing Standard',
      originalText:
        bodyParagraphs[0]?.runs.map((r) => r.text).join('').trim().slice(0, 110) ||
        'Body Line Spacing',
      problemExplanation: `Detected body line spacing is ${dominantLineSpacing} (too narrow). Thesis body text must be 1.5 or 2.0 (double) line spacing throughout.`,
      problemExplanationNe: `मुख्य अनुच्छेदको लाइन स्पेसिङ ${dominantLineSpacing} मात्र छ (धेरै साँघुरो)। थेसिसको नियम अनुसार लाइन स्पेसिङ १.५ वा २.० हुनुपर्छ।`,
      ruleId: 'LINCOLN-FMT-003',
      ruleTitle: 'Standard 1.5 / 2.0 Line Spacing Required',
      ruleEvidence: `Detected OOXML average line spacing: ${dominantLineSpacing} (Expected: 1.5 or 2.0)`,
      suggestedFix: 'Select body text (Ctrl+A) → Paragraph → Line Spacing → Set to 1.5 or Double (2.0).',
      googleDocsSteps: '1. Press Ctrl+A to select body text.\n2. Click Format → Line & paragraph spacing → Select 1.5 or Double.',
      msWordSteps: '1. Press Ctrl+A in Microsoft Word.\n2. Go to Home → Paragraph → Line and Paragraph Spacing → Choose 1.5 or 2.0.',
    });
  }

  return {
    plainText: plainLines.join('\n').trim(),
    blocks,
    formatFindings,
    detectedFonts: Array.from(detectedFontsSet),
    detectedFontSizes: Array.from(detectedSizesSet),
    tableCount,
    figureCount,
    pageLayout,
  };
}

/**
 * Convert plain text (e.g. Demo Thesis, PDF/TXT upload, or Google Docs import) into
 * faithful Times New Roman 12pt structured blocks with real tables, bold headings,
 * italic statistical symbols, and preserved blank spacing.
 */
export function buildRichBlocksFromPlainText(text: string): DocumentBlock[] {
  const lines = text.split(/\r?\n/);
  const blocks: DocumentBlock[] = [];
  let idx = 0;
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (!trimmed) {
      blocks.push({
        type: 'paragraph',
        id: `p-${++idx}`,
        runs: [],
        isSpacer: true,
        lineHeight: 2.0,
      });
      i++;
      continue;
    }

    // Detect pipe-delimited table rows (e.g. | Col1 | Col2 | or Col1 | Col2)
    if (trimmed.includes('|') && trimmed.split('|').filter((s) => s.trim()).length >= 2) {
      const tableRows: DocTableCell[][] = [];
      let rNum = 0;
      while (
        i < lines.length &&
        lines[i].trim().includes('|') &&
        lines[i].trim().split('|').filter((s) => s.trim()).length >= 2
      ) {
        const rowLine = lines[i].trim();
        // Skip markdown separator row like |---|---|
        if (/^[\s|:-]+$/.test(rowLine)) {
          i++;
          continue;
        }
        const rawCells = rowLine
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
        const isHeader = rNum === 0;
        tableRows.push(
          rawCells.map((cellText) => ({
            isHeader,
            paragraphs: [
              {
                type: 'paragraph',
                id: `p-${++idx}`,
                runs: [
                  {
                    text: cellText,
                    bold: isHeader || undefined,
                    fontFamily: 'Times New Roman',
                    fontSizePt: 12,
                  },
                ],
                lineHeight: 1.5,
              },
            ],
          }))
        );
        rNum++;
        i++;
      }
      if (tableRows.length > 0) {
        blocks.push({
          type: 'table',
          id: `tbl-${++idx}`,
          rows: tableRows,
        });
      }
      continue;
    }

    // Detect explicit flowchart marker [Flowchart: Node 1 -> Node 2 -> Node 3]
    const flowMatch = trimmed.match(/^\[Flowchart:\s*(.+)\]$/i);
    if (flowMatch) {
      const nodes = flowMatch[1]
        .split(/\s*->\s*|\s*→\s*/)
        .map((s) => s.trim())
        .filter(Boolean);
      blocks.push({
        type: 'flowchart',
        id: `flow-${++idx}`,
        title: 'Conceptual Research Framework / Flowchart',
        nodes,
      });
      i++;
      continue;
    }

    const isCenterTitle =
      /^(TITLE PAGE|ABSTRACT|CHAPTER\s+\w+|REFERENCES|DECLARATION|ACKNOWLEDGEMENTS)/i.test(
        trimmed
      ) ||
      (i < 7 && trimmed === trimmed.toUpperCase() && trimmed.length > 15);
    const isSubheading =
      /^(\d+\.\d+(\.\d+)?\s+[A-Z]|Table\s+\d+(\.\d+)?)/i.test(trimmed) &&
      trimmed.length < 110;

    // Preserve italics on APA statistical symbols like (N = 185), p = 0.000, β = 0.482, R² = 0.61
    const runs: DocRun[] = [];
    if (isCenterTitle || isSubheading) {
      runs.push({
        text: raw,
        bold: true,
        fontFamily: 'Times New Roman',
        fontSizePt: 12,
      });
    } else if (/^Keywords:/i.test(trimmed)) {
      const rest = trimmed.replace(/^Keywords:/i, '');
      runs.push({ text: 'Keywords:', italic: true, fontFamily: 'Times New Roman', fontSizePt: 12 });
      runs.push({ text: rest, fontFamily: 'Times New Roman', fontSizePt: 12 });
    } else {
      runs.push({
        text: raw,
        fontFamily: 'Times New Roman',
        fontSizePt: 12,
      });
    }

    blocks.push({
      type: 'paragraph',
      id: `p-${++idx}`,
      runs,
      align: isCenterTitle ? 'center' : 'left',
      headingLevel: isCenterTitle ? 1 : isSubheading ? 2 : undefined,
      firstLineIndentIn: !isCenterTitle && !isSubheading && trimmed.length > 60 ? 0.5 : undefined,
      lineHeight: 2.0,
    });
    i++;
  }

  return blocks;
}

/**
 * Apply approved text replacements to rich DocumentBlock[] WITHOUT changing bold, italic,
 * underline, font size, spacing, tables, or flowcharts!
 */
export function applyReplacementsToBlocks(
  blocks: DocumentBlock[],
  replacements: { originalText: string; replacementText: string }[]
): DocumentBlock[] {
  if (replacements.length === 0) return blocks;

  const replaceInParagraph = (p: DocParagraphBlock): DocParagraphBlock => {
    if (p.runs.length === 0) return p;
    let updatedRuns = p.runs.map((r) => ({ ...r }));

    for (const { originalText, replacementText } of replacements) {
      if (!originalText || !replacementText || originalText === replacementText) continue;

      // 1. Try single-run replacement first (preserves exact run bold/italic/size 100%)
      let replaced = false;
      for (let i = 0; i < updatedRuns.length; i++) {
        if (updatedRuns[i].text.includes(originalText)) {
          updatedRuns[i] = {
            ...updatedRuns[i],
            text: updatedRuns[i].text.replace(originalText, replacementText),
          };
          replaced = true;
          break;
        }
      }
      if (replaced) continue;

      // 2. Cross-run replacement: find span across concatenated runs & preserve starting run style
      const combined = updatedRuns.map((r) => r.text).join('');
      const matchIdx = combined.indexOf(originalText);
      if (matchIdx === -1) continue;

      const matchEnd = matchIdx + originalText.length;
      const nextRuns: DocRun[] = [];
      let cursor = 0;
      let inserted = false;

      for (const r of updatedRuns) {
        const rStart = cursor;
        const rEnd = cursor + r.text.length;
        cursor = rEnd;

        if (rEnd <= matchIdx || rStart >= matchEnd) {
          nextRuns.push(r);
          continue;
        }

        const prefix = matchIdx > rStart ? r.text.slice(0, matchIdx - rStart) : '';
        const suffix = matchEnd < rEnd ? r.text.slice(matchEnd - rStart) : '';

        if (prefix) nextRuns.push({ ...r, text: prefix });
        if (!inserted) {
          nextRuns.push({ ...r, text: replacementText });
          inserted = true;
        }
        if (suffix) nextRuns.push({ ...r, text: suffix });
      }
      updatedRuns = nextRuns;
    }

    return { ...p, runs: updatedRuns };
  };

  return blocks.map((block) => {
    if (block.type === 'paragraph') {
      return replaceInParagraph(block);
    }
    if (block.type === 'table') {
      return {
        ...block,
        rows: block.rows.map((row) =>
          row.map((cell) => ({
            ...cell,
            paragraphs: cell.paragraphs.map(replaceInParagraph),
          }))
        ),
      };
    }
    return block;
  });
}

/**
 * Surgically patch the user's ORIGINAL .docx ZIP archive (word/document.xml)
 * so 100% of original tables, flowcharts, images, headers, footers, spacing,
 * bold, and italics remain untouched while ONLY approved text edits are applied.
 */
export async function patchOriginalDocxBuffer(
  originalDocxBase64: string,
  replacements: { originalText: string; replacementText: string }[]
): Promise<Buffer> {
  const zip = await JSZip.loadAsync(Buffer.from(originalDocxBase64, 'base64'));
  const docFile = zip.file('word/document.xml');
  if (!docFile) {
    return Buffer.from(originalDocxBase64, 'base64');
  }

  let docXml = await docFile.async('string');

  for (const { originalText, replacementText } of replacements) {
    if (!originalText || !replacementText || originalText === replacementText) continue;

    const encodedOrig = encodeXmlEntities(originalText);
    const encodedRep = encodeXmlEntities(replacementText);

    // Direct match inside a single <w:t> node (preserves surrounding <w:rPr> bold/italic 100%)
    if (docXml.includes(encodedOrig)) {
      docXml = docXml.replace(encodedOrig, encodedRep);
      continue;
    }

    // Paragraph-level cross-run match inside <w:p>...</w:p>
    docXml = docXml.replace(/<w:p\b[\s\S]*?<\/w:p>/g, (pBlock) => {
      const tMatches = Array.from(pBlock.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g));
      if (tMatches.length === 0) return pBlock;

      const decodedParts = tMatches.map((m) => decodeXmlEntities(m[1]));
      const fullPlain = decodedParts.join('');
      const idx = fullPlain.indexOf(originalText);
      if (idx === -1) return pBlock;

      const end = idx + originalText.length;
      let cursor = 0;
      let replacedInFirst = false;

      let partIndex = 0;
      return pBlock.replace(/<w:t(\b[^>]*)>([\s\S]*?)<\/w:t>/g, (fullTag, attrs) => {
        const txt = decodedParts[partIndex++] ?? '';
        const pStart = cursor;
        const pEnd = cursor + txt.length;
        cursor = pEnd;

        if (pEnd <= idx || pStart >= end) {
          return fullTag;
        }

        const prefix = idx > pStart ? txt.slice(0, idx - pStart) : '';
        const suffix = end < pEnd ? txt.slice(end - pStart) : '';
        let nextTxt = prefix;
        if (!replacedInFirst) {
          nextTxt += replacementText;
          replacedInFirst = true;
        }
        nextTxt += suffix;

        const spaceAttr = /xml:space/.test(attrs) ? attrs : `${attrs} xml:space="preserve"`;
        return `<w:t${spaceAttr}>${encodeXmlEntities(nextTxt)}</w:t>`;
      });
    });
  }

  zip.file('word/document.xml', docXml);
  return zip.generateAsync({ type: 'nodebuffer' });
}
