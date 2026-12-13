export interface PageLayoutMeta {
  topMarginIn: number;
  bottomMarginIn: number;
  leftMarginIn: number;
  rightMarginIn: number;
  dominantFont: string;
  dominantFontSizePt: number;
  dominantLineSpacing: number;
  sourceDetected: 'ooxml' | 'standard_profile';
}

export interface ParagraphReviewItem {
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
  similarityRisk?: 'low' | 'medium' | 'high';
  plagiarismSafetyNote?: string;
  plagiarismSafetyNoteNe?: string;
  plagiarismSafeSteps?: string[];
  plagiarismSafeStepsNe?: string[];
  citationReminder?: string;
}

export interface StatisticalChartPoint {
  label: string;
  value: number;
  secondaryValue?: number;
  status?: 'pass' | 'warning' | 'error';
  note?: string;
}

export interface StatisticalHighlightItem {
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
  dataPoints: StatisticalChartPoint[];
}

export interface AuditSummary {
  overallReadinessNote?: string;
  overallReadinessNoteNe?: string;
  titleAlignmentScore?: number;
  titleAlignmentVerdict?: string;
  titleAlignmentVerdictNe?: string;
  positiveStrengths?: string[];
  positiveStrengthsNe?: string[];
  topPriorityFixes?: string[];
  paragraphReviews?: ParagraphReviewItem[];
  statisticalHighlights?: StatisticalHighlightItem[];
  pageLayout?: PageLayoutMeta;
  categoryScores?: {
    structure: number;
    apa7: number;
    writing: number;
    researchLogic: number;
    citations: number;
    spssStats: number;
    originalityIntegrity: number;
  };
  ruleConflicts?: string[];
}

export interface DocRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  superscript?: boolean;
  subscript?: boolean;
  fontFamily?: string;
  fontSizePt?: number;
}

export interface DocParagraphBlock {
  type: 'paragraph';
  id: string;
  runs: DocRun[];
  align?: 'left' | 'center' | 'right' | 'justify';
  headingLevel?: 1 | 2 | 3 | 4;
  spaceBeforePt?: number;
  spaceAfterPt?: number;
  lineHeight?: number;
  firstLineIndentIn?: number;
  leftIndentIn?: number;
  isSpacer?: boolean;
  listPrefix?: string;
}

export interface DocTableCell {
  paragraphs: DocParagraphBlock[];
  colSpan?: number;
  isHeader?: boolean;
}

export interface DocTableBlock {
  type: 'table';
  id: string;
  rows: DocTableCell[][];
}

export interface DocImageBlock {
  type: 'image';
  id: string;
  dataUrl: string;
  alt?: string;
  widthPx?: number;
  align?: 'left' | 'center' | 'right';
}

export interface DocFlowchartBlock {
  type: 'flowchart';
  id: string;
  title?: string;
  nodes: string[];
}

export interface DocPageBreakBlock {
  type: 'pageBreak';
  id: string;
}

export type DocumentBlock =
  | DocParagraphBlock
  | DocTableBlock
  | DocImageBlock
  | DocFlowchartBlock
  | DocPageBreakBlock;

export interface ThesisProject {
  id: number;
  title: string;
  fileName: string;
  fileType: string;
  guidelineProfile: 'lincoln_apa7' | 'pure_apa7' | 'custom' | string;
  customGuidelineName?: string;
  customGuidelineNotes?: string;
  spssVersion: string;
  totalPages: number;
  wordCount: number;
  originalText?: string;
  currentText?: string;
  originalDocBlocks?: DocumentBlock[];
  currentDocBlocks?: DocumentBlock[];
  hasOriginalDocxBinary?: boolean;
  versionNumber: number;
  status: string;
  auditSummaryJson: string;
  createdAt: string;
  updatedAt: string;
}

export interface ValidationIssue {
  id: number;
  projectId: number;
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
  decisionStatus: 'pending' | 'accepted' | 'rejected' | 'manual_edited' | 'ignored';
  manualEditText: string;
  autoFixAllowed: boolean;
}

export interface DocumentVersion {
  id: number;
  projectId: number;
  versionNumber: number;
  label: string;
  changeSummary: string;
  snapshotText: string;
  appliedIssueIds: string;
  createdAt: string;
}

export interface VariableStats {
  name: string;
  validN: number;
  missingN: number;
  mean: number;
  median: number;
  mode: number | null;
  stdDev: number;
  min: number;
  max: number;
  outlierCount: number;
  skewness: number;
}

export interface CorrelationPair {
  varA: string;
  varB: string;
  r: number;
  n: number;
  approxP: number;
  significant: boolean;
}

export interface SpssCrossCheckFinding {
  id: string;
  severity: 'critical' | 'major' | 'minor';
  title: string;
  thesisClaim: string;
  datasetValue: string;
  explanation: string;
  spssSteps: string;
}

export interface SmartPlsConstructDef {
  id: string;
  name: string;
  role: 'exogenous' | 'mediator' | 'endogenous';
  indicators: string[];
}

export interface SmartPlsIndicatorLoading {
  indicator: string;
  loading: number;
  outerVif: number;
  status: 'retain' | 'borderline' | 'remove';
}

export interface SmartPlsConstructMetrics {
  id: string;
  name: string;
  role: 'exogenous' | 'mediator' | 'endogenous';
  indicators: SmartPlsIndicatorLoading[];
  cronbachAlpha: number;
  rhoA: number;
  compositeReliability: number;
  ave: number;
  rSquared: number | null;
  adjRSquared: number | null;
  convergentStatus: 'pass' | 'warning' | 'fail';
}

export interface SmartPlsMatrix {
  constructs: string[];
  values: (number | null)[][];
  flaggedPairs: { row: string; col: string; value: number; reason: string }[];
}

export interface SmartPlsPathResult {
  from: string;
  to: string;
  beta: number;
  bootstrapMean: number;
  stdError: number;
  tStat: number;
  pValue: number;
  ciLower: number;
  ciUpper: number;
  innerVif: number;
  fSquared: number;
  supported: boolean;
}

export interface SmartPlsCrossCheckFlag {
  id: string;
  severity: 'critical' | 'major' | 'minor';
  title: string;
  thesisClaim: string;
  computedValue: string;
  explanation: string;
  smartPlsSteps: string;
}

export interface SmartPlsAnalysisResult {
  smartPlsVersion: '4' | '3';
  sampleSize: number;
  bootstrapSubsamples: number;
  constructs: SmartPlsConstructDef[];
  measurementModel: SmartPlsConstructMetrics[];
  fornellLarcker: SmartPlsMatrix;
  htmtMatrix: SmartPlsMatrix;
  structuralPaths: SmartPlsPathResult[];
  modelFit: {
    srmr: number;
    status: 'good' | 'acceptable' | 'poor';
    interpretation: string;
  };
  crossCheckFlags: SmartPlsCrossCheckFlag[];
  apaSummary: string;
}

export interface SpssVariableAuditRow {
  index: number;
  name: string;
  type: 'Numeric' | 'String';
  width: number;
  decimals: number;
  label: string;
  values: string;
  missing: string;
  align: 'Right' | 'Left';
  measure: 'Scale' | 'Ordinal' | 'Nominal';
  role: 'Input';
  errors: {
    field: 'name' | 'type' | 'values' | 'measure' | 'missing';
    severity: 'error' | 'warning';
    message: string;
    messageNe: string;
    fixTip: string;
  }[];
}

export interface SpssDataCellError {
  rowIndex: number; // 0-based inside previewRows
  caseNumber: number; // 1-based SPSS row number
  colName: string;
  rawValue: string;
  errorType: 'non_numeric_text' | 'missing_blank' | 'out_of_range_outlier';
  message: string;
  messageNe: string;
  fixTip: string;
}

export interface SpssEditorAudit {
  variableRows: SpssVariableAuditRow[];
  previewColumns: string[];
  previewRows: Record<string, string>[];
  dataCellErrors: SpssDataCellError[];
  totalVariableErrors: number;
  totalDataCellErrors: number;
}

export interface SpssDatasetRecord {
  id: number;
  projectId: number;
  fileName: string;
  fileFormat: string;
  rowCount: number;
  columnCount: number;
  spssVersion: string;
  createdAt: string;
  computedStats: {
    numericVariables?: VariableStats[];
    cronbachAlpha?: {
      alpha: number | null;
      itemCount: number;
      validCases: number;
      interpretation: string;
    };
    correlations?: CorrelationPair[];
    missingDataTotal?: number;
    smartPls?: SmartPlsAnalysisResult | null;
    numericColumns?: string[];
    editorAudit?: SpssEditorAudit | null;
  };
  crossCheckFindings: SpssCrossCheckFinding[];
}

export interface CustomRuleRecord {
  id: number;
  ruleCode: string;
  level: string;
  category: string;
  ruleName: string;
  expectedValue: string;
  severity: string;
  sourceUrl: string;
  autoFixAllowed: boolean;
}

export interface AuditLogRecord {
  id: number;
  projectId: number | null;
  action: string;
  details: string;
  createdAt: string;
}

export interface ByokSettings {
  provider: 'managed' | 'gemini' | 'openrouter';
  apiKey: string;
  model: string;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}
