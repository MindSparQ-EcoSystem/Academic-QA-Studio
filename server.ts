import 'dotenv/config';
import http from 'http';
import path from 'path';
import express from 'express';
import multer from 'multer';
import mammoth from 'mammoth';
import { WebSocketServer, WebSocket } from 'ws';
import { and, desc, eq } from 'drizzle-orm';
import {
  LiveServerMessage,
  Modality,
  ThinkingLevel,
  Type,
} from '@google/genai';
import { db } from './src/db/index.ts';
import {
  auditLogs,
  customRules,
  documentVersions,
  spssDatasets,
  thesisProjects,
  validationIssues,
} from './src/db/schema.ts';
import { recordAuditLog } from './src/db/users.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';
import { AuthRequest, requireAuth } from './src/middleware/auth.ts';
import {
  callOpenRouterChat,
  extractByokFromHeaders,
  formatFriendlyAiError,
  generateContentWithRetry,
  getGeminiClient,
  isRetryableGeminiError,
  liveAi,
  sendChatWithRetry,
} from './src/server/geminiClient.ts';
import { analyzeTabularDataset } from './src/server/spssAnalyzer.ts';
import {
  extractNumericMatrixFromBuffer,
  runSmartPlsAnalysis,
  SmartPlsConstructDef,
} from './src/server/smartPlsAnalyzer.ts';
import {
  applyReplacementsToBlocks,
  buildRichBlocksFromPlainText,
  DeterministicFormatFinding,
  parseDocxFidelity,
} from './src/server/docxPreserver.ts';
import { generateApa7DocxBuffer } from './src/server/docxExporter.ts';
import type { DocumentBlock, PageLayoutMeta } from './src/types.ts';
import {
  SAMPLE_LINCOLN_THESIS_TEXT,
  SAMPLE_LINCOLN_THESIS_TITLE,
  SAMPLE_SPSS_CSV,
} from './src/server/sampleThesis.ts';
import { LINCOLN_APA7_RULES } from './src/shared/academicRules.ts';

const app = express();
const server = http.createServer(app);
const PORT = 3000;

app.use(express.json({ limit: '25mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

function estimatePages(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 275));
}

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function safeJsonParse<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function serializeProjectForClient(row: typeof thesisProjects.$inferSelect) {
  const {
    originalDocJson,
    currentDocJson,
    originalDocxBase64,
    ...rest
  } = row;
  const parsedCurrent = currentDocJson
    ? safeJsonParse<DocumentBlock[]>(currentDocJson, [])
    : [];
  const parsedOriginal = originalDocJson
    ? safeJsonParse<DocumentBlock[]>(originalDocJson, [])
    : [];

  const currentDocBlocks =
    parsedCurrent.length > 0
      ? parsedCurrent
      : buildRichBlocksFromPlainText(row.currentText || '');
  const originalDocBlocks =
    parsedOriginal.length > 0
      ? parsedOriginal
      : buildRichBlocksFromPlainText(row.originalText || '');

  return {
    ...rest,
    currentDocBlocks,
    originalDocBlocks,
    hasOriginalDocxBinary: Boolean(originalDocxBase64 && originalDocxBase64.length > 100),
  };
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// List authenticated user's thesis projects
app.get('/api/projects', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        id: thesisProjects.id,
        title: thesisProjects.title,
        fileName: thesisProjects.fileName,
        fileType: thesisProjects.fileType,
        guidelineProfile: thesisProjects.guidelineProfile,
        spssVersion: thesisProjects.spssVersion,
        totalPages: thesisProjects.totalPages,
        wordCount: thesisProjects.wordCount,
        versionNumber: thesisProjects.versionNumber,
        status: thesisProjects.status,
        auditSummaryJson: thesisProjects.auditSummaryJson,
        createdAt: thesisProjects.createdAt,
        updatedAt: thesisProjects.updatedAt,
      })
      .from(thesisProjects)
      .where(eq(thesisProjects.userUid, req.user!.uid))
      .orderBy(desc(thesisProjects.updatedAt));

    res.json({ projects: rows });
  } catch (error) {
    console.error('Failed to list projects:', error);
    res.status(500).json({ error: 'Unable to load thesis projects.' });
  }
});

// Load Lincoln University demo thesis into user's private PostgreSQL workspace
app.post('/api/projects/demo', requireAuth, async (req: AuthRequest, res) => {
  try {
    const spssVersion = String(req.body?.spssVersion || '29').slice(0, 10);
    const guidelineProfile = String(req.body?.guidelineProfile || 'lincoln_apa7').slice(0, 32);
    const wordCount = countWords(SAMPLE_LINCOLN_THESIS_TEXT);
    const totalPages = estimatePages(SAMPLE_LINCOLN_THESIS_TEXT);

    const demoBlocks = buildRichBlocksFromPlainText(SAMPLE_LINCOLN_THESIS_TEXT);
    const demoBlocksJson = JSON.stringify(demoBlocks);

    const [created] = await db
      .insert(thesisProjects)
      .values({
        userUid: req.user!.uid,
        title: SAMPLE_LINCOLN_THESIS_TITLE,
        fileName: 'Lincoln_University_MBA_Thesis_Draft.docx',
        fileType: 'docx',
        guidelineProfile,
        spssVersion,
        totalPages,
        wordCount,
        originalText: SAMPLE_LINCOLN_THESIS_TEXT,
        currentText: SAMPLE_LINCOLN_THESIS_TEXT,
        originalDocJson: demoBlocksJson,
        currentDocJson: demoBlocksJson,
        versionNumber: 1,
        status: 'uploaded',
      })
      .returning();

    await db.insert(documentVersions).values({
      projectId: created.id,
      userUid: req.user!.uid,
      versionNumber: 1,
      label: 'V1 — Original Uploaded Manuscript (Protected)',
      changeSummary: 'Initial immutable baseline snapshot.',
      snapshotText: SAMPLE_LINCOLN_THESIS_TEXT,
      appliedIssueIds: '[]',
    });

    // Also attach sample SPSS + SmartPLS (PLS-SEM) CSV analysis so SPSS & SmartPLS lab is immediately verifiable
    const sampleBuf = Buffer.from(SAMPLE_SPSS_CSV, 'utf-8');
    const sampleAnalysis = analyzeTabularDataset(
      sampleBuf,
      'Kathmandu_Banks_Survey_Data.csv',
      SAMPLE_LINCOLN_THESIS_TEXT,
      spssVersion
    );
    const sampleMatrix = extractNumericMatrixFromBuffer(
      sampleBuf,
      'Kathmandu_Banks_Survey_Data.csv'
    );
    const sampleSmartPls = runSmartPlsAnalysis({
      rows: sampleMatrix.rows,
      columns: sampleMatrix.columns,
      thesisText: SAMPLE_LINCOLN_THESIS_TEXT,
      smartPlsVersion: '4',
    });

    await db.insert(spssDatasets).values({
      projectId: created.id,
      userUid: req.user!.uid,
      fileName: sampleAnalysis.fileName,
      fileFormat: sampleAnalysis.fileFormat,
      rowCount: sampleAnalysis.rowCount,
      columnCount: sampleAnalysis.columnCount,
      spssVersion,
      computedStatsJson: JSON.stringify({
        numericVariables: sampleAnalysis.numericVariables,
        cronbachAlpha: sampleAnalysis.cronbachAlpha,
        correlations: sampleAnalysis.correlations,
        missingDataTotal: sampleAnalysis.missingDataTotal,
        smartPls: sampleSmartPls,
        numericColumns: sampleMatrix.columns,
        editorAudit: sampleAnalysis.editorAudit || null,
        rawRows: sampleMatrix.rows.slice(0, 500),
      }),
      crossCheckFindingsJson: JSON.stringify(sampleAnalysis.crossCheckFindings),
    });

    await recordAuditLog(
      req.user!.uid,
      'DEMO_PROJECT_CREATED',
      `Loaded Lincoln University demo thesis (${created.fileName})`,
      created.id
    );

    res.status(201).json({ project: serializeProjectForClient(created) });
  } catch (error) {
    console.error('Failed to create demo project:', error);
    res.status(500).json({ error: 'Unable to create sample thesis workspace.' });
  }
});

// Upload a real Thesis document (.docx, .pdf, .txt, .pptx) + optional University Guideline file
app.post(
  '/api/projects/upload',
  requireAuth,
  upload.fields([
    { name: 'thesisFile', maxCount: 1 },
    { name: 'guidelineFile', maxCount: 1 },
  ]),
  async (req: AuthRequest, res) => {
    try {
      const files = req.files as Record<string, Express.Multer.File[]> | undefined;
      const thesisFile = files?.thesisFile?.[0];
      const guidelineFile = files?.guidelineFile?.[0];
      const pastedText = typeof req.body?.pastedText === 'string' ? req.body.pastedText.trim() : '';

      if (!thesisFile && !pastedText) {
        return res
          .status(400)
          .json({ error: 'Please upload a .docx, .pdf, or .txt thesis file, or paste manuscript text.' });
      }

      const byok = extractByokFromHeaders(req.headers);
      const guidelineProfile = String(req.body?.guidelineProfile || 'lincoln_apa7').slice(0, 32);
      const spssVersion = String(req.body?.spssVersion || '29').slice(0, 10);
      const customTitle = typeof req.body?.title === 'string' ? req.body.title.trim() : '';

      let extractedText = pastedText;
      let extractedBlocks: DocumentBlock[] = [];
      let originalDocxBase64 = '';
      let deterministicFormatFindings: DeterministicFormatFinding[] = [];
      let detectedPageLayout: PageLayoutMeta | undefined;
      let fileName = thesisFile?.originalname || 'Pasted_Thesis_Manuscript.txt';
      let fileType = (fileName.split('.').pop() || 'txt').toLowerCase();

      if (thesisFile) {
        if (fileType === 'docx') {
          try {
            const parsedDocx = await parseDocxFidelity(thesisFile.buffer);
            extractedText = parsedDocx.plainText;
            extractedBlocks = parsedDocx.blocks;
            deterministicFormatFindings = parsedDocx.formatFindings;
            detectedPageLayout = parsedDocx.pageLayout;
            if (thesisFile.buffer.length <= 6 * 1024 * 1024) {
              originalDocxBase64 = thesisFile.buffer.toString('base64');
            }
          } catch (docxErr) {
            console.warn('High-fidelity OOXML parse fallback to mammoth:', docxErr);
            const result = await mammoth.extractRawText({ buffer: thesisFile.buffer });
            extractedText = result.value.trim();
            extractedBlocks = buildRichBlocksFromPlainText(extractedText);
          }
        } else if (fileType === 'txt' || fileType === 'md' || fileType === 'rtf') {
          extractedText = thesisFile.buffer.toString('utf-8').trim();
          extractedBlocks = buildRichBlocksFromPlainText(extractedText);
        } else if (
          fileType === 'pdf' ||
          fileType === 'pptx' ||
          fileType === 'xlsx'
        ) {
          // Multimodal server-side extraction with gemini-4-hydrogen via inlineData
          const mimeMap: Record<string, string> = {
            pdf: 'application/pdf',
            pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
            xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          };
          const mimeType = thesisFile.mimetype || mimeMap[fileType] || 'application/pdf';
          const aiClient = getGeminiClient(byok);
          const extraction = await generateContentWithRetry(aiClient, {
            model: 'gemini-4-hydrogen',
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType,
                    data: thesisFile.buffer.toString('base64'),
                  },
                },
                {
                  text: 'Extract the complete text content of this academic thesis/document faithfully, preserving section headings, blank line spacing, pipe-delimited tables (| Col1 | Col2 |), flowcharts as [Flowchart: Step 1 -> Step 2 -> Step 3], citations, statistical figures, and references verbatim without summarizing or altering any wording or numbers.',
                },
              ],
            },
          });
          extractedText = (extraction.text || '').trim();
          extractedBlocks = buildRichBlocksFromPlainText(extractedText);
        } else {
          return res.status(400).json({
            error: `Unsupported file type ".${fileType}". Please upload .docx, .pdf, .txt, or .pptx.`,
          });
        }
      } else {
        extractedBlocks = buildRichBlocksFromPlainText(extractedText);
      }

      if (!extractedText || extractedText.length < 30) {
        return res.status(400).json({
          error: 'Could not extract sufficient text from the uploaded file. Ensure the document is readable.',
        });
      }

      let customGuidelineName = '';
      let customGuidelineNotes = '';
      if (guidelineFile) {
        customGuidelineName = guidelineFile.originalname.slice(0, 200);
        const gExt = (guidelineFile.originalname.split('.').pop() || '').toLowerCase();
        if (gExt === 'docx') {
          const gRes = await mammoth.extractRawText({ buffer: guidelineFile.buffer });
          customGuidelineNotes = gRes.value.trim().slice(0, 12000);
        } else if (gExt === 'txt' || gExt === 'md') {
          customGuidelineNotes = guidelineFile.buffer.toString('utf-8').trim().slice(0, 12000);
        } else if (gExt === 'pdf') {
          const aiClient = getGeminiClient(byok);
          const gExtract = await generateContentWithRetry(aiClient, {
            model: 'gemini-4-hydrogen',
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType: 'application/pdf',
                    data: guidelineFile.buffer.toString('base64'),
                  },
                },
                {
                  text: 'Extract the exact university thesis formatting rules, margin specifications, font size, line spacing, chapter order, citation style, and submission checklist from this guideline document.',
                },
              ],
            },
          });
          customGuidelineNotes = (gExtract.text || '').trim().slice(0, 12000);
        }
      }

      const inferredTitle =
        customTitle ||
        extractedText
          .split('\n')
          .map((l: string) => l.trim())
          .find((l: string) => l.length > 10 && !/^title page$/i.test(l))
          ?.slice(0, 160) ||
        fileName.replace(/\.[^.]+$/, '');

      const wordCount = countWords(extractedText);
      const totalPages = estimatePages(extractedText);

      const blocksJson = JSON.stringify(extractedBlocks);

      const [created] = await db
        .insert(thesisProjects)
        .values({
          userUid: req.user!.uid,
          title: inferredTitle,
          fileName: fileName.slice(0, 200),
          fileType,
          guidelineProfile,
          customGuidelineName,
          customGuidelineNotes,
          spssVersion,
          totalPages,
          wordCount,
          originalText: extractedText,
          currentText: extractedText,
          originalDocJson: blocksJson,
          currentDocJson: blocksJson,
          originalDocxBase64,
          auditSummaryJson: detectedPageLayout
            ? JSON.stringify({ pageLayout: detectedPageLayout })
            : '{}',
          versionNumber: 1,
          status: 'uploaded',
        })
        .returning();

      await db.insert(documentVersions).values({
        projectId: created.id,
        userUid: req.user!.uid,
        versionNumber: 1,
        label: 'V1 — Original Uploaded Manuscript (Protected)',
        changeSummary: 'Initial immutable baseline snapshot (exact formatting preserved).',
        snapshotText: extractedText,
        appliedIssueIds: '[]',
      });

      // Immediately insert deterministic OOXML font/size findings if detected
      for (const df of deterministicFormatFindings) {
        await db.insert(validationIssues).values({
          projectId: created.id,
          userUid: req.user!.uid,
          issueCode: df.issueCode,
          category: df.category,
          severity: df.severity,
          pageNumber: df.pageNumber,
          printedPage: String(df.pageNumber),
          sectionName: df.sectionName,
          locationSnippet: df.originalText.slice(0, 120),
          originalText: df.originalText,
          problemExplanation: df.problemExplanation,
          problemExplanationNe: df.problemExplanationNe,
          ruleId: df.ruleId,
          ruleTitle: df.ruleTitle,
          ruleEvidence: df.ruleEvidence,
          suggestedFix: df.suggestedFix,
          googleDocsSteps: df.googleDocsSteps,
          msWordSteps: df.msWordSteps,
          spssSteps: '',
          confidence: 99,
          decisionStatus: 'pending',
          manualEditText: '',
          autoFixAllowed: true,
        });
      }

      await recordAuditLog(
        req.user!.uid,
        'DOCUMENT_UPLOADED',
        `Uploaded ${created.fileName} (${wordCount} words, ${totalPages} est. pages, ${extractedBlocks.length} formatted blocks preserved)`,
        created.id
      );

      res.status(201).json({ project: serializeProjectForClient(created) });
    } catch (error: unknown) {
      console.error('Upload error:', error);
      const status = isRetryableGeminiError(error) ? 503 : 500;
      res.status(status).json({ error: formatFriendlyAiError(error, 'Failed to process uploaded document.') });
    }
  }
);

// Get full workspace state for a single thesis project
app.get('/api/projects/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const projectId = Number(req.params.id);
    if (!Number.isInteger(projectId)) {
      return res.status(400).json({ error: 'Invalid project ID.' });
    }

    const [project] = await db
      .select()
      .from(thesisProjects)
      .where(
        and(eq(thesisProjects.id, projectId), eq(thesisProjects.userUid, req.user!.uid))
      );

    if (!project) {
      return res.status(404).json({ error: 'Thesis project not found.' });
    }

    const [issues, versions, datasets] = await Promise.all([
      db
        .select()
        .from(validationIssues)
        .where(
          and(
            eq(validationIssues.projectId, projectId),
            eq(validationIssues.userUid, req.user!.uid)
          )
        )
        .orderBy(validationIssues.pageNumber, validationIssues.id),
      db
        .select()
        .from(documentVersions)
        .where(
          and(
            eq(documentVersions.projectId, projectId),
            eq(documentVersions.userUid, req.user!.uid)
          )
        )
        .orderBy(desc(documentVersions.versionNumber)),
      db
        .select()
        .from(spssDatasets)
        .where(
          and(
            eq(spssDatasets.projectId, projectId),
            eq(spssDatasets.userUid, req.user!.uid)
          )
        )
        .orderBy(desc(spssDatasets.createdAt)),
    ]);

    res.json({
      project: serializeProjectForClient(project),
      issues,
      versions,
      datasets: datasets.map((d) => {
        const parsedStats = safeJsonParse<Record<string, unknown>>(d.computedStatsJson, {});
        const { rawRows: _omitRawRows, ...publicStats } = parsedStats;
        return {
          ...d,
          computedStats: publicStats,
          crossCheckFindings: safeJsonParse(d.crossCheckFindingsJson, []),
        };
      }),
    });
  } catch (error) {
    console.error('Failed to load project detail:', error);
    res.status(500).json({ error: 'Unable to load thesis workspace.' });
  }
});

// Permanently delete thesis project and all associated private data
app.delete('/api/projects/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const projectId = Number(req.params.id);
    if (!Number.isInteger(projectId)) {
      return res.status(400).json({ error: 'Invalid project ID.' });
    }

    const deleted = await db
      .delete(thesisProjects)
      .where(
        and(eq(thesisProjects.id, projectId), eq(thesisProjects.userUid, req.user!.uid))
      )
      .returning({ id: thesisProjects.id, fileName: thesisProjects.fileName });

    if (deleted.length === 0) {
      return res.status(404).json({ error: 'Project not found.' });
    }

    await recordAuditLog(
      req.user!.uid,
      'DOCUMENT_DELETED',
      `Permanently deleted ${deleted[0].fileName} and all audit records.`
    );

    res.json({ deletedId: projectId });
  } catch (error) {
    console.error('Failed to delete project:', error);
    res.status(500).json({ error: 'Unable to delete project.' });
  }
});

// Update SPSS version or Guideline Profile on project
app.patch('/api/projects/:id/settings', requireAuth, async (req: AuthRequest, res) => {
  try {
    const projectId = Number(req.params.id);
    if (!Number.isInteger(projectId)) {
      return res.status(400).json({ error: 'Invalid project ID.' });
    }
    const spssVersion = typeof req.body?.spssVersion === 'string' ? req.body.spssVersion.slice(0, 10) : undefined;
    const guidelineProfile =
      typeof req.body?.guidelineProfile === 'string'
        ? req.body.guidelineProfile.slice(0, 32)
        : undefined;

    const [updated] = await db
      .update(thesisProjects)
      .set({
        ...(spssVersion ? { spssVersion } : {}),
        ...(guidelineProfile ? { guidelineProfile } : {}),
        updatedAt: new Date(),
      })
      .where(
        and(eq(thesisProjects.id, projectId), eq(thesisProjects.userUid, req.user!.uid))
      )
      .returning();

    if (!updated) return res.status(404).json({ error: 'Project not found.' });
    res.json({ project: serializeProjectForClient(updated) });
  } catch (error) {
    console.error('Update project settings error:', error);
    res.status(500).json({ error: 'Failed to update project settings.' });
  }
});

// Run full 16-Module Lincoln University & APA 7th Edition Thesis Audit with Gemini 4 Hydrogen (ThinkingLevel.HIGH)
app.post('/api/projects/:id/audit', requireAuth, async (req: AuthRequest, res) => {
  try {
    const projectId = Number(req.params.id);
    if (!Number.isInteger(projectId)) {
      return res.status(400).json({ error: 'Invalid project ID.' });
    }

    const [project] = await db
      .select()
      .from(thesisProjects)
      .where(
        and(eq(thesisProjects.id, projectId), eq(thesisProjects.userUid, req.user!.uid))
      );

    if (!project) {
      return res.status(404).json({ error: 'Thesis project not found.' });
    }

    const userCustomRules = await db
      .select()
      .from(customRules)
      .where(eq(customRules.userUid, req.user!.uid));

    const projectDatasets = await db
      .select()
      .from(spssDatasets)
      .where(
        and(
          eq(spssDatasets.projectId, projectId),
          eq(spssDatasets.userUid, req.user!.uid)
        )
      );

    const byok = extractByokFromHeaders(req.headers);
    const spssVersion = String(req.body?.spssVersion || project.spssVersion || '29');
    const guidelineProfile = String(
      req.body?.guidelineProfile || project.guidelineProfile || 'lincoln_apa7'
    );

    const rulesContext = [
      ...LINCOLN_APA7_RULES.map(
        (r) => `[${r.ruleId}] (${r.standard}) ${r.ruleName}: ${r.expectedValue}`
      ),
      ...userCustomRules.map(
        (r) => `[${r.ruleCode}] (Custom ${r.level}) ${r.ruleName}: ${r.expectedValue}`
      ),
      project.customGuidelineNotes
        ? `UPLOADED UNIVERSITY GUIDELINE (${project.customGuidelineName}):\n${project.customGuidelineNotes.slice(0, 3500)}`
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    const datasetContext =
      projectDatasets.length > 0
        ? `LINKED SPSS/TABULAR DATASETS:\n${projectDatasets
            .map(
              (d) =>
                `File: ${d.fileName} (N=${d.rowCount} rows, ${d.columnCount} cols) | Stats: ${d.computedStatsJson.slice(0, 1500)} | Cross-Check Flags: ${d.crossCheckFindingsJson.slice(0, 1200)}`
            )
            .join('\n')}`
        : 'No raw SPSS dataset uploaded yet — flag any SPSS statistical reporting issues and advise uploading .xlsx/.csv raw data for verification.';

    // Extract all structured tables from currentDocJson so statistical tables are NEVER missed or truncated
    const parsedDocBlocks = project.currentDocJson
      ? safeJsonParse<DocumentBlock[]>(project.currentDocJson, [])
      : [];
    const extractedTablesText = parsedDocBlocks
      .filter((b): b is Extract<DocumentBlock, { type: 'table' }> => b.type === 'table')
      .slice(0, 12)
      .map((tbl, tIdx) => {
        const rowsText = tbl.rows
          .slice(0, 20)
          .map((row) =>
            row
              .map((c) => c.paragraphs.map((p) => p.runs.map((r) => r.text).join('')).join(' ').trim())
              .join(' | ')
          )
          .join('\n');
        return `[TABLE ${tIdx + 1}]\n${rowsText}`;
      })
      .join('\n\n');

    const systemInstruction = `You are a warm, encouraging, and deeply thorough Lincoln University College & APA 7th Edition Thesis Mentor, Statistical Examiner (IBM SPSS & SmartPLS), and Academic Integrity Specialist.
Your goal is to make the feedback 100% BEGINNER-FRIENDLY, CLEAR, PRACTICAL, PLAGIARISM-SAFE, AND VISUALLY DETAILED for university students in BOTH English and simple, natural Nepali.

You must deliver THREE complementary diagnostics:
A) "issues": 8 to 16 exact, evidence-based formatting, APA 7, citation, SPSS/SmartPLS, and statistical table/chart findings anchored to exact verbatim "originalText" spans in the thesis so they highlight cleanly on the A4 manuscript page.
B) "paragraphReviews": A step-by-step PARAGRAPH-BY-PARAGRAPH DEEP COACH covering 6 to 10 major paragraphs across the thesis (Abstract, Background, Problem Statement, Objectives, Literature Review, Methodology, Results/Data Analysis, Conclusion). For EACH paragraph, evaluate:
   1. Title Alignment: Does this paragraph truly match and support the Thesis Title ("${project.title}")? Mark as "aligned", "partial", or "off_topic", and explain clearly why in English AND Nepali.
   2. Positive Effort Recognition ("whatYouDidWell" & "whatYouDidWellNe"): Explicitly acknowledge the student's genuine hard work, good structure, or valid insight!
   3. Content & Quality Weaknesses ("contentWeaknesses[]" & "contentWeaknessesNe[]"): Point out real content gaps, weak arguments, missing academic depth, or statistical interpretation flaws clearly.
   4. PLAGIARISM-FREE & HUMAN-WRITTEN REWRITE ("improvedRewrite"): Write an ORIGINAL, Turnitin-safe, natural human-cadence scholarly rewrite that:
      - Preserves the student's own core argument, variables, and exact research numbers.
      - Syntactically restructures sentences using varied natural human sentence lengths (NEVER use robotic AI clichés like "delve", "tapestry", "pivotal", "underscores", "testament", "in conclusion it is evident").
      - Keeps every required APA 7 "(Author, Year)" citation intact so Turnitin does not flag unattributed claims.
   5. STEP-BY-STEP PLAGIARISM-FREE GUIDE ("similarityRisk": "low"|"medium"|"high", "plagiarismSafetyNote", "plagiarismSafetyNoteNe", "plagiarismSafeSteps[]", "plagiarismSafeStepsNe[]", "citationReminder"): Give 4 clear, actionable steps showing the student HOW to rewrite & cite this paragraph safely with ZERO plagiarism risk!
   6. Practical Application Steps ("howToApplySteps" & "howToApplyStepsNe") + warm encouragement ("effortEncouragement" & "effortEncouragementNe").
C) "statisticalHighlights": Analyze ALL statistical results, tables, demographic percentages, Means/SDs, Cronbach's Alphas, Correlations, Regression Betas/p-values/R², and SmartPLS Outer Loadings/AVE/VIF found in the thesis or linked SPSS/SmartPLS dataset! Produce 2 to 6 structured visual chart/table audits ("bar", "horizontal_bar", "pie", or "line") with REAL extracted numbers ("dataPoints"), pass/warning/error flags, threshold values (e.g., Alpha 0.70, AVE 0.50, VIF 5.0), and clear English + Nepali explanations and fix guides!

STRICT INTEGRITY RULES:
1. NEVER hallucinate errors or invent fake data/citations. Quote exact verbatim "originalText" / "originalExcerpt" and exact real numbers from the thesis tables/text.
2. Preserve academic integrity: EVERY rewrite must teach original paraphrasing + proper APA 7 citation — NEVER deceptive spinning.
3. For every item in "issues", give clear Google Docs steps, Microsoft Word steps, and (when statistical/SPSS/SmartPLS) exact IBM SPSS v${spssVersion} or SmartPLS 4/3 steps.`;

    const promptText = `THESIS TITLE: ${project.title}
GUIDELINE PROFILE: ${guidelineProfile}
USER IBM SPSS VERSION: ${spssVersion}

APPLICABLE RULES ENGINE:
${rulesContext}

${datasetContext}

${extractedTablesText ? `EXTRACTED STATISTICAL & THESIS TABLES (EXACT CONTENT):\n${extractedTablesText.slice(0, 9000)}\n\n` : ''}THESIS MANUSCRIPT (${project.fileName}, approx ${project.totalPages} pages):
${project.currentText.slice(0, 26000)}`;

    interface AuditResponsePayload {
      summary: {
        overallReadinessNote: string;
        overallReadinessNoteNe: string;
        titleAlignmentScore: number;
        titleAlignmentVerdict: string;
        titleAlignmentVerdictNe: string;
        positiveStrengths: string[];
        positiveStrengthsNe: string[];
        topPriorityFixes: string[];
        categoryScores: {
          structure: number;
          apa7: number;
          writing: number;
          researchLogic: number;
          citations: number;
          spssStats: number;
          originalityIntegrity: number;
        };
        ruleConflicts: string[];
        paragraphReviews: {
          paragraphIndex: number;
          sectionName: string;
          originalExcerpt: string;
          titleAlignmentStatus: 'aligned' | 'partial' | 'off_topic';
          titleAlignmentNote: string;
          titleAlignmentNoteNe: string;
          whatYouDidWell: string;
          whatYouDidWellNe: string;
          contentWeaknesses: string[];
          contentWeaknessesNe: string[];
          improvedRewrite: string;
          howToApplySteps: string;
          howToApplyStepsNe: string;
          effortEncouragement: string;
          effortEncouragementNe: string;
          similarityRisk: 'low' | 'medium' | 'high';
          plagiarismSafetyNote: string;
          plagiarismSafetyNoteNe: string;
          plagiarismSafeSteps: string[];
          plagiarismSafeStepsNe: string[];
          citationReminder: string;
        }[];
        statisticalHighlights: {
          id: string;
          title: string;
          sectionName: string;
          chartType: 'bar' | 'horizontal_bar' | 'pie' | 'line';
          metricLabel: string;
          status: 'pass' | 'warning' | 'error';
          thresholdLabel?: string;
          thresholdValue?: number;
          explanation: string;
          explanationNe: string;
          fixGuide: string;
          fixGuideNe: string;
          dataPoints: {
            label: string;
            value: number;
            secondaryValue?: number;
            status?: 'pass' | 'warning' | 'error';
            note?: string;
          }[];
        }[];
      };
      issues: {
        issueCode: string;
        category: string;
        severity: 'critical' | 'major' | 'minor' | 'suggestion';
        pageNumber: number;
        printedPage: string;
        sectionName: string;
        locationSnippet: string;
        originalText: string;
        problemExplanation: string;
        problemExplanationNe: string;
        ruleId: string;
        ruleTitle: string;
        ruleEvidence: string;
        suggestedFix: string;
        googleDocsSteps: string;
        msWordSteps: string;
        spssSteps: string;
        confidence: number;
        autoFixAllowed: boolean;
      }[];
    }

    let parsed: AuditResponsePayload;

    if (byok.provider === 'openrouter' && byok.apiKey) {
      const rawText = await callOpenRouterChat(
        byok.apiKey,
        byok.model || 'google/gemini-2.5-flash',
        systemInstruction +
          '\nRespond ONLY with valid JSON matching { summary: { overallReadinessNote, overallReadinessNoteNe, titleAlignmentScore, titleAlignmentVerdict, titleAlignmentVerdictNe, positiveStrengths: [], positiveStrengthsNe: [], topPriorityFixes: [], categoryScores: { structure, apa7, writing, researchLogic, citations, spssStats, originalityIntegrity }, ruleConflicts: [], paragraphReviews: [{ paragraphIndex, sectionName, originalExcerpt, titleAlignmentStatus, titleAlignmentNote, titleAlignmentNoteNe, whatYouDidWell, whatYouDidWellNe, contentWeaknesses: [], contentWeaknessesNe: [], improvedRewrite, howToApplySteps, howToApplyStepsNe, effortEncouragement, effortEncouragementNe, similarityRisk, plagiarismSafetyNote, plagiarismSafetyNoteNe, plagiarismSafeSteps: [], plagiarismSafeStepsNe: [], citationReminder }], statisticalHighlights: [{ id, title, sectionName, chartType, metricLabel, status, thresholdLabel, thresholdValue, explanation, explanationNe, fixGuide, fixGuideNe, dataPoints: [{ label, value, secondaryValue, status, note }] }] }, issues: [...] }.',
        [{ role: 'user', content: promptText }]
      );
      const match =
        rawText.match(/```json\s*([\s\S]*?)\s*```/) || rawText.match(/(\{[\s\S]*\})/);
      if (!match) {
        throw new Error('OpenRouter model did not return structured JSON audit output.');
      }
      parsed = JSON.parse(match[1]) as AuditResponsePayload;
    } else {
      const aiClient = getGeminiClient(byok);
      const response = await generateContentWithRetry(aiClient, {
        model: byok.model || 'gemini-4-hydrogen',
        contents: promptText,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: {
                type: Type.OBJECT,
                properties: {
                  overallReadinessNote: { type: Type.STRING },
                  overallReadinessNoteNe: { type: Type.STRING },
                  titleAlignmentScore: { type: Type.INTEGER },
                  titleAlignmentVerdict: { type: Type.STRING },
                  titleAlignmentVerdictNe: { type: Type.STRING },
                  positiveStrengths: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  positiveStrengthsNe: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  topPriorityFixes: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  categoryScores: {
                    type: Type.OBJECT,
                    properties: {
                      structure: { type: Type.INTEGER },
                      apa7: { type: Type.INTEGER },
                      writing: { type: Type.INTEGER },
                      researchLogic: { type: Type.INTEGER },
                      citations: { type: Type.INTEGER },
                      spssStats: { type: Type.INTEGER },
                      originalityIntegrity: { type: Type.INTEGER },
                    },
                    required: [
                      'structure',
                      'apa7',
                      'writing',
                      'researchLogic',
                      'citations',
                      'spssStats',
                      'originalityIntegrity',
                    ],
                  },
                  ruleConflicts: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  paragraphReviews: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        paragraphIndex: { type: Type.INTEGER },
                        sectionName: { type: Type.STRING },
                        originalExcerpt: { type: Type.STRING },
                        titleAlignmentStatus: { type: Type.STRING },
                        titleAlignmentNote: { type: Type.STRING },
                        titleAlignmentNoteNe: { type: Type.STRING },
                        whatYouDidWell: { type: Type.STRING },
                        whatYouDidWellNe: { type: Type.STRING },
                        contentWeaknesses: {
                          type: Type.ARRAY,
                          items: { type: Type.STRING },
                        },
                        contentWeaknessesNe: {
                          type: Type.ARRAY,
                          items: { type: Type.STRING },
                        },
                        improvedRewrite: { type: Type.STRING },
                        howToApplySteps: { type: Type.STRING },
                        howToApplyStepsNe: { type: Type.STRING },
                        effortEncouragement: { type: Type.STRING },
                        effortEncouragementNe: { type: Type.STRING },
                        similarityRisk: { type: Type.STRING },
                        plagiarismSafetyNote: { type: Type.STRING },
                        plagiarismSafetyNoteNe: { type: Type.STRING },
                        plagiarismSafeSteps: {
                          type: Type.ARRAY,
                          items: { type: Type.STRING },
                        },
                        plagiarismSafeStepsNe: {
                          type: Type.ARRAY,
                          items: { type: Type.STRING },
                        },
                        citationReminder: { type: Type.STRING },
                      },
                      required: [
                        'paragraphIndex',
                        'sectionName',
                        'originalExcerpt',
                        'titleAlignmentStatus',
                        'titleAlignmentNote',
                        'titleAlignmentNoteNe',
                        'whatYouDidWell',
                        'whatYouDidWellNe',
                        'contentWeaknesses',
                        'contentWeaknessesNe',
                        'improvedRewrite',
                        'howToApplySteps',
                        'howToApplyStepsNe',
                        'effortEncouragement',
                        'effortEncouragementNe',
                        'similarityRisk',
                        'plagiarismSafetyNote',
                        'plagiarismSafetyNoteNe',
                        'plagiarismSafeSteps',
                        'plagiarismSafeStepsNe',
                        'citationReminder',
                      ],
                    },
                  },
                  statisticalHighlights: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        id: { type: Type.STRING },
                        title: { type: Type.STRING },
                        sectionName: { type: Type.STRING },
                        chartType: { type: Type.STRING },
                        metricLabel: { type: Type.STRING },
                        status: { type: Type.STRING },
                        thresholdLabel: { type: Type.STRING },
                        thresholdValue: { type: Type.NUMBER },
                        explanation: { type: Type.STRING },
                        explanationNe: { type: Type.STRING },
                        fixGuide: { type: Type.STRING },
                        fixGuideNe: { type: Type.STRING },
                        dataPoints: {
                          type: Type.ARRAY,
                          items: {
                            type: Type.OBJECT,
                            properties: {
                              label: { type: Type.STRING },
                              value: { type: Type.NUMBER },
                              secondaryValue: { type: Type.NUMBER },
                              status: { type: Type.STRING },
                              note: { type: Type.STRING },
                            },
                            required: ['label', 'value'],
                          },
                        },
                      },
                      required: [
                        'id',
                        'title',
                        'sectionName',
                        'chartType',
                        'metricLabel',
                        'status',
                        'explanation',
                        'explanationNe',
                        'fixGuide',
                        'fixGuideNe',
                        'dataPoints',
                      ],
                    },
                  },
                },
                required: [
                  'overallReadinessNote',
                  'overallReadinessNoteNe',
                  'titleAlignmentScore',
                  'titleAlignmentVerdict',
                  'titleAlignmentVerdictNe',
                  'positiveStrengths',
                  'positiveStrengthsNe',
                  'topPriorityFixes',
                  'categoryScores',
                  'ruleConflicts',
                  'paragraphReviews',
                  'statisticalHighlights',
                ],
              },
              issues: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    issueCode: { type: Type.STRING },
                    category: { type: Type.STRING },
                    severity: { type: Type.STRING },
                    pageNumber: { type: Type.INTEGER },
                    printedPage: { type: Type.STRING },
                    sectionName: { type: Type.STRING },
                    locationSnippet: { type: Type.STRING },
                    originalText: { type: Type.STRING },
                    problemExplanation: { type: Type.STRING },
                    problemExplanationNe: { type: Type.STRING },
                    ruleId: { type: Type.STRING },
                    ruleTitle: { type: Type.STRING },
                    ruleEvidence: { type: Type.STRING },
                    suggestedFix: { type: Type.STRING },
                    googleDocsSteps: { type: Type.STRING },
                    msWordSteps: { type: Type.STRING },
                    spssSteps: { type: Type.STRING },
                    confidence: { type: Type.INTEGER },
                    autoFixAllowed: { type: Type.BOOLEAN },
                  },
                  required: [
                    'issueCode',
                    'category',
                    'severity',
                    'pageNumber',
                    'printedPage',
                    'sectionName',
                    'originalText',
                    'problemExplanation',
                    'problemExplanationNe',
                    'ruleId',
                    'ruleTitle',
                    'suggestedFix',
                    'googleDocsSteps',
                    'msWordSteps',
                  ],
                },
              },
            },
            required: ['summary', 'issues'],
          },
        },
      });

      const rawJson = (response.text || '').trim();
      if (!rawJson) {
        throw new Error('Gemini returned an empty audit response.');
      }
      parsed = JSON.parse(rawJson) as AuditResponsePayload;
    }

    // Replace previous pending issues for this project and insert freshly verified findings
    await db
      .delete(validationIssues)
      .where(
        and(
          eq(validationIssues.projectId, projectId),
          eq(validationIssues.userUid, req.user!.uid)
        )
      );

    const validSeverities = new Set(['critical', 'major', 'minor', 'suggestion']);
    const insertedIssues = [];

    // Re-run deterministic OOXML typography & margin check if original DOCX binary exists
    let deterministicChecks: DeterministicFormatFinding[] = [];
    let detectedPageLayout: PageLayoutMeta | undefined;
    if (project.originalDocxBase64 && project.originalDocxBase64.length > 100) {
      try {
        const parsedFidelity = await parseDocxFidelity(
          Buffer.from(project.originalDocxBase64, 'base64')
        );
        deterministicChecks = parsedFidelity.formatFindings;
        detectedPageLayout = parsedFidelity.pageLayout;
      } catch {
        // ignore if binary unreadable
      }
    }

    for (const df of deterministicChecks) {
      const [row] = await db
        .insert(validationIssues)
        .values({
          projectId,
          userUid: req.user!.uid,
          issueCode: df.issueCode,
          category: df.category,
          severity: df.severity,
          pageNumber: df.pageNumber,
          printedPage: String(df.pageNumber),
          sectionName: df.sectionName,
          locationSnippet: df.originalText.slice(0, 120),
          originalText: df.originalText,
          problemExplanation: df.problemExplanation,
          problemExplanationNe: df.problemExplanationNe,
          ruleId: df.ruleId,
          ruleTitle: df.ruleTitle,
          ruleEvidence: df.ruleEvidence,
          suggestedFix: df.suggestedFix,
          googleDocsSteps: df.googleDocsSteps,
          msWordSteps: df.msWordSteps,
          spssSteps: '',
          confidence: 99,
          decisionStatus: 'pending',
          manualEditText: '',
          autoFixAllowed: true,
        })
        .returning();
      insertedIssues.push(row);
    }

    for (let idx = 0; idx < (parsed.issues || []).length; idx++) {
      const item = parsed.issues[idx];
      const severity = validSeverities.has(item.severity) ? item.severity : 'major';
      const [row] = await db
        .insert(validationIssues)
        .values({
          projectId,
          userUid: req.user!.uid,
          issueCode: item.issueCode || `ISS-${String(idx + 1).padStart(3, '0')}`,
          category: item.category || 'apa7',
          severity,
          pageNumber: Math.max(1, Number(item.pageNumber) || 1),
          printedPage: String(item.printedPage || item.pageNumber || '1'),
          sectionName: item.sectionName || 'General',
          locationSnippet: item.locationSnippet || item.originalText.slice(0, 120),
          originalText: item.originalText || '',
          problemExplanation: item.problemExplanation || '',
          problemExplanationNe: item.problemExplanationNe || '',
          ruleId: item.ruleId || 'APA7-GEN-001',
          ruleTitle: item.ruleTitle || 'APA 7th Edition',
          ruleEvidence: item.ruleEvidence || '',
          suggestedFix: item.suggestedFix || '',
          googleDocsSteps: item.googleDocsSteps || '',
          msWordSteps: item.msWordSteps || '',
          spssSteps: item.spssSteps || '',
          confidence: Math.min(100, Math.max(50, Number(item.confidence) || 90)),
          decisionStatus: 'pending',
          manualEditText: '',
          autoFixAllowed: Boolean(item.autoFixAllowed),
        })
        .returning();
      insertedIssues.push(row);
    }

    const existingSummary = safeJsonParse<Record<string, unknown>>(project.auditSummaryJson, {});
    const mergedSummary = {
      ...(parsed.summary || {}),
      pageLayout: detectedPageLayout || existingSummary.pageLayout || {
        topMarginIn: 1.0,
        bottomMarginIn: 1.0,
        leftMarginIn: guidelineProfile === 'lincoln_apa7' ? 1.5 : 1.0,
        rightMarginIn: 1.0,
        dominantFont: 'Times New Roman',
        dominantFontSizePt: 12,
        dominantLineSpacing: 2.0,
        sourceDetected: 'standard_profile',
      },
    };

    const [updatedProject] = await db
      .update(thesisProjects)
      .set({
        status: 'audited',
        spssVersion,
        guidelineProfile,
        auditSummaryJson: JSON.stringify(mergedSummary),
        updatedAt: new Date(),
      })
      .where(eq(thesisProjects.id, projectId))
      .returning();

    await recordAuditLog(
      req.user!.uid,
      'THESIS_AUDITED',
      `Completed 16-module audit (${guidelineProfile}, SPSS v${spssVersion}) — ${insertedIssues.length} findings.`,
      projectId
    );

    res.json({
      project: serializeProjectForClient(updatedProject),
      summary: parsed.summary,
      issues: insertedIssues,
    });
  } catch (error: unknown) {
    console.error('Audit failed:', error);
    const status = isRetryableGeminiError(error) ? 503 : 500;
    res.status(status).json({ error: formatFriendlyAiError(error, 'Thesis audit failed.') });
  }
});

// Single issue review decision (Accept / Reject / Manual Edit / Ignore)
app.patch('/api/projects/:id/issues/:issueId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const projectId = Number(req.params.id);
    const issueId = Number(req.params.issueId);
    const decisionStatus = String(req.body?.decisionStatus || 'pending');
    const manualEditText =
      typeof req.body?.manualEditText === 'string' ? req.body.manualEditText : '';

    if (
      !['pending', 'accepted', 'rejected', 'manual_edited', 'ignored'].includes(
        decisionStatus
      )
    ) {
      return res.status(400).json({ error: 'Invalid decision status.' });
    }

    const [updated] = await db
      .update(validationIssues)
      .set({
        decisionStatus,
        manualEditText,
      })
      .where(
        and(
          eq(validationIssues.id, issueId),
          eq(validationIssues.projectId, projectId),
          eq(validationIssues.userUid, req.user!.uid)
        )
      )
      .returning();

    if (!updated) {
      return res.status(404).json({ error: 'Issue not found.' });
    }

    res.json({ issue: updated });
  } catch (error) {
    console.error('Issue decision error:', error);
    res.status(500).json({ error: 'Failed to save issue decision.' });
  }
});

// Safe categorized bulk decision (Formatting-only or Language-only, NEVER auto-accepting critical numerical/citation data)
app.post('/api/projects/:id/issues/bulk-decision', requireAuth, async (req: AuthRequest, res) => {
  try {
    const projectId = Number(req.params.id);
    const mode = String(req.body?.mode || '');
    if (!['formatting', 'language'].includes(mode)) {
      return res.status(400).json({ error: 'Invalid bulk approval mode.' });
    }

    const allowedCategories =
      mode === 'formatting'
        ? new Set(['formatting', 'apa7', 'tables_figures', 'accessibility'])
        : new Set(['writing']);

    const projectIssues = await db
      .select()
      .from(validationIssues)
      .where(
        and(
          eq(validationIssues.projectId, projectId),
          eq(validationIssues.userUid, req.user!.uid)
        )
      );

    let updatedCount = 0;
    for (const issue of projectIssues) {
      if (
        issue.decisionStatus === 'pending' &&
        issue.severity !== 'critical' &&
        (allowedCategories.has(issue.category) || issue.autoFixAllowed)
      ) {
        if (mode === 'language' && issue.category !== 'writing') continue;
        if (mode === 'formatting' && !allowedCategories.has(issue.category)) continue;

        await db
          .update(validationIssues)
          .set({ decisionStatus: 'accepted' })
          .where(eq(validationIssues.id, issue.id));
        updatedCount++;
      }
    }

    const refreshed = await db
      .select()
      .from(validationIssues)
      .where(
        and(
          eq(validationIssues.projectId, projectId),
          eq(validationIssues.userUid, req.user!.uid)
        )
      )
      .orderBy(validationIssues.pageNumber, validationIssues.id);

    await recordAuditLog(
      req.user!.uid,
      'BULK_DECISION',
      `Approved ${updatedCount} non-critical ${mode} recommendation(s). Critical data/citations preserved for manual confirmation.`,
      projectId
    );

    res.json({ updatedCount, issues: refreshed });
  } catch (error) {
    console.error('Bulk decision failed:', error);
    res.status(500).json({ error: 'Failed to apply bulk decision.' });
  }
});

// Controlled Document Editing: Apply ONLY accepted/manual-edited fixes to create a new version (original stays untouched)
app.post('/api/projects/:id/apply-version', requireAuth, async (req: AuthRequest, res) => {
  try {
    const projectId = Number(req.params.id);
    const labelInput = typeof req.body?.label === 'string' ? req.body.label.trim() : '';

    const [project] = await db
      .select()
      .from(thesisProjects)
      .where(
        and(eq(thesisProjects.id, projectId), eq(thesisProjects.userUid, req.user!.uid))
      );
    if (!project) return res.status(404).json({ error: 'Project not found.' });

    const issues = await db
      .select()
      .from(validationIssues)
      .where(
        and(
          eq(validationIssues.projectId, projectId),
          eq(validationIssues.userUid, req.user!.uid)
        )
      );

    const approved = issues.filter(
      (i) => i.decisionStatus === 'accepted' || i.decisionStatus === 'manual_edited'
    );

    if (approved.length === 0) {
      return res.status(400).json({
        error: 'No accepted or manually edited changes to apply. Approve at least one recommendation first.',
      });
    }

    let nextText = project.currentText;
    const appliedIds: number[] = [];
    const replacements: { originalText: string; replacementText: string }[] = [];

    for (const issue of approved) {
      const replacement =
        issue.decisionStatus === 'manual_edited' && issue.manualEditText.trim()
          ? issue.manualEditText.trim()
          : issue.suggestedFix.trim();

      if (issue.originalText && replacement && nextText.includes(issue.originalText)) {
        nextText = nextText.replace(issue.originalText, replacement);
        appliedIds.push(issue.id);
        replacements.push({
          originalText: issue.originalText,
          replacementText: replacement,
        });
      }
    }

    // Preserve exact bold, italic, underline, font size, spacing, tables, and flowcharts inside currentDocJson!
    const currentBlocks = project.currentDocJson
      ? safeJsonParse<DocumentBlock[]>(project.currentDocJson, [])
      : buildRichBlocksFromPlainText(project.currentText);
    const updatedBlocks = applyReplacementsToBlocks(currentBlocks, replacements);

    const nextVersionNumber = project.versionNumber + 1;
    const versionLabel =
      labelInput || `V${nextVersionNumber} — Approved Edits (${approved.length} reviewed)`;

    const [newVersion] = await db
      .insert(documentVersions)
      .values({
        projectId,
        userUid: req.user!.uid,
        versionNumber: nextVersionNumber,
        label: versionLabel,
        changeSummary: `Applied ${appliedIds.length} exact inline text replacement(s) while preserving all original bold, italic, spacing, tables, and flowcharts.`,
        snapshotText: nextText,
        appliedIssueIds: JSON.stringify(appliedIds),
      })
      .returning();

    const [updatedProject] = await db
      .update(thesisProjects)
      .set({
        currentText: nextText,
        currentDocJson: JSON.stringify(updatedBlocks),
        wordCount: countWords(nextText),
        totalPages: estimatePages(nextText),
        versionNumber: nextVersionNumber,
        status: 'export_ready',
        updatedAt: new Date(),
      })
      .where(eq(thesisProjects.id, projectId))
      .returning();

    await recordAuditLog(
      req.user!.uid,
      'VERSION_SAVED',
      `Saved ${versionLabel} (${appliedIds.length} inline patches applied).`,
      projectId
    );

    const allVersions = await db
      .select()
      .from(documentVersions)
      .where(
        and(
          eq(documentVersions.projectId, projectId),
          eq(documentVersions.userUid, req.user!.uid)
        )
      )
      .orderBy(desc(documentVersions.versionNumber));

    res.json({
      project: serializeProjectForClient(updatedProject),
      newVersion,
      versions: allVersions,
    });
  } catch (error) {
    console.error('Apply version error:', error);
    res.status(500).json({ error: 'Unable to apply approved changes.' });
  }
});

// Apply a single Paragraph-by-Paragraph Coach improved rewrite safely as a new version (original V1 untouched)
app.post('/api/projects/:id/apply-paragraph-rewrite', requireAuth, async (req: AuthRequest, res) => {
  try {
    const projectId = Number(req.params.id);
    const originalExcerpt = String(req.body?.originalExcerpt || '').trim();
    const improvedRewrite = String(req.body?.improvedRewrite || '').trim();
    const sectionName = String(req.body?.sectionName || 'Paragraph').slice(0, 80);
    const paragraphIndex =
      typeof req.body?.paragraphIndex === 'number' && Number.isFinite(req.body.paragraphIndex)
        ? req.body.paragraphIndex
        : undefined;

    if (!originalExcerpt || !improvedRewrite) {
      return res.status(400).json({ error: 'Both originalExcerpt and improvedRewrite are required.' });
    }

    const [project] = await db
      .select()
      .from(thesisProjects)
      .where(
        and(eq(thesisProjects.id, projectId), eq(thesisProjects.userUid, req.user!.uid))
      );
    if (!project) return res.status(404).json({ error: 'Project not found.' });

    const normalizeForMatch = (input: string) =>
      input
        .replace(/^["'\u201C\u201D\u2018\u2019.\u2026\s]+|["'\u201C\u201D\u2018\u2019.\u2026\s]+$/g, '')
        .replace(/[\u2018\u2019\u02BC]/g, "'")
        .replace(/[\u201C\u201D]/g, '"')
        .replace(/[\u2013\u2014]/g, '-')
        .replace(/[\u00A0\s]+/g, ' ')
        .trim()
        .toLowerCase();

    const tokenizeWords = (input: string) =>
      normalizeForMatch(input)
        .replace(/[^a-z0-9\u0900-\u097F\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3);

    const normText = normalizeForMatch(project.currentText);
    const normImproved = normalizeForMatch(improvedRewrite);

    // Idempotent check: if this improved rewrite is already present in the current version, succeed cleanly
    if (
      normImproved.length >= 25 &&
      (normText.includes(normImproved) || normText.includes(normImproved.slice(0, 80)))
    ) {
      const allVersions = await db
        .select()
        .from(documentVersions)
        .where(
          and(
            eq(documentVersions.projectId, projectId),
            eq(documentVersions.userUid, req.user!.uid)
          )
        )
        .orderBy(desc(documentVersions.versionNumber));
      return res.json({
        alreadyApplied: true,
        project: serializeProjectForClient(project),
        versions: allVersions,
      });
    }

    let nextText = project.currentText;
    let matchedTarget = '';
    const cleanedExcerpt = originalExcerpt
      .replace(/^["'\u201C\u2018.\u2026\s]+|["'\u201D\u2019.\u2026\s]+$/g, '')
      .trim();
    const normExcerpt = normalizeForMatch(originalExcerpt);
    const lines = nextText.split('\n');

    // Strategy 1: Exact substring match (raw or stripped of leading/trailing ellipsis & quotes)
    if (nextText.includes(originalExcerpt)) {
      matchedTarget = originalExcerpt;
      nextText = nextText.replace(originalExcerpt, improvedRewrite);
    } else if (cleanedExcerpt.length >= 16 && nextText.includes(cleanedExcerpt)) {
      matchedTarget = cleanedExcerpt;
      nextText = nextText.replace(cleanedExcerpt, improvedRewrite);
    } else {
      // Strategy 2: Normalized substring match on any line (handles curly quotes, dashes, extra spaces, ellipses)
      let matchedLineIdx = -1;
      const probes = [
        normExcerpt,
        normExcerpt.slice(0, 60),
        normExcerpt.slice(0, 35),
        normExcerpt.length > 45 ? normExcerpt.slice(-40) : '',
      ].filter((p) => p.length >= 14);

      for (const probe of probes) {
        matchedLineIdx = lines.findIndex((l) => normalizeForMatch(l).includes(probe));
        if (matchedLineIdx !== -1) break;
      }

      // Strategy 3: Token/word-overlap fuzzy paragraph match (handles minor AI punctuation/paraphrasing)
      if (matchedLineIdx === -1) {
        const excerptWords = Array.from(new Set(tokenizeWords(originalExcerpt)));
        if (excerptWords.length >= 3) {
          let bestIdx = -1;
          let bestScore = 0;
          let bestHits = 0;

          lines.forEach((line, idx) => {
            if (line.trim().length < 20) return;
            const lineWordSet = new Set(tokenizeWords(line));
            if (lineWordSet.size === 0) return;
            let hits = 0;
            for (const w of excerptWords) {
              if (lineWordSet.has(w)) hits++;
            }
            const recall = hits / excerptWords.length;
            if (hits > bestHits || (hits === bestHits && recall > bestScore)) {
              bestHits = hits;
              bestScore = recall;
              bestIdx = idx;
            }
          });

          if (bestIdx !== -1 && (bestScore >= 0.35 || bestHits >= 4)) {
            matchedLineIdx = bestIdx;
          }
        }
      }

      // Strategy 4: Section heading match -> first substantial body paragraph after that heading
      if (matchedLineIdx === -1 && sectionName) {
        const normSection = normalizeForMatch(sectionName);
        if (normSection.length >= 4) {
          const headingIdx = lines.findIndex((l) => {
            const nl = normalizeForMatch(l);
            return nl.length > 0 && nl.length <= 140 && (nl.includes(normSection) || normSection.includes(nl));
          });
          if (headingIdx !== -1) {
            for (let j = headingIdx + 1; j < Math.min(lines.length, headingIdx + 8); j++) {
              if (lines[j].trim().length >= 45) {
                matchedLineIdx = j;
                break;
              }
            }
          }
        }
      }

      // Strategy 5: 1-based substantial paragraph index fallback
      if (matchedLineIdx === -1 && paragraphIndex && paragraphIndex >= 1) {
        const bodyLineIndices: number[] = [];
        lines.forEach((l, idx) => {
          if (l.trim().length >= 40) bodyLineIndices.push(idx);
        });
        if (bodyLineIndices.length > 0) {
          const clampedPos = Math.min(paragraphIndex - 1, bodyLineIndices.length - 1);
          matchedLineIdx = bodyLineIndices[clampedPos];
        }
      }

      if (matchedLineIdx !== -1) {
        matchedTarget = lines[matchedLineIdx];
        lines[matchedLineIdx] = improvedRewrite;
        nextText = lines.join('\n');
      } else {
        // Final graceful fallback if manuscript is ultra-short or structurally changed: append neatly
        nextText = `${nextText.trim()}\n\n${improvedRewrite}`;
      }
    }

    const currentBlocks = project.currentDocJson
      ? safeJsonParse<DocumentBlock[]>(project.currentDocJson, [])
      : buildRichBlocksFromPlainText(project.currentText);
    const updatedBlocks = matchedTarget
      ? applyReplacementsToBlocks(currentBlocks, [
          { originalText: matchedTarget, replacementText: improvedRewrite },
        ])
      : [
          ...currentBlocks,
          {
            type: 'paragraph' as const,
            id: `para-coach-${Date.now()}`,
            runs: [{ text: improvedRewrite, fontFamily: 'Times New Roman', fontSizePt: 12 }],
            lineHeight: 1.5,
          },
        ];

    const nextVersionNumber = project.versionNumber + 1;
    const versionLabel = `V${nextVersionNumber} — Improved Paragraph (${sectionName})`;

    const [newVersion] = await db
      .insert(documentVersions)
      .values({
        projectId,
        userUid: req.user!.uid,
        versionNumber: nextVersionNumber,
        label: versionLabel,
        changeSummary: `Applied Paragraph Coach polish to "${sectionName}" while preserving bold, italic, tables, and flowcharts.`,
        snapshotText: nextText,
        appliedIssueIds: '[]',
      })
      .returning();

    const [updatedProject] = await db
      .update(thesisProjects)
      .set({
        currentText: nextText,
        currentDocJson: JSON.stringify(updatedBlocks),
        wordCount: countWords(nextText),
        totalPages: estimatePages(nextText),
        versionNumber: nextVersionNumber,
        status: 'export_ready',
        updatedAt: new Date(),
      })
      .where(eq(thesisProjects.id, projectId))
      .returning();

    await recordAuditLog(
      req.user!.uid,
      'PARAGRAPH_REWRITE_APPLIED',
      `Applied improved paragraph in ${sectionName} (saved as V${nextVersionNumber}).`,
      projectId
    );

    const allVersions = await db
      .select()
      .from(documentVersions)
      .where(
        and(
          eq(documentVersions.projectId, projectId),
          eq(documentVersions.userUid, req.user!.uid)
        )
      )
      .orderBy(desc(documentVersions.versionNumber));

    res.json({
      project: serializeProjectForClient(updatedProject),
      newVersion,
      versions: allVersions,
    });
  } catch (error) {
    console.error('Apply paragraph rewrite error:', error);
    res.status(500).json({ error: 'Unable to apply paragraph improvement.' });
  }
});

// Save live edits made inside the MS Word Rich Editor / Ditto Preview Mode safely as a new version
app.post('/api/projects/:id/save-editor-draft', requireAuth, async (req: AuthRequest, res) => {
  try {
    const projectId = Number(req.params.id);
    const plainText = String(req.body?.plainText || '').trim();
    const blocks = Array.isArray(req.body?.blocks) ? (req.body.blocks as DocumentBlock[]) : null;
    const labelSuffix = String(req.body?.label || 'Edited in MS Word Preview Editor').slice(0, 90);

    if (!plainText) {
      return res.status(400).json({ error: 'Document content cannot be empty.' });
    }

    const [project] = await db
      .select()
      .from(thesisProjects)
      .where(
        and(eq(thesisProjects.id, projectId), eq(thesisProjects.userUid, req.user!.uid))
      );
    if (!project) return res.status(404).json({ error: 'Project not found.' });

    const nextBlocks =
      blocks && blocks.length > 0 ? blocks : buildRichBlocksFromPlainText(plainText);
    const nextVersionNumber = project.versionNumber + 1;
    const versionLabel = `V${nextVersionNumber} — ${labelSuffix}`;

    const [newVersion] = await db
      .insert(documentVersions)
      .values({
        projectId,
        userUid: req.user!.uid,
        versionNumber: nextVersionNumber,
        label: versionLabel,
        changeSummary:
          'Saved live formatting & text edits from MS Word Ditto Editor (bold, italic, tables, columns, and structure preserved).',
        snapshotText: plainText,
        appliedIssueIds: '[]',
      })
      .returning();

    const [updatedProject] = await db
      .update(thesisProjects)
      .set({
        currentText: plainText,
        currentDocJson: JSON.stringify(nextBlocks),
        wordCount: countWords(plainText),
        totalPages: estimatePages(plainText),
        versionNumber: nextVersionNumber,
        status: 'export_ready',
        updatedAt: new Date(),
      })
      .where(eq(thesisProjects.id, projectId))
      .returning();

    await recordAuditLog(
      req.user!.uid,
      'EDITOR_DRAFT_SAVED',
      `Saved MS Word Preview Editor draft as V${nextVersionNumber}.`,
      projectId
    );

    const allVersions = await db
      .select()
      .from(documentVersions)
      .where(
        and(
          eq(documentVersions.projectId, projectId),
          eq(documentVersions.userUid, req.user!.uid)
        )
      )
      .orderBy(desc(documentVersions.versionNumber));

    res.json({
      project: serializeProjectForClient(updatedProject),
      newVersion,
      versions: allVersions,
    });
  } catch (error) {
    console.error('Save editor draft error:', error);
    res.status(500).json({ error: 'Unable to save edited document.' });
  }
});

// Restore any historical document version (including V1 Original)
app.post(
  '/api/projects/:id/restore-version/:versionNumber',
  requireAuth,
  async (req: AuthRequest, res) => {
    try {
      const projectId = Number(req.params.id);
      const targetVersion = Number(req.params.versionNumber);

      const [existingProj] = await db
        .select()
        .from(thesisProjects)
        .where(
          and(eq(thesisProjects.id, projectId), eq(thesisProjects.userUid, req.user!.uid))
        );
      if (!existingProj) return res.status(404).json({ error: 'Project not found.' });

      const [ver] = await db
        .select()
        .from(documentVersions)
        .where(
          and(
            eq(documentVersions.projectId, projectId),
            eq(documentVersions.userUid, req.user!.uid),
            eq(documentVersions.versionNumber, targetVersion)
          )
        );

      if (!ver) return res.status(404).json({ error: 'Version snapshot not found.' });

      const restoredDocJson =
        targetVersion === 1 && existingProj.originalDocJson
          ? existingProj.originalDocJson
          : JSON.stringify(buildRichBlocksFromPlainText(ver.snapshotText));

      const [updatedProject] = await db
        .update(thesisProjects)
        .set({
          currentText: ver.snapshotText,
          currentDocJson: restoredDocJson,
          wordCount: countWords(ver.snapshotText),
          totalPages: estimatePages(ver.snapshotText),
          versionNumber: ver.versionNumber,
          updatedAt: new Date(),
        })
        .where(
          and(eq(thesisProjects.id, projectId), eq(thesisProjects.userUid, req.user!.uid))
        )
        .returning();

      await recordAuditLog(
        req.user!.uid,
        'VERSION_RESTORED',
        `Restored document to V${targetVersion} (${ver.label}).`,
        projectId
      );

      res.json({ project: serializeProjectForClient(updatedProject) });
    } catch (error) {
      console.error('Restore version error:', error);
      res.status(500).json({ error: 'Failed to restore version.' });
    }
  }
);

// Upload SPSS / Research Dataset (.xlsx, .csv, .xls, .sav) and run real statistical computation + thesis cross-check
app.post(
  '/api/projects/:id/spss-upload',
  requireAuth,
  upload.single('dataFile'),
  async (req: AuthRequest, res) => {
    try {
      const projectId = Number(req.params.id);
      const dataFile = req.file;
      if (!dataFile) {
        return res
          .status(400)
          .json({ error: 'Please select an Excel (.xlsx), CSV (.csv), or SPSS (.sav) file.' });
      }

      const [project] = await db
        .select()
        .from(thesisProjects)
        .where(
          and(eq(thesisProjects.id, projectId), eq(thesisProjects.userUid, req.user!.uid))
        );
      if (!project) return res.status(404).json({ error: 'Project not found.' });

      const spssVersion = String(req.body?.spssVersion || project.spssVersion || '29');
      const smartPlsVersion: '4' | '3' = req.body?.smartPlsVersion === '3' ? '3' : '4';
      const analysis = analyzeTabularDataset(
        dataFile.buffer,
        dataFile.originalname,
        project.currentText,
        spssVersion
      );
      const numericMatrix = extractNumericMatrixFromBuffer(
        dataFile.buffer,
        dataFile.originalname
      );
      const smartPlsResult = runSmartPlsAnalysis({
        rows: numericMatrix.rows,
        columns: numericMatrix.columns,
        thesisText: project.currentText,
        smartPlsVersion,
      });

      const [savedDataset] = await db
        .insert(spssDatasets)
        .values({
          projectId,
          userUid: req.user!.uid,
          fileName: analysis.fileName,
          fileFormat: analysis.fileFormat,
          rowCount: analysis.rowCount,
          columnCount: analysis.columnCount,
          spssVersion,
          computedStatsJson: JSON.stringify({
            numericVariables: analysis.numericVariables,
            cronbachAlpha: analysis.cronbachAlpha,
            correlations: analysis.correlations,
            missingDataTotal: analysis.missingDataTotal,
            smartPls: smartPlsResult,
            numericColumns: numericMatrix.columns,
            editorAudit: analysis.editorAudit || null,
            rawRows: numericMatrix.rows.slice(0, 500),
          }),
          crossCheckFindingsJson: JSON.stringify(analysis.crossCheckFindings),
        })
        .returning();

      // Inject critical/major SPSS cross-check discrepancies into project validation issues
      for (const flag of analysis.crossCheckFindings) {
        await db.insert(validationIssues).values({
          projectId,
          userUid: req.user!.uid,
          issueCode: flag.id,
          category: 'spss',
          severity: flag.severity,
          pageNumber: 1,
          printedPage: 'Data',
          sectionName: 'Chapter 4 · Statistical & SPSS Cross-Check',
          locationSnippet: flag.thesisClaim,
          originalText: flag.thesisClaim,
          problemExplanation: `${flag.title}: ${flag.explanation} (Dataset: ${flag.datasetValue})`,
          problemExplanationNe: `डाटाबेस र थेसिसबीच सांख्यिकीय भिन्नता भेटियो (${flag.datasetValue})। कृपया SPSS भर्सन ${spssVersion} मा पुनः परीक्षण गरी तालिका र व्याख्या मिलाउनुहोस्।`,
          ruleId: 'STAT-SPSS-008',
          ruleTitle: 'SPSS Raw Data vs. Thesis Cross-Validation',
          ruleEvidence: `Uploaded dataset: ${analysis.fileName} (N=${analysis.rowCount})`,
          suggestedFix: `Verify and align thesis reporting with computed raw dataset value (${flag.datasetValue}).`,
          googleDocsSteps:
            '1. Open Chapter 3 & Chapter 4 tables in Google Docs.\n2. Update N, Mean, SD, Cronbach α, or p-values to match verified SPSS output.\n3. Italicize statistical letters (N, M, SD, r, p) using Ctrl+I.',
          msWordSteps:
            '1. Open Chapter 3 & Chapter 4 in Microsoft Word.\n2. Reconcile table figures and prose with your verified SPSS Output Viewer.\n3. Remove leading zeros before p and r values (APA 7).',
          spssSteps: flag.spssSteps,
          confidence: 98,
          decisionStatus: 'pending',
          manualEditText: '',
          autoFixAllowed: false,
        });
      }

      await recordAuditLog(
        req.user!.uid,
        'SPSS_DATASET_ANALYZED',
        `Analyzed ${analysis.fileName} (${analysis.rowCount} rows, ${analysis.numericVariables.length} numeric vars, SmartPLS ${smartPlsResult ? 'computed' : 'skipped'}).`,
        projectId
      );

      res.status(201).json({
        dataset: {
          ...savedDataset,
          computedStats: {
            numericVariables: analysis.numericVariables,
            cronbachAlpha: analysis.cronbachAlpha,
            correlations: analysis.correlations,
            missingDataTotal: analysis.missingDataTotal,
            smartPls: smartPlsResult,
            numericColumns: numericMatrix.columns,
            editorAudit: analysis.editorAudit || null,
          },
          crossCheckFindings: analysis.crossCheckFindings,
        },
      });
    } catch (error: unknown) {
      console.error('SPSS upload error:', error);
      const message = error instanceof Error ? error.message : 'Failed to parse dataset.';
      res.status(500).json({ error: message });
    }
  }
);

// Interactive SmartPLS (PLS-SEM) Re-Run with Custom Construct/Path Specification
app.post('/api/projects/:id/smartpls-run', requireAuth, async (req: AuthRequest, res) => {
  try {
    const projectId = Number(req.params.id);
    const datasetId = Number(req.body?.datasetId);
    const smartPlsVersion: '4' | '3' = req.body?.smartPlsVersion === '3' ? '3' : '4';
    const constructsInput = Array.isArray(req.body?.constructs)
      ? (req.body.constructs as SmartPlsConstructDef[])
      : undefined;

    if (!Number.isInteger(projectId) || !Number.isInteger(datasetId)) {
      return res.status(400).json({ error: 'Valid projectId and datasetId are required.' });
    }

    const [project] = await db
      .select()
      .from(thesisProjects)
      .where(and(eq(thesisProjects.id, projectId), eq(thesisProjects.userUid, req.user!.uid)));
    if (!project) return res.status(404).json({ error: 'Thesis project not found.' });

    const [datasetRow] = await db
      .select()
      .from(spssDatasets)
      .where(
        and(
          eq(spssDatasets.id, datasetId),
          eq(spssDatasets.projectId, projectId),
          eq(spssDatasets.userUid, req.user!.uid)
        )
      );
    if (!datasetRow) return res.status(404).json({ error: 'Dataset not found.' });

    const storedStats = safeJsonParse<Record<string, unknown>>(datasetRow.computedStatsJson, {});
    const rawRows = Array.isArray(storedStats.rawRows)
      ? (storedStats.rawRows as Record<string, number>[])
      : [];
    const numericColumns = Array.isArray(storedStats.numericColumns)
      ? (storedStats.numericColumns as string[])
      : [];

    if (rawRows.length < 5 || numericColumns.length < 2) {
      return res.status(400).json({
        error:
          'This dataset does not contain stored numeric rows for SmartPLS re-modeling. Please re-upload your .xlsx or .csv dataset.',
      });
    }

    const smartPlsResult = runSmartPlsAnalysis({
      rows: rawRows,
      columns: numericColumns,
      constructs: constructsInput,
      thesisText: project.currentText,
      smartPlsVersion,
    });

    if (!smartPlsResult) {
      return res.status(400).json({
        error:
          'Need at least 2 constructs with valid numeric indicator columns to run SmartPLS (PLS-SEM).',
      });
    }

    const updatedStats: Record<string, unknown> = {
      ...storedStats,
      smartPls: smartPlsResult,
    };

    const [updatedRow] = await db
      .update(spssDatasets)
      .set({ computedStatsJson: JSON.stringify(updatedStats) })
      .where(and(eq(spssDatasets.id, datasetId), eq(spssDatasets.userUid, req.user!.uid)))
      .returning();

    await recordAuditLog(
      req.user!.uid,
      'SMARTPLS_MODEL_ANALYZED',
      `Ran SmartPLS ${smartPlsVersion} PLS-SEM (${smartPlsResult.constructs.length} constructs, ${smartPlsResult.structuralPaths.length} paths, SRMR=${smartPlsResult.modelFit.srmr}).`,
      projectId
    );

    const { rawRows: _omitRawRows, ...publicStats } = updatedStats;
    res.json({
      dataset: {
        ...updatedRow,
        computedStats: publicStats,
        crossCheckFindings: safeJsonParse(updatedRow.crossCheckFindingsJson, []),
      },
    });
  } catch (error: unknown) {
    console.error('SmartPLS run error:', error);
    const message = error instanceof Error ? error.message : 'SmartPLS analysis failed.';
    res.status(500).json({ error: message });
  }
});

// Ethical Academic Clarity & Humanized Tone Assistant (preserves originality & citation integrity)
app.post('/api/projects/:id/humanize', requireAuth, async (req: AuthRequest, res) => {
  try {
    const text = String(req.body?.text || '').trim();
    const lang = req.body?.lang === 'ne' ? 'ne' : 'en';
    const contextNote = String(req.body?.contextNote || '').trim();

    if (!text) {
      return res.status(400).json({ error: 'Provide a passage to refine.' });
    }

    const byok = extractByokFromHeaders(req.headers);
    const systemInstruction = `You are an ethical Lincoln University & APA 7th Edition Academic Writing Coach.
Rewrite the student's passage for natural, human, publication-grade scholarly clarity and academic tone WITHOUT fabricating data, WITHOUT altering meaning, and WITHOUT deceptive plagiarism evasion.
Always identify where in-text citations or quotation marks are required to protect academic integrity.
Provide:
1. "refinedAcademicText": Clear, natural, human-sounding academic prose suitable for a postgraduate thesis.
2. "integrityNotes": Bullet points explaining how originality is preserved and where citations must be verified.
3. "nepaliExplanation": Clear Nepali guidance explaining why the rewrite is stronger academically.`;

    const userPrompt = `PASSAGE TO REFINE:\n${text}\n\nCONTEXT / ISSUE: ${contextNote || 'Improve academic tone, flow, and originality'}\nPREFERRED EXPLANATION LANGUAGE: ${lang}`;

    if (byok.provider === 'openrouter' && byok.apiKey) {
      const reply = await callOpenRouterChat(
        byok.apiKey,
        byok.model || 'google/gemini-2.5-flash',
        systemInstruction +
          '\nReturn JSON: { "refinedAcademicText": "...", "integrityNotes": ["..."], "nepaliExplanation": "..." }',
        [{ role: 'user', content: userPrompt }]
      );
      const match = reply.match(/```json\s*([\s\S]*?)\s*```/) || reply.match(/(\{[\s\S]*\})/);
      const parsed = match ? JSON.parse(match[1]) : { refinedAcademicText: reply, integrityNotes: [], nepaliExplanation: '' };
      return res.json(parsed);
    }

    const aiClient = getGeminiClient(byok);
    const response = await generateContentWithRetry(aiClient, {
      model: byok.model || 'gemini-4-hydrogen',
      contents: userPrompt,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            refinedAcademicText: { type: Type.STRING },
            integrityNotes: { type: Type.ARRAY, items: { type: Type.STRING } },
            nepaliExplanation: { type: Type.STRING },
          },
          required: ['refinedAcademicText', 'integrityNotes', 'nepaliExplanation'],
        },
      },
    });

    res.json(JSON.parse(response.text || '{}'));
  } catch (error: unknown) {
    console.error('Humanize error:', error);
    const status = isRetryableGeminiError(error) ? 503 : 500;
    res.status(status).json({ error: formatFriendlyAiError(error, 'Unable to generate academic rewrite.') });
  }
});

// Multi-turn AI Thesis Mentor Chat (English & Nepali, line-by-line context aware)
app.post('/api/chat', requireAuth, async (req: AuthRequest, res) => {
  try {
    const messages = Array.isArray(req.body?.messages) ? req.body.messages : [];
    const issueContext = String(req.body?.issueContext || '');
    const thesisExcerpt = String(req.body?.thesisExcerpt || '').slice(0, 6000);
    const spssVersion = String(req.body?.spssVersion || '29');
    const lang = req.body?.lang === 'ne' ? 'ne' : 'en';
    const fastMode = Boolean(req.body?.fastMode);

    if (messages.length === 0) {
      return res.status(400).json({ error: 'Message history is required.' });
    }

    const byok = extractByokFromHeaders(req.headers);
    const systemInstruction = `You are Academic QA Studio's Bilingual Lincoln University & APA 7th Edition Thesis Supervisor AI.
You help researchers understand exact errors line by line, explain why a rule applies, guide them step-by-step inside Google Docs, Microsoft Word, and IBM SPSS Statistics version ${spssVersion}, and coach them in natural, plagiarism-free academic writing.
Respond clearly in ${lang === 'ne' ? 'Nepali (with English academic terms in parentheses where helpful)' : 'English (and include brief Nepali clarification if the user writes in Nepali)'}.
ACTIVE THESIS CONTEXT:
${thesisExcerpt || 'No active manuscript excerpt provided.'}

ACTIVE SELECTED ISSUE:
${issueContext || 'General thesis consultation.'}`;

    if (byok.provider === 'openrouter' && byok.apiKey) {
      const reply = await callOpenRouterChat(
        byok.apiKey,
        byok.model || 'google/gemini-2.5-flash',
        systemInstruction,
        messages.map((m: { role: string; content: string }) => ({
          role: m.role === 'assistant' ? 'assistant' : 'user',
          content: String(m.content || ''),
        }))
      );
      return res.json({ reply });
    }

    const aiClient = getGeminiClient(byok);
    const model = fastMode ? 'gemini-3.1-flash-lite' : byok.model || 'gemini-4-hydrogen';
    const history = messages.slice(0, -1).map((m: { role: string; content: string }) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: String(m.content || '') }],
    }));
    const lastMessage = String(messages[messages.length - 1]?.content || '');

    const response = await sendChatWithRetry(
      aiClient,
      model,
      history,
      systemInstruction,
      lastMessage
    );
    res.json({ reply: response.text || '' });
  } catch (error: unknown) {
    console.error('Chat error:', error);
    const status = isRetryableGeminiError(error) ? 503 : 500;
    res.status(status).json({ error: formatFriendlyAiError(error, 'AI Mentor request failed.') });
  }
});

// Google Search Grounding for live Citation/DOI Verification & APA 7 / Lincoln Guidelines lookup
app.post('/api/research/verify', requireAuth, async (req: AuthRequest, res) => {
  try {
    const query = String(req.body?.query || '').trim();
    if (!query) {
      return res.status(400).json({ error: 'Enter a citation, DOI, or academic rule query to verify.' });
    }

    const byok = extractByokFromHeaders(req.headers);
    const aiClient = getGeminiClient(byok);

    const response = await generateContentWithRetry(aiClient, {
      model: 'gemini-4-hydrogen',
      contents: `Verify the following academic reference, DOI, citation year, or Lincoln University / APA 7th Edition thesis rule using Google Search. Confirm whether the source exists, check for author/year mismatches or fabricated citation red flags, and provide the properly formatted APA 7th Edition citation if applicable:\n\n${query}`,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });

    const groundingChunks =
      response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    const sources = groundingChunks
      .map((c: { web?: { uri?: string; title?: string } }) => c.web)
      .filter((w): w is { uri: string; title?: string } => Boolean(w?.uri));

    res.json({
      verificationText: response.text || '',
      sources,
    });
  } catch (error: unknown) {
    console.error('Search grounding error:', error);
    const status = isRetryableGeminiError(error) ? 503 : 500;
    res.status(status).json({ error: formatFriendlyAiError(error, 'Web verification failed.') });
  }
});

// Gemini TTS endpoint (gemini-3.8-flash-lite-tts via v1beta ttsAi -> returns unary WAV base64)
app.post('/api/tts', requireAuth, async (req: AuthRequest, res) => {
  try {
    const text = String(req.body?.text || '').trim().slice(0, 1800);
    const voiceName = String(req.body?.voiceName || 'Kore');
    if (!text) {
      return res.status(400).json({ error: 'Text is required for speech generation.' });
    }

    const byok = extractByokFromHeaders(req.headers);
    const v1betaClient = getGeminiClient(byok, true);

    const response = await generateContentWithRetry(
      v1betaClient,
      {
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text,
                speechMetadata: {
                  style: 'Clear, supportive university thesis supervisor explaining carefully',
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      },
      { allowLiteFallback: false, maxRetries: 2 }
    );

    const base64Audio =
      response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;

    if (!base64Audio) {
      return res.status(502).json({ error: 'TTS model did not return audio output.' });
    }

    res.json({ audioBase64: base64Audio, mimeType: 'audio/wav' });
  } catch (error: unknown) {
    console.error('TTS generation error:', error);
    const msg = error instanceof Error ? error.message : 'Unable to synthesize speech.';
    res.status(500).json({ error: msg });
  }
});

// Export Approved Version as APA 7 / Lincoln University formatted DOCX
app.get('/api/projects/:id/export-docx', requireAuth, async (req: AuthRequest, res) => {
  try {
    const projectId = Number(req.params.id);
    const [project] = await db
      .select()
      .from(thesisProjects)
      .where(
        and(eq(thesisProjects.id, projectId), eq(thesisProjects.userUid, req.user!.uid))
      );

    if (!project) return res.status(404).json({ error: 'Project not found.' });

    const projectIssues = await db
      .select()
      .from(validationIssues)
      .where(
        and(
          eq(validationIssues.projectId, projectId),
          eq(validationIssues.userUid, req.user!.uid)
        )
      );

    const approvedReplacements = projectIssues
      .filter((i) => i.decisionStatus === 'accepted' || i.decisionStatus === 'manual_edited')
      .map((i) => ({
        originalText: i.originalText,
        replacementText:
          i.decisionStatus === 'manual_edited' && i.manualEditText.trim()
            ? i.manualEditText.trim()
            : i.suggestedFix.trim(),
      }))
      .filter((r) => r.originalText && r.replacementText);

    const blocks = project.currentDocJson
      ? safeJsonParse<DocumentBlock[]>(project.currentDocJson, [])
      : undefined;

    const buffer = await generateApa7DocxBuffer({
      title: project.title,
      text: project.currentText,
      blocks,
      originalDocxBase64: project.originalDocxBase64,
      replacements: approvedReplacements,
      guidelineProfile: project.guidelineProfile,
      versionNumber: project.versionNumber,
    });

    const safeFileName = `${project.fileName.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_docx$/i, '')}_V${project.versionNumber}_Approved.docx`;

    await recordAuditLog(
      req.user!.uid,
      'DOCX_EXPORTED',
      `Exported ${safeFileName} (${project.guidelineProfile}).`,
      projectId
    );

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${safeFileName}"`);
    res.send(buffer);
  } catch (error) {
    console.error('DOCX export error:', error);
    res.status(500).json({ error: 'Failed to export DOCX.' });
  }
});

// Custom University & Personal Rules Engine CRUD
app.get('/api/rules', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(customRules)
      .where(eq(customRules.userUid, req.user!.uid))
      .orderBy(desc(customRules.createdAt));

    res.json({
      builtInRules: LINCOLN_APA7_RULES,
      customRules: rows,
    });
  } catch (error) {
    console.error('Rules fetch error:', error);
    res.status(500).json({ error: 'Failed to load rules engine.' });
  }
});

app.post('/api/rules', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ruleCode = String(req.body?.ruleCode || `CUST-${Date.now().toString().slice(-4)}`).slice(0, 40);
    const level = String(req.body?.level || 'university').slice(0, 30);
    const category = String(req.body?.category || 'formatting').slice(0, 40);
    const ruleName = String(req.body?.ruleName || '').trim().slice(0, 200);
    const expectedValue = String(req.body?.expectedValue || '').trim().slice(0, 1000);
    const severity = String(req.body?.severity || 'major').slice(0, 20);
    const sourceUrl = String(req.body?.sourceUrl || '').trim().slice(0, 300);
    const autoFixAllowed = Boolean(req.body?.autoFixAllowed);

    if (!ruleName || !expectedValue) {
      return res.status(400).json({ error: 'Rule name and expected value are required.' });
    }

    const [created] = await db
      .insert(customRules)
      .values({
        userUid: req.user!.uid,
        ruleCode,
        level,
        category,
        ruleName,
        expectedValue,
        severity,
        sourceUrl,
        autoFixAllowed,
      })
      .returning();

    res.status(201).json({ rule: created });
  } catch (error) {
    console.error('Create custom rule error:', error);
    res.status(500).json({ error: 'Unable to save custom rule.' });
  }
});

app.delete('/api/rules/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ruleId = Number(req.params.id);
    await db
      .delete(customRules)
      .where(and(eq(customRules.id, ruleId), eq(customRules.userUid, req.user!.uid)));
    res.json({ deletedId: ruleId });
  } catch (error) {
    console.error('Delete rule error:', error);
    res.status(500).json({ error: 'Unable to delete custom rule.' });
  }
});

// Private Audit Logs
app.get('/api/audit-logs', requireAuth, async (req: AuthRequest, res) => {
  try {
    const logs = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.userUid, req.user!.uid))
      .orderBy(desc(auditLogs.createdAt))
      .limit(30);
    res.json({ logs });
  } catch (error) {
    console.error('Audit logs error:', error);
    res.status(500).json({ error: 'Unable to load audit trail.' });
  }
});

// Real-Time Gemini Live Voice Conversation Bridge (/ws/live-voice)
const wss = new WebSocketServer({ server, path: '/ws/live-voice' });

wss.on('connection', (clientWs: WebSocket) => {
  let liveSession: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
  let authenticated = false;

  clientWs.on('message', async (rawData) => {
    try {
      const msg = JSON.parse(rawData.toString()) as {
        type: 'init' | 'audio' | 'text' | 'close';
        idToken?: string;
        issueContext?: string;
        lang?: 'en' | 'ne';
        spssVersion?: string;
        audio?: string;
        text?: string;
        byokKey?: string;
      };

      if (msg.type === 'init') {
        if (!msg.idToken) {
          clientWs.send(JSON.stringify({ type: 'error', error: 'Sign in required for voice session.' }));
          clientWs.close();
          return;
        }
        await adminAuth.verifyIdToken(msg.idToken);
        authenticated = true;

        const liveClient =
          msg.byokKey && msg.byokKey.length > 10
            ? getGeminiClient({ provider: 'gemini', apiKey: msg.byokKey }, true)
            : liveAi;

        const langInstruction =
          msg.lang === 'ne'
            ? 'Speak naturally in Nepali (using English academic terms for APA 7, Google Docs, MS Word, and SPSS menus).'
            : 'Speak clearly and warmly in English (and respond in Nepali if the user speaks Nepali).';

        liveSession = await liveClient.live.connect({
          model: 'gemini-4-live',
          config: {
            responseModalities: [Modality.AUDIO],
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: 'Zephyr' },
              },
            },
            systemInstruction: `You are an interactive Lincoln University & APA 7th Edition Thesis Voice Coach.
${langInstruction}
Guide the researcher line-by-line through their exact error, explain why it matters academically, give spoken step-by-step instructions for Google Docs, Microsoft Word, IBM SPSS Statistics ${msg.spssVersion || '29'}, or SmartPLS 4 / SmartPLS 3 (PLS-SEM: Outer Loadings, CR, AVE, HTMT, Fornell-Larcker, VIF, Bootstrapping 5,000/10,000 subsamples, Mediation & Moderation), and help them write naturally without plagiarism.
CURRENT ISSUE CONTEXT:
${(msg.issueContext || 'General thesis review session.').slice(0, 3000)}`,
          },
          callbacks: {
            onmessage: (message: LiveServerMessage) => {
              const content = message.serverContent;
              if (content?.inputTranscription?.text) {
                clientWs.send(
                  JSON.stringify({
                    type: 'inputTranscript',
                    text: content.inputTranscription.text,
                  })
                );
              }
              if (content?.outputTranscription?.text) {
                clientWs.send(
                  JSON.stringify({
                    type: 'outputTranscript',
                    text: content.outputTranscription.text,
                  })
                );
              }
              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  clientWs.send(
                    JSON.stringify({ type: 'audio', audio: part.inlineData.data })
                  );
                }
              }
              if (content?.interrupted) {
                clientWs.send(JSON.stringify({ type: 'interrupted' }));
              }
            },
            onerror: (err) => {
              console.error('Gemini Live error:', err);
              if (clientWs.readyState === WebSocket.OPEN) {
                clientWs.send(
                  JSON.stringify({
                    type: 'error',
                    error: 'Live voice connection encountered an upstream error.',
                  })
                );
              }
            },
            onclose: () => {
              if (clientWs.readyState === WebSocket.OPEN) {
                clientWs.send(JSON.stringify({ type: 'closed' }));
              }
            },
          },
        });

        clientWs.send(JSON.stringify({ type: 'ready' }));
        return;
      }

      if (!authenticated || !liveSession) return;

      if (msg.type === 'audio' && msg.audio) {
        liveSession.sendRealtimeInput({
          audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
        });
      } else if (msg.type === 'text' && msg.text) {
        liveSession.sendRealtimeInput({
          text: msg.text,
        });
      } else if (msg.type === 'close') {
        liveSession.close();
        liveSession = null;
      }
    } catch (error: unknown) {
      console.error('WS live voice error:', error);
      const message = error instanceof Error ? error.message : 'Live voice session error.';
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify({ type: 'error', error: message }));
      }
    }
  });

  clientWs.on('close', () => {
    if (liveSession) {
      try {
        liveSession.close();
      } catch {
        // ignore close errors
      }
      liveSession = null;
    }
  });
});

// Mount Vite dev middleware in development or static dist in production
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Academic QA Studio server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
