import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').default('').notNull(),
  preferredLang: text('preferred_lang').default('en').notNull(),
  spssVersion: text('spss_version').default('29').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const thesisProjects = pgTable('thesis_projects', {
  id: serial('id').primaryKey(),
  userUid: text('user_uid')
    .references(() => users.uid, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  fileName: text('file_name').notNull(),
  fileType: text('file_type').default('docx').notNull(),
  guidelineProfile: text('guideline_profile').default('lincoln_apa7').notNull(),
  customGuidelineName: text('custom_guideline_name').default('').notNull(),
  customGuidelineNotes: text('custom_guideline_notes').default('').notNull(),
  spssVersion: text('spss_version').default('29').notNull(),
  totalPages: integer('total_pages').default(1).notNull(),
  wordCount: integer('word_count').default(0).notNull(),
  originalText: text('original_text').notNull(),
  currentText: text('current_text').notNull(),
  originalDocJson: text('original_doc_json').default('').notNull(),
  currentDocJson: text('current_doc_json').default('').notNull(),
  originalDocxBase64: text('original_docx_base64').default('').notNull(),
  versionNumber: integer('version_number').default(1).notNull(),
  status: text('status').default('uploaded').notNull(),
  auditSummaryJson: text('audit_summary_json').default('{}').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const validationIssues = pgTable('validation_issues', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id')
    .references(() => thesisProjects.id, { onDelete: 'cascade' })
    .notNull(),
  userUid: text('user_uid')
    .references(() => users.uid, { onDelete: 'cascade' })
    .notNull(),
  issueCode: text('issue_code').notNull(),
  category: text('category').notNull(),
  severity: text('severity').notNull(),
  pageNumber: integer('page_number').default(1).notNull(),
  printedPage: text('printed_page').default('1').notNull(),
  sectionName: text('section_name').default('General').notNull(),
  locationSnippet: text('location_snippet').default('').notNull(),
  originalText: text('original_text').default('').notNull(),
  problemExplanation: text('problem_explanation').notNull(),
  problemExplanationNe: text('problem_explanation_ne').default('').notNull(),
  ruleId: text('rule_id').default('APA7-GEN-001').notNull(),
  ruleTitle: text('rule_title').default('APA 7th Edition').notNull(),
  ruleEvidence: text('rule_evidence').default('').notNull(),
  suggestedFix: text('suggested_fix').default('').notNull(),
  googleDocsSteps: text('google_docs_steps').default('').notNull(),
  msWordSteps: text('ms_word_steps').default('').notNull(),
  spssSteps: text('spss_steps').default('').notNull(),
  confidence: integer('confidence').default(90).notNull(),
  decisionStatus: text('decision_status').default('pending').notNull(),
  manualEditText: text('manual_edit_text').default('').notNull(),
  autoFixAllowed: boolean('auto_fix_allowed').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const documentVersions = pgTable('document_versions', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id')
    .references(() => thesisProjects.id, { onDelete: 'cascade' })
    .notNull(),
  userUid: text('user_uid')
    .references(() => users.uid, { onDelete: 'cascade' })
    .notNull(),
  versionNumber: integer('version_number').notNull(),
  label: text('label').notNull(),
  changeSummary: text('change_summary').default('').notNull(),
  snapshotText: text('snapshot_text').notNull(),
  appliedIssueIds: text('applied_issue_ids').default('[]').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const spssDatasets = pgTable('spss_datasets', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id')
    .references(() => thesisProjects.id, { onDelete: 'cascade' })
    .notNull(),
  userUid: text('user_uid')
    .references(() => users.uid, { onDelete: 'cascade' })
    .notNull(),
  fileName: text('file_name').notNull(),
  fileFormat: text('file_format').notNull(),
  rowCount: integer('row_count').default(0).notNull(),
  columnCount: integer('column_count').default(0).notNull(),
  spssVersion: text('spss_version').default('29').notNull(),
  computedStatsJson: text('computed_stats_json').default('{}').notNull(),
  crossCheckFindingsJson: text('cross_check_findings_json').default('[]').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const customRules = pgTable('custom_rules', {
  id: serial('id').primaryKey(),
  userUid: text('user_uid')
    .references(() => users.uid, { onDelete: 'cascade' })
    .notNull(),
  ruleCode: text('rule_code').notNull(),
  level: text('level').default('university').notNull(),
  category: text('category').notNull(),
  ruleName: text('rule_name').notNull(),
  expectedValue: text('expected_value').notNull(),
  severity: text('severity').default('major').notNull(),
  sourceUrl: text('source_url').default('').notNull(),
  autoFixAllowed: boolean('auto_fix_allowed').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  userUid: text('user_uid')
    .references(() => users.uid, { onDelete: 'cascade' })
    .notNull(),
  projectId: integer('project_id'),
  action: text('action').notNull(),
  details: text('details').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  projects: many(thesisProjects),
  rules: many(customRules),
}));

export const thesisProjectsRelations = relations(thesisProjects, ({ one, many }) => ({
  owner: one(users, {
    fields: [thesisProjects.userUid],
    references: [users.uid],
  }),
  issues: many(validationIssues),
  versions: many(documentVersions),
  datasets: many(spssDatasets),
}));

export const validationIssuesRelations = relations(validationIssues, ({ one }) => ({
  project: one(thesisProjects, {
    fields: [validationIssues.projectId],
    references: [thesisProjects.id],
  }),
}));

export const documentVersionsRelations = relations(documentVersions, ({ one }) => ({
  project: one(thesisProjects, {
    fields: [documentVersions.projectId],
    references: [thesisProjects.id],
  }),
}));

export const spssDatasetsRelations = relations(spssDatasets, ({ one }) => ({
  project: one(thesisProjects, {
    fields: [spssDatasets.projectId],
    references: [thesisProjects.id],
  }),
}));
