export type Lang = 'en' | 'ne';

export interface AcademicRuleDef {
  ruleId: string;
  level: 'university' | 'apa7' | 'methodology' | 'ethics' | 'custom';
  category:
    | 'structure'
    | 'apa7'
    | 'writing'
    | 'research_logic'
    | 'literature'
    | 'methodology'
    | 'spss'
    | 'citations'
    | 'originality'
    | 'ai_transparency'
    | 'formatting'
    | 'tables_figures'
    | 'consistency'
    | 'ethics'
    | 'accessibility';
  standard: string;
  ruleName: string;
  ruleNameNe: string;
  expectedValue: string;
  severity: 'critical' | 'major' | 'minor' | 'suggestion';
  autoFixAllowed: boolean;
  sourceUrl: string;
  version: string;
  googleDocsGuide: string;
  msWordGuide: string;
}

export const LINCOLN_APA7_RULES: AcademicRuleDef[] = [
  {
    ruleId: 'LUC-STRUCT-001',
    level: 'university',
    category: 'structure',
    standard: 'Lincoln University College International Thesis Guideline',
    ruleName: 'Preliminary Pages Order & Required Sections',
    ruleNameNe: 'प्रारम्भिक पेजहरूको क्रम र अनिवार्य खण्डहरू',
    expectedValue:
      'Cover Page -> Title Page -> Declaration of Originality -> Supervisor Certification/Approval -> Dedication -> Acknowledgements -> Abstract (max 300-500 words + Keywords) -> Table of Contents -> List of Tables -> List of Figures -> List of Abbreviations -> Chapters 1 to 5 -> References -> Appendices.',
    severity: 'critical',
    autoFixAllowed: false,
    sourceUrl: 'https://www.lincoln.edu.my/',
    version: 'LUC Postgraduate Handbook / APA 7',
    googleDocsGuide:
      '1. Click Insert > Break > Page break after each preliminary section.\n2. Format preliminary headings using Heading 1.\n3. Click Insert > Table of contents > Page numbers to auto-generate TOC.\n4. Use Roman numerals (i, ii, iii) for preliminaries by inserting Insert > Break > Section break (next page) before Chapter 1.',
    msWordGuide:
      '1. Press Ctrl+Enter or go to Layout > Breaks > Next Page between Title, Declaration, Approval, Abstract, and TOC.\n2. Go to References > Table of Contents > Automatic Table 1.\n3. For List of Tables/Figures, apply References > Insert Caption to each table/figure, then click References > Insert Table of Figures.',
  },
  {
    ruleId: 'LUC-FORMAT-001',
    level: 'university',
    category: 'formatting',
    standard: 'Lincoln University / APA 7 Hybrid',
    ruleName: 'Page Size & Binding Margins (A4 vs Letter)',
    ruleNameNe: 'पेज साइज र बाइन्डिङ मार्जिन',
    expectedValue:
      'A4 paper (210mm x 297mm). Lincoln University binding margin: Left 1.5 inch (3.81 cm), Top/Right/Bottom 1.0 inch (2.54 cm). Note: Pure APA 7 uses 1.0 inch on all four sides — University rule takes precedence.',
    severity: 'major',
    autoFixAllowed: true,
    sourceUrl: 'https://apastyle.apa.org/style-grammar-guidelines/paper-format/margins',
    version: 'LUC Binding Spec / APA 7th Ed.',
    googleDocsGuide:
      '1. Open File > Page setup.\n2. Set Paper size to A4 (21cm x 29.7cm).\n3. Set Margins: Left = 1.5 (inches) for Lincoln binding (or 1.0 for pure APA 7), Top = 1.0, Bottom = 1.0, Right = 1.0.\n4. Click Apply to Whole document > OK.',
    msWordGuide:
      '1. Go to Layout > Size > A4.\n2. Go to Layout > Margins > Custom Margins.\n3. Set Left: 1.5" (Lincoln University binding) or 1.0" (Pure APA 7), Top/Bottom/Right: 1.0".\n4. Under Apply to, choose Whole document and click OK.',
  },
  {
    ruleId: 'APA7-FORMAT-002',
    level: 'apa7',
    category: 'apa7',
    standard: 'APA 7th Edition',
    ruleName: 'Typography, Line Spacing & First-Line Indentation',
    ruleNameNe: 'फन्ट, लाइन स्पेसिङ र प्याराग्राफ इन्डेन्टेसन',
    expectedValue:
      'Times New Roman 12pt (Lincoln standard) or Arial/Calibri 11pt; Double spacing (2.0) throughout body text and references (Lincoln allows 1.5 or 2.0 per faculty); 0.5-inch first-line indent on body paragraphs; Left-aligned (APA 7) or Justified (if Lincoln faculty requires); 0pt before/after paragraph spacing.',
    severity: 'major',
    autoFixAllowed: true,
    sourceUrl: 'https://apastyle.apa.org/style-grammar-guidelines/paper-format/line-spacing',
    version: 'APA 7th Edition',
    googleDocsGuide:
      '1. Select all body text (Ctrl+A).\n2. Set Font to Times New Roman, size 12.\n3. Click Format > Line & paragraph spacing > Double (2.0) and remove space before/after paragraph.\n4. Click Format > Align & indent > Indentation options > Special indent: First line > 0.5 inches.',
    msWordGuide:
      '1. Right-click the Normal style in Home > Styles > Modify.\n2. Set Font: Times New Roman, 12pt.\n3. Click Format > Paragraph.\n4. Under Indentation, set Special: First line by 0.5".\n5. Under Spacing, set Before: 0 pt, After: 0 pt, Line spacing: Double > OK.',
  },
  {
    ruleId: 'APA7-HEAD-003',
    level: 'apa7',
    category: 'apa7',
    standard: 'APA 7th Edition',
    ruleName: 'APA 7 Five-Level Heading Hierarchy',
    ruleNameNe: 'एपीए ७ का पाँच तहका हेडिङ नियम',
    expectedValue:
      'Level 1: Centered, Bold, Title Case. Level 2: Flush Left, Bold, Title Case. Level 3: Flush Left, Bold Italic, Title Case. Level 4: Indented 0.5", Bold, Title Case, ending with period. Level 5: Indented 0.5", Bold Italic, Title Case, ending with period.',
    severity: 'minor',
    autoFixAllowed: true,
    sourceUrl: 'https://apastyle.apa.org/style-grammar-guidelines/paper-format/headings',
    version: 'APA 7th Edition',
    googleDocsGuide:
      '1. Highlight your heading text.\n2. Format Level 1 as Centered, Bold, Title Case, Times New Roman 12pt.\n3. Click Styles dropdown > Heading 1 > Update Heading 1 to match.\n4. Repeat for Heading 2 (Flush Left, Bold) and Heading 3 (Flush Left, Bold Italic).',
    msWordGuide:
      '1. In Home > Styles, right-click Heading 1 > Modify: Times New Roman 12pt, Bold, Centered, Black.\n2. Modify Heading 2: Flush Left, Bold, Title Case.\n3. Modify Heading 3: Flush Left, Bold Italic.\n4. Apply these Styles consistently so Navigation Pane and TOC stay synchronized.',
  },
  {
    ruleId: 'APA7-CITE-004',
    level: 'apa7',
    category: 'citations',
    standard: 'APA 7th Edition',
    ruleName: 'Author-Date Citations & 3+ Authors "et al." Rule',
    ruleNameNe: 'इन-टेक्स्ट साइटेसन र तीनभन्दा बढी लेखक (et al.) नियम',
    expectedValue:
      'Parenthetical: (Author, 2023). Narrative: Author (2023). Use "&" inside parentheses (Sharma & Thapa, 2022) and "and" in narrative prose. For 3 or more authors, use "et al." from the FIRST citation: (Karki et al., 2024). Every in-text citation MUST match a Reference entry (author spelling & exact year).',
    severity: 'critical',
    autoFixAllowed: false,
    sourceUrl: 'https://apastyle.apa.org/style-grammar-guidelines/citations/basic-principles/author-date',
    version: 'APA 7th Edition',
    googleDocsGuide:
      '1. Press Ctrl+F to find all occurrences of "and" inside parentheses and replace with "&".\n2. Check every 3+ author citation and shorten to (FirstAuthor et al., Year) from the very first mention.\n3. Open Tools > Citations > Add citation source (APA 7th edition) to verify formatting.',
    msWordGuide:
      '1. Press Ctrl+H (Find & Replace) to inspect parenthetical citations.\n2. Verify every in-text author/year against References using Split View (View > Split).\n3. In References > Citations & Bibliography, select Style: APA to standardize citations, or use Zotero/Mendeley APA 7 plugin.',
  },
  {
    ruleId: 'APA7-REF-005',
    level: 'apa7',
    category: 'citations',
    standard: 'APA 7th Edition',
    ruleName: 'Reference List Hanging Indent, Alphabetical Order & Active DOI Links',
    ruleNameNe: 'रेफरेन्स लिस्ट ह्याङ्गिङ इन्डेन्ट, वर्णानुक्रम र DOI लिङ्क',
    expectedValue:
      'Alphabetical order by first author surname; 0.5-inch hanging indent; Double spaced; Journal title and volume italicized (issue number in parentheses, not italicized); Active https://doi.org/... hyperlink; No "Retrieved from" for permanent URLs; No publisher location city (removed in APA 7).',
    severity: 'major',
    autoFixAllowed: true,
    sourceUrl: 'https://apastyle.apa.org/style-grammar-guidelines/references',
    version: 'APA 7th Edition',
    googleDocsGuide:
      '1. Highlight the entire Reference list.\n2. Click Format > Align & indent > Indentation options.\n3. Under Special indent, select Hanging and enter 0.5 inches > Apply.\n4. Verify alphabetical order and convert all DOIs to https://doi.org/10.xxxx format.',
    msWordGuide:
      '1. Select all entries under References.\n2. Press Ctrl+T (shortcut for 0.5" Hanging Indent), or open Home > Paragraph > Special: Hanging 0.5".\n3. Click Home > Sort (A-Z) > Sort by Paragraphs (Text, Ascending) to enforce alphabetical ordering.\n4. Remove legacy city names before book publishers (APA 7 change).',
  },
  {
    ruleId: 'APA7-TBL-006',
    level: 'apa7',
    category: 'tables_figures',
    standard: 'APA 7th Edition',
    ruleName: 'APA 7 Table & Figure Numbering, Italic Titles, Horizontal-Only Borders',
    ruleNameNe: 'तालिका र चित्रको नम्बरिङ, इटालिक शीर्षक र बोर्डर नियम',
    expectedValue:
      'Bold Table/Figure number above (e.g., Table 4.1), followed on next line by Italic Title Case caption. APA 7 tables use ONLY horizontal borders (top, header bottom, table bottom — NO vertical lines). Every table/figure must be explicitly referenced in body text and numbered sequentially.',
    severity: 'major',
    autoFixAllowed: false,
    sourceUrl: 'https://apastyle.apa.org/style-grammar-guidelines/tables-figures/tables',
    version: 'APA 7th Edition',
    googleDocsGuide:
      '1. Select the table, right-click > Table properties > Color > Table border = 0 pt (remove all borders).\n2. Select top row cells, click the top-right border arrow inside the cell, select Top border + Bottom border = 1 pt black.\n3. Select bottom row cells and set Bottom border = 1 pt black.\n4. Place bold Table X.X above and italic title below it.',
    msWordGuide:
      '1. Click inside the table > Table Design > Borders > No Border.\n2. Select the header row > Borders > Top Border AND Bottom Border.\n3. Select the final data row > Borders > Bottom Border.\n4. Add Note. (italicized) directly beneath the table for p-value legends or data sources.',
  },
  {
    ruleId: 'METH-CONS-007',
    level: 'methodology',
    category: 'consistency',
    standard: 'International Research Methodology Standard',
    ruleName: 'Cross-Chapter Sample Size, Objectives & Hypothesis Alignment',
    ruleNameNe: 'अध्यायहरूबीच नमुना आकार (Sample Size), उद्देश्य र परिकल्पनाको एकरूपता',
    expectedValue:
      'Sample size (N), response rate, variable names, research objectives, research questions, hypotheses, and statistical tests must match identically across Abstract, Chapter 1, Chapter 3 (Methodology), Chapter 4 (Analysis), Chapter 5 (Conclusion), and Raw SPSS Dataset.',
    severity: 'critical',
    autoFixAllowed: false,
    sourceUrl: 'https://apastyle.apa.org/jars',
    version: 'APA JARS-Quant / Lincoln Research Ethics',
    googleDocsGuide:
      '1. Press Ctrl+F and search your sample size numbers (e.g., "200", "185", "N =") across every chapter.\n2. Distinguish clearly between "Target Sample Size", "Distributed Questionnaires", and "Valid Analyzed Responses (n)".\n3. Update Abstract, Chapter 3, Chapter 4 tables, and Chapter 5 conclusion so numbers match your SPSS dataset.',
    msWordGuide:
      '1. Open View > Navigation Pane (Ctrl+F) and search for "respondents", "sample", and "N =".\n2. Reconcile any discrepancy against your SPSS Descriptives N output.\n3. Add a brief explanation in Chapter 4.1 (Response Rate) if valid responses are lower than distributed questionnaires.',
  },
  {
    ruleId: 'STAT-SPSS-008',
    level: 'methodology',
    category: 'spss',
    standard: 'APA 7 Quantitative Reporting (JARS-Quant)',
    ruleName: 'Statistical Reporting Accuracy (Cronbach Alpha, Correlation, Regression, p-value)',
    ruleNameNe: 'सांख्यिकीय रिपोर्टिङ शुद्धता (SPSS मान र p-value जाँच)',
    expectedValue:
      'Report exact p-values to 3 decimal places (e.g., p = .032; use p < .001 only below .001). Italicize statistical symbols (M, SD, N, n, r, p, F, t, R², β). Omit leading zero for values that cannot exceed 1 (e.g., r = .64, p = .012, α = .84). Verify numbers directly against raw dataset/SPSS output.',
    severity: 'critical',
    autoFixAllowed: false,
    sourceUrl: 'https://apastyle.apa.org/instructional-aids/numbers-statistics-guide.pdf',
    version: 'APA 7th Ed. / IBM SPSS',
    googleDocsGuide:
      '1. Select statistical letters (M, SD, p, r, F, t, N) and press Ctrl+I to italicize.\n2. Replace "p = 0.000" from SPSS output with "p < .001" (APA 7 never reports p = .000).\n3. Cross-check every decimal digit in Chapter 4 prose against your SPSS output table.',
    msWordGuide:
      '1. Italicize statistical symbols (Ctrl+I): M, SD, r, p, t, F, df, R².\n2. Replace SPSS "Sig. = .000" with "p < .001".\n3. Omit leading zeros before decimals on p, r, and α values (e.g., p = .032, not 0.032).',
  },
  {
    ruleId: 'ORIG-ETH-009',
    level: 'ethics',
    category: 'originality',
    standard: 'Academic Integrity & Originality Policy',
    ruleName: 'Originality, Proper Attribution & Ethical Academic Humanization',
    ruleNameNe: 'मौलिकता, सही स्रोत उल्लेख र नैतिक शैक्षिक लेखन सुधार',
    expectedValue:
      'Preserve the author’s original ideas while maintaining scholarly clarity, objective academic tone, proper quotation marks for verbatim text (>40 words as block quote), and verified citations for every empirical claim. Never mask plagiarism with deceptive spinning; attribute sources transparently.',
    severity: 'major',
    autoFixAllowed: false,
    sourceUrl: 'https://www.turnitin.com/blog/what-is-a-good-similarity-score',
    version: 'Academic Integrity Framework',
    googleDocsGuide:
      '1. For direct quotes under 40 words, enclose in double quotes and add (Author, Year, p. X).\n2. For quotes 40+ words, use Format > Align & indent > Increase indent (0.5" left margin block quote) without quotation marks.\n3. Rewrite informal or repetitive sentences in your own analytical voice while retaining the original citation.',
    msWordGuide:
      '1. Wrap short verbatim text in quotation marks with page number: (Author, Year, p. 14).\n2. For 40+ word quotes, select paragraph > Layout > Indent Left: 0.5", remove quotes, double-space.\n3. Use Review > Track Changes while improving clarity so your supervisor can verify original authorship.',
  },
  {
    ruleId: 'STAT-PLS-009',
    level: 'methodology',
    category: 'spss',
    standard: 'SmartPLS (PLS-SEM) · Hair et al. (2022) & APA 7',
    ruleName: 'SmartPLS Measurement & Structural Model Reporting (Loadings, CR, AVE, HTMT, VIF, Bootstrapping)',
    ruleNameNe: 'SmartPLS (PLS-SEM) मेजरमेन्ट र स्ट्रक्चरल मोडल रिपोर्टिङ मापदण्ड (CR, AVE, HTMT, VIF, Bootstrapping)',
    expectedValue:
      'Reflective Measurement Model: Outer Loadings ≥ 0.708 (remove < 0.40), Cronbach’s α ≥ 0.70, Composite Reliability (CR / rho_c) 0.70–0.95, AVE ≥ 0.50, and Discriminant Validity via HTMT < 0.85 (max 0.90) + Fornell–Larcker (√AVE > inter-construct r). Structural Model: Inner VIF < 3.3 (max < 5.0), Bootstrapping with 5,000–10,000 subsamples reporting β, t, exact p, 95% BCa CI, R², f², Q², and SRMR < 0.08.',
    severity: 'critical',
    autoFixAllowed: false,
    sourceUrl: 'https://www.smartpls.com/documentation/',
    version: 'Hair et al. (2022) / SmartPLS 4',
    googleDocsGuide:
      '1. Present two separate APA 7 tables in Chapter 4: Table 4.X (Measurement Model: Loadings, α, CR, AVE) and Table 4.Y (Structural Model: Path, β, SE, t, p, 95% CI, f², VIF, Decision).\n2. Include an HTMT discriminant validity matrix table.\n3. Format statistical symbols in italics (β, t, p, R², f², Q²) using Ctrl+I.',
    msWordGuide:
      '1. Export SmartPLS HTML/Excel tables -> copy values into clean APA 7 horizontal-border tables in MS Word (remove vertical gridlines).\n2. Ensure Bootstrapping subsamples (5,000 or 10,000) and two-tailed α = .05 are explicitly stated in Chapter 3 & 4.\n3. Report p = 0.000 from SmartPLS output as p < .001.',
  },
];

export type SmartPlsProcedure =
  | 'measurement'
  | 'discriminant'
  | 'bootstrapping'
  | 'collinearity'
  | 'r2_f2'
  | 'plspredict'
  | 'mediation'
  | 'moderation';

export function getSmartPlsVersionGuide(
  version: '4' | '3' | string,
  procedure: SmartPlsProcedure
): string {
  const isV4 = version !== '3';
  const header = isV4
    ? '[SmartPLS 4 (Modern Workspace · Recommended 10,000 Bootstrapping Subsamples)]'
    : '[SmartPLS 3 (Classic Workspace · Standard 5,000 Bootstrapping Subsamples)]';

  switch (procedure) {
    case 'measurement':
      return isV4
        ? `${header}\n1. Open Project Explorer > double-click your PLS-SEM path model (.splsm).\n2. Click Calculate (top toolbar) > PLS-SEM algorithm.\n3. Set Weighting Scheme = Path, Maximum Iterations = 3000, Stop Criterion = 10^-7 -> Start calculation.\n4. In Report, open Quality Criteria > Construct reliability and validity (check Cronbach's α ≥ .70, rho_a, CR ≥ .70, AVE ≥ .50).\n5. Open Final Results > Outer loadings (retain ≥ 0.708; delete < 0.40 if AVE improves).`
        : `${header}\n1. Open your .splsm model canvas in SmartPLS 3.\n2. Click Calculate > PLS Algorithm.\n3. Set Weighting Scheme = Path, Max Iterations = 300 -> Start Calculation.\n4. Open Construct Reliability and Validity (verify α, rho_A, CR ≥ 0.70, AVE ≥ 0.50) and Outer Loadings (≥ 0.708).`;
    case 'discriminant':
      return isV4
        ? `${header}\n1. After running Calculate > PLS-SEM algorithm, open Report > Quality Criteria > Discriminant validity.\n2. Click Heterotrait-monotrait ratio (HTMT) - Matrix: verify all values are < 0.85 (conservative) or < 0.90 (liberal).\n3. Click Fornell-Larcker criterion: verify each diagonal value (√AVE) is higher than all correlations in its column and row.\n4. Export both matrices via "Copy to Excel" for APA 7 Chapter 4 tables.`
        : `${header}\n1. From PLS Algorithm results, click Quality Criteria > Discriminant Validity.\n2. Inspect the Heterotrait-Monotrait Ratio (HTMT) tab (must be < 0.85 / < 0.90).\n3. Inspect the Fornell-Larcker Criterion tab (diagonal √AVE > off-diagonal correlations).`;
    case 'bootstrapping':
      return isV4
        ? `${header}\n1. Click Calculate > Bootstrapping.\n2. Set Subsamples = 10000 (or 5000 minimum), Complexity = Complete bootstrapping, Confidence interval method = Bias-Corrected and Accelerated (BCa) Bootstrap, Test type = Two-tailed, Significance level = 0.05.\n3. Click Start calculation.\n4. Open Final Results > Path coefficients (Mean, STDEV, T values, p values) and Confidence intervals bias corrected.\n5. Confirm |t| ≥ 1.96, p < .05, and 95% CI does NOT cross zero (0). Never report "0.000"—write p < .001.`
        : `${header}\n1. Click Calculate > Bootstrapping.\n2. Set Subsamples = 5000, Complete Bootstrapping, BCa Bootstrap, Two-Tailed, Significance Level = 0.05 -> Start Calculation.\n3. Open Final Results > Path Coefficients and Confidence Intervals Bias Corrected to verify β, t, p, and 95% CI.`;
    case 'collinearity':
      return isV4
        ? `${header}\n1. Run Calculate > PLS-SEM algorithm.\n2. Open Report > Quality Criteria > Collinearity statistics (VIF).\n3. Inspect Outer model - List (indicator VIF < 5.0; ideal < 3.3) and Inner model - Matrix/List (construct VIF < 3.3 per Kock, 2015 / Hair et al., 2022).`
        : `${header}\n1. From PLS Algorithm results, click Quality Criteria > Collinearity Statistics (VIF).\n2. Check both Outer VIF Values and Inner VIF Values (keep below 3.3 ideally, strictly below 5.0).`;
    case 'r2_f2':
      return isV4
        ? `${header}\n1. Run Calculate > PLS-SEM algorithm.\n2. Open Report > Quality Criteria > R-square (report R² and Adjusted R² for every endogenous construct: 0.25 weak, 0.50 moderate, 0.75 substantial).\n3. Open Report > Quality Criteria > f-square to report predictor effect sizes (0.02 small, 0.15 medium, 0.35 large).`
        : `${header}\n1. From PLS Algorithm results, click Quality Criteria > R Square (note R² and R² Adjusted).\n2. Click Quality Criteria > f Square to extract effect sizes for each structural path.`;
    case 'plspredict':
      return isV4
        ? `${header}\n1. Click Calculate > PLSpredict / CVPAT (replaces Blindfolding in SmartPLS 4).\n2. Set Number of folds = 10, Number of repetitions = 10 -> Start calculation.\n3. Open MV prediction summary: confirm Q²_predict > 0 and compare PLS-SEM_RMSE against LM_RMSE (if PLS RMSE < LM RMSE for majority of indicators, model has strong out-of-sample predictive power).`
        : `${header}\n1. Click Calculate > Blindfolding.\n2. Set Omission Distance D = 7 (ensure N/D is not an integer) -> Start Calculation.\n3. Open Construct Crossvalidated Redundancy -> verify Q² (= 1 - SSE/SSO) > 0 (0.02 small, 0.15 medium, 0.35 large predictive relevance).`;
    case 'mediation':
      return isV4
        ? `${header}\n1. Draw paths IV -> Mediator, Mediator -> DV, and direct path IV -> DV on the canvas.\n2. Run Calculate > Bootstrapping (10,000 subsamples, BCa, Two-tailed).\n3. Open Final Results > Specific indirect effects (check IV -> Mediator -> DV β, t, p, and 95% CI).\n4. Compare with Direct Effect (Path coefficients): if indirect is significant & direct is non-significant = Full Mediation; if both significant = Partial Mediation (Complementary if same sign, Competitive if opposite).`
        : `${header}\n1. Connect IV -> Mediator -> DV plus direct IV -> DV.\n2. Run Calculate > Bootstrapping (5,000 subsamples, BCa).\n3. Open Final Results > Specific Indirect Effects to evaluate mediation significance and compare with Direct Effects.`;
    case 'moderation':
      return isV4
        ? `${header}\n1. Click the Moderating effect tool in the SmartPLS 4 toolbar -> click Moderator construct -> click the arrow between IV and DV (SmartPLS 4 automatically creates a Two-Stage interaction term).\n2. Run Calculate > Bootstrapping (10,000 subsamples) and inspect the interaction term (Moderator x IV -> DV) β, t, p, and f².\n3. From PLS-SEM Algorithm results, open Quality Criteria > Simple slope analysis to export the +1 SD / Mean / -1 SD moderation chart for Chapter 4.`
        : `${header}\n1. Right-click the Endogenous DV > Add Moderating Effect...\n2. Select Moderator Variable and Independent Variable; choose Calculation Method = Two-Stage and Product Term Generation = Standardized -> OK.\n3. Run Bootstrapping (5,000 subsamples) to test the interaction path and open Simple Slope Analysis under PLS Algorithm results.`;
  }
}

export function getSpssVersionGuide(
  spssVersion: string,
  testType: 'descriptives' | 'reliability' | 'correlation' | 'regression' | 'normality' | 'missing' | 'ttest' | 'anova'
): string {
  const v = spssVersion || '29';
  const versionNote =
    v === '29' || v === '28'
      ? `IBM SPSS Statistics ${v} (Modern Ribbon / Output Viewer)`
      : `IBM SPSS Statistics ${v} (Classic Menu Interface)`;

  switch (testType) {
    case 'descriptives':
      return `[${versionNote}]\n1. Click Analyze > Descriptive Statistics > Descriptives...\n2. Move all numeric study variables into the Variable(s) box.\n3. Click Options... -> check Mean, Std. deviation, Minimum, Maximum, Kurtosis, Skewness -> Continue.\n4. Click OK. Verify Valid N (listwise) matches the sample size stated in Chapter 3 & Chapter 4.`;
    case 'reliability':
      return `[${versionNote}]\n1. Click Analyze > Scale > Reliability Analysis...\n2. Move the Likert items belonging to ONE construct (e.g., Motivation Q1–Q5) into the Items box.\n3. Ensure Model is set to Alpha (Cronbach's Alpha).\n4. Click Statistics... -> check Item, Scale, and Scale if item deleted -> Continue -> OK.\n5. Report Cronbach's α (acceptable ≥ .70) and exact N of Items in Chapter 3/4.`;
    case 'correlation':
      return `[${versionNote}]\n1. Click Analyze > Correlate > Bivariate...\n2. Move your computed construct mean variables (IVs and DV) into Variables.\n3. Check Pearson, Two-tailed, and Flag significant correlations.${
        v === '29' || v === '28'
          ? '\n4. Optional in SPSS ' + v + ': Check "Show only the lower triangle" to match APA 7 table layout directly.'
          : '\n4. Copy lower-triangle r values and Sig. (2-tailed) into your APA 7 correlation table.'
      }\n5. Click OK. Never copy ".000" literally — report it as p < .001.`;
    case 'regression':
      return `[${versionNote}]\n1. Click Analyze > Regression > Linear...\n2. Move your Dependent Variable (DV) into Dependent and Independent Variables (IVs) into Independent(s).\n3. Click Statistics... -> check Estimates, Model fit, R squared change, Descriptives, Collinearity diagnostics (VIF/Tolerance), and Durbin-Watson -> Continue.\n4. Click OK. Cross-check R², Adjusted R², ANOVA F(df1, df2), standardized β, t, and exact Sig. (p-value) against your thesis table.`;
    case 'normality':
      return `[${versionNote}]\n1. Click Analyze > Descriptive Statistics > Explore...\n2. Move numeric variables into Dependent List.\n3. Click Plots... -> check Normality plots with tests (Shapiro-Wilk & Kolmogorov-Smirnov) and Histogram -> Continue.\n4. Click OK. Use Shapiro-Wilk for N < 50 and Kolmogorov-Smirnov / Skewness-Kurtosis (±2) for larger samples.`;
    case 'missing':
      return `[${versionNote}]\n1. Click Analyze > Descriptive Statistics > Frequencies...\n2. Select all questionnaire variables -> OK to inspect the Missing row.\n3. To inspect patterns, click Transform > Replace Missing Values (or listwise deletion) and document exact excluded responses in Chapter 4.1 Response Rate.`;
    case 'ttest':
      return `[${versionNote}]\n1. Click Analyze > Compare Means${v === '29' ? ' and Proportions' : ''} > Independent-Samples T Test...\n2. Move numeric outcome into Test Variable(s) and binary grouping variable into Grouping Variable -> Define Groups.\n3. Click OK. Check Levene's Test Sig. (> .05 use top row Equal variances assumed; ≤ .05 use bottom row) and report t(df) and p.`;
    case 'anova':
      return `[${versionNote}]\n1. Click Analyze > Compare Means${v === '29' ? ' and Proportions' : ''} > One-Way ANOVA...\n2. Move outcome variable into Dependent List and categorical factor into Factor.\n3. Click Post Hoc... -> check Tukey (if equal variances) and Options... -> check Descriptive & Homogeneity of variance test -> OK.`;
  }
}

export const UI_COPY = {
  en: {
    brand: 'Academic QA Studio',
    navWorkspace: 'Review Workspace',
    navSpss: 'SPSS & SmartPLS',
    navRules: 'APA 7 & Lincoln Rules',
    navGoogle: 'Google Workspace',
    navSecurity: 'Privacy & Keys',
    uploadCta: 'Upload Thesis',
    signInGoogle: 'Sign in with Google',
    signOut: 'Sign Out',
    heroSubtitle: 'Lincoln University & APA 7th Edition Thesis Validation Platform',
    originalProtected: 'Original Document Protected — AI only recommends; no changes apply until you approve.',
    loadSample: 'Load Lincoln University Demo Thesis',
    runAudit: 'Run Full 16-Module Audit',
    auditing: 'Auditing thesis across 16 academic modules...',
    documentPreview: 'Document Preview',
    aiFindings: 'Validation Findings',
    issueDetail: 'Issue Inspector & Fix Guides',
    accept: 'Accept',
    reject: 'Reject',
    editManually: 'Edit Manually',
    ignore: 'Ignore',
    acceptAllFormatting: 'Accept All Formatting',
    acceptAllLanguage: 'Accept All Language',
    applyApproved: 'Apply Approved & Save Version',
    exportDocx: 'Export Approved DOCX',
    exportReport: 'Export Audit Report',
    voiceChat: 'Line-by-Line Voice & AI Mentor',
    readAloud: 'Read Aloud (Gemini TTS)',
    verifyWeb: 'Verify Source & APA Rule (Google Search)',
    humanizeAcademic: 'Ethical Academic Clarity Rewrite',
    spssVersionPrompt: 'Select your IBM SPSS Statistics version for exact menu paths:',
    googleDocsTab: 'Google Docs Steps',
    msWordTab: 'MS Word Steps',
    spssTab: 'SPSS / SmartPLS Steps',
    versionHistory: 'Version History & Rollback',
    restoreVersion: 'Restore',
  },
  ne: {
    brand: 'Academic QA Studio',
    navWorkspace: 'थेसिस समीक्षा',
    navSpss: 'SPSS र SmartPLS',
    navRules: 'APA 7 र लिन्कन नियम',
    navGoogle: 'गुगल वर्कस्पेस',
    navSecurity: 'गोपनीयता र की',
    uploadCta: 'थेसिस अपलोड',
    signInGoogle: 'गुगलबाट साइन इन',
    signOut: 'साइन आउट',
    heroSubtitle: 'लिन्कन युनिभर्सिटी र APA 7th Edition थेसिस प्रमाणीकरण प्रणाली',
    originalProtected: 'मूल डकुमेन्ट सुरक्षित छ — तपाईंको स्वीकृति बिना कुनै परिवर्तन लागू हुँदैन।',
    loadSample: 'लिन्कन युनिभर्सिटी डेमो थेसिस लोड गर्नुहोस्',
    runAudit: '१६-मोड्युल पूर्ण अडिट चलाउनुहोस्',
    auditing: '१६ शैक्षिक मोड्युलमा थेसिस परीक्षण भइरहेको छ...',
    documentPreview: 'डकुमेन्ट प्रिभ्यु',
    aiFindings: 'पहिचान भएका त्रुटिहरू',
    issueDetail: 'त्रुटि विवरण र समाधान चरणहरू',
    accept: 'स्वीकार (Accept)',
    reject: 'अस्वीकार (Reject)',
    editManually: 'आफैँ सम्पादन',
    ignore: 'बेवास्ता',
    acceptAllFormatting: 'सबै फर्म्याटिङ स्वीकार',
    acceptAllLanguage: 'सबै भाषा सुधार स्वीकार',
    applyApproved: 'स्वीकृत सुधार लागू गरी भर्सन सेभ',
    exportDocx: 'सुधारिएको DOCX एक्सपोर्ट',
    exportReport: 'अडिट रिपोर्ट एक्सपोर्ट',
    voiceChat: 'लाइन-टु-लाइन भ्वाइस र एआई सल्लाहकार',
    readAloud: 'आवाजमा सुन्नुहोस् (Gemini TTS)',
    verifyWeb: 'स्रोत र APA नियम प्रमाणित (Google Search)',
    humanizeAcademic: 'नैतिक ह्युमनाइज र स्पष्ट लेखन',
    spssVersionPrompt: 'सही मेनु चरणको लागि तपाईंको IBM SPSS भर्सन छान्नुहोस्:',
    googleDocsTab: 'गुगल डक्स चरणहरू',
    msWordTab: 'एमएस वर्ड चरणहरू',
    spssTab: 'SPSS चरणहरू',
    versionHistory: 'भर्सन इतिहास र रिस्टोर',
    restoreVersion: 'रिस्टोर गर्नुहोस्',
  },
} as const;
