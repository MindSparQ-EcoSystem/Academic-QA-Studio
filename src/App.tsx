import React, { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  BookOpen,
  Upload,
  Mic,
  LogOut,
  Loader2,
  ShieldCheck,
  FileText,
  Sparkles,
  CheckCircle2,
  Database,
} from 'lucide-react';
import {
  ByokSettings,
  DocumentVersion,
  SpssDatasetRecord,
  ThesisProject,
  ValidationIssue,
} from './types';
import { Lang, UI_COPY } from './shared/academicRules';
import {
  saveWorkspacePreferences,
  signInWithGoogleWorkspace,
  signOutWorkspace,
  subscribeAuth,
  testFirestoreConnection,
} from './lib/firebase';
import { apiFetch } from './lib/api';
import { ReviewWorkspace } from './components/ReviewWorkspace';
import { SpssDataPanel } from './components/SpssDataPanel';
import { RulesEnginePanel } from './components/RulesEnginePanel';
import { GoogleWorkspacePanel } from './components/GoogleWorkspacePanel';
import { PrivacySecurityPanel } from './components/PrivacySecurityPanel';
import { UploadThesisModal } from './components/UploadThesisModal';
import { LiveVoiceChatPanel } from './components/LiveVoiceChatPanel';

type NavTab = 'workspace' | 'spss' | 'rules' | 'google' | 'security';

const GoogleGIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.45c-.28 1.48-1.12 2.74-2.38 3.58v2.98h3.85c2.25-2.07 3.57-5.12 3.57-8.8z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.93l-3.85-2.98c-1.08.72-2.46 1.15-4.08 1.15-3.13 0-5.78-2.11-6.73-4.96H1.29v3.08C3.26 21.3 7.31 24 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.27 14.28c-.24-.72-.38-1.49-.38-2.28s.14-1.56.38-2.28V6.64H1.29C.47 8.27 0 10.08 0 12s.47 3.73 1.29 5.36l3.98-3.08z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.64l3.98 3.08c.95-2.85 3.6-4.97 6.73-4.97z"
    />
  </svg>
);

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');

  const [activeTab, setActiveTab] = useState<NavTab>('workspace');
  const [lang, setLang] = useState<Lang>('en');

  // Session-only BYOK settings (strictly in React memory, never persisted to disk/localStorage)
  const [byok, setByok] = useState<ByokSettings>({
    provider: 'managed',
    apiKey: '',
    model: '',
  });

  // Workspace data
  const [projects, setProjects] = useState<ThesisProject[]>([]);
  const [activeProject, setActiveProject] = useState<ThesisProject | null>(null);
  const [issues, setIssues] = useState<ValidationIssue[]>([]);
  const [versions, setVersions] = useState<DocumentVersion[]>([]);
  const [datasets, setDatasets] = useState<SpssDatasetRecord[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [workspaceError, setWorkspaceError] = useState('');

  // Modals & Drawers
  const [uploadOpen, setUploadOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [voiceActiveIssue, setVoiceActiveIssue] = useState<ValidationIssue | null>(null);

  const t = UI_COPY[lang];

  useEffect(() => {
    void testFirestoreConnection();
    const unsub = subscribeAuth((u) => {
      setUser(u);
      setAuthReady(true);
      if (!u) {
        setProjects([]);
        setActiveProject(null);
        setIssues([]);
        setVersions([]);
        setDatasets([]);
      }
    });
    return () => unsub();
  }, []);

  const loadProjectDetail = useCallback(
    async (projectId: number) => {
      setLoadingDetail(true);
      setWorkspaceError('');
      try {
        const res = await apiFetch<{
          project: ThesisProject;
          issues: ValidationIssue[];
          versions: DocumentVersion[];
          datasets: SpssDatasetRecord[];
        }>(`/api/projects/${projectId}`, {}, byok);
        setActiveProject(res.project);
        setIssues(res.issues || []);
        setVersions(res.versions || []);
        setDatasets(res.datasets || []);
      } catch (err: unknown) {
        setWorkspaceError(
          err instanceof Error ? err.message : 'Unable to load selected thesis.'
        );
      } finally {
        setLoadingDetail(false);
      }
    },
    [byok]
  );

  const loadProjectsList = useCallback(async () => {
    setLoadingProjects(true);
    setWorkspaceError('');
    try {
      const res = await apiFetch<{ projects: ThesisProject[] }>('/api/projects', {}, byok);
      const list = res.projects || [];
      setProjects(list);
      if (list.length > 0) {
        await loadProjectDetail(list[0].id);
      } else {
        setActiveProject(null);
        setIssues([]);
        setVersions([]);
        setDatasets([]);
      }
    } catch (err: unknown) {
      setWorkspaceError(
        err instanceof Error ? err.message : 'Failed to load your thesis library.'
      );
    } finally {
      setLoadingProjects(false);
    }
  }, [byok, loadProjectDetail]);

  useEffect(() => {
    if (user) {
      void loadProjectsList();
    }
  }, [user]);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setAuthError('');
    try {
      await signInWithGoogleWorkspace();
    } catch (err: unknown) {
      setAuthError(
        err instanceof Error ? err.message : 'Google Sign-In was cancelled or failed.'
      );
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    setByok({ provider: 'managed', apiKey: '', model: '' });
    await signOutWorkspace();
  };

  const handleLanguageChange = (nextLang: Lang) => {
    setLang(nextLang);
    if (user) {
      const spssVer = (['29', '28', '27', '26', '25'].includes(activeProject?.spssVersion || '')
        ? activeProject?.spssVersion
        : '29') as '29' | '28' | '27' | '26' | '25';
      const profile = (['lincoln_apa7', 'pure_apa7', 'custom'].includes(
        activeProject?.guidelineProfile || ''
      )
        ? activeProject?.guidelineProfile
        : 'lincoln_apa7') as 'lincoln_apa7' | 'pure_apa7' | 'custom';
      void saveWorkspacePreferences({
        displayName: user.displayName || user.email || 'Researcher',
        preferredLanguage: nextLang,
        spssVersion: spssVer,
        guidelineProfile: profile,
      }).catch(() => {});
    }
  };

  const handleLoadDemoThesis = async () => {
    setLoadingDemo(true);
    setWorkspaceError('');
    try {
      const res = await apiFetch<{ project: ThesisProject }>(
        '/api/projects/demo',
        {
          method: 'POST',
          body: JSON.stringify({
            spssVersion: activeProject?.spssVersion || '29',
            guidelineProfile: 'lincoln_apa7',
          }),
        },
        byok
      );
      setProjects((prev) => [res.project, ...prev]);
      await loadProjectDetail(res.project.id);
      setActiveTab('workspace');
    } catch (err: unknown) {
      setWorkspaceError(
        err instanceof Error ? err.message : 'Failed to load demo thesis.'
      );
    } finally {
      setLoadingDemo(false);
    }
  };

  const handleProjectCreated = async (project: ThesisProject) => {
    setProjects((prev) => [project, ...prev.filter((p) => p.id !== project.id)]);
    await loadProjectDetail(project.id);
    setActiveTab('workspace');
  };

  const handleDeleteProject = async (projectId: number) => {
    await apiFetch(`/api/projects/${projectId}`, { method: 'DELETE' }, byok);
    const remaining = projects.filter((p) => p.id !== projectId);
    setProjects(remaining);
    if (activeProject?.id === projectId) {
      if (remaining.length > 0) {
        await loadProjectDetail(remaining[0].id);
      } else {
        setActiveProject(null);
        setIssues([]);
        setVersions([]);
        setDatasets([]);
      }
    }
  };

  const handleSpssVersionChange = (nextVersion: string) => {
    if (activeProject) {
      const updated = { ...activeProject, spssVersion: nextVersion };
      setActiveProject(updated);
      setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    }
    if (user && ['29', '28', '27', '26', '25'].includes(nextVersion)) {
      const profile = (['lincoln_apa7', 'pure_apa7', 'custom'].includes(
        activeProject?.guidelineProfile || ''
      )
        ? activeProject?.guidelineProfile
        : 'lincoln_apa7') as 'lincoln_apa7' | 'pure_apa7' | 'custom';
      void saveWorkspacePreferences({
        displayName: user.displayName || user.email || 'Researcher',
        preferredLanguage: lang,
        spssVersion: nextVersion as '29' | '28' | '27' | '26' | '25',
        guidelineProfile: profile,
      }).catch(() => {});
    }
  };

  const navItems: { id: NavTab; label: string }[] = [
    { id: 'workspace', label: t.navWorkspace },
    { id: 'spss', label: t.navSpss },
    { id: 'rules', label: t.navRules },
    { id: 'google', label: t.navGoogle },
    { id: 'security', label: t.navSecurity },
  ];

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#111827] flex flex-col">
      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="h-12 bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-[1600px] mx-auto h-full px-4 flex items-center justify-between gap-4">
          {/* Zone 1: Brand Wordmark */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="w-7 h-7 rounded bg-[#1E3A5F] text-white flex items-center justify-center">
              <BookOpen className="w-3.5 h-3.5" />
            </div>
            <span className="text-sm font-bold tracking-tight text-[#0F172A] whitespace-nowrap">
              {t.brand}
            </span>
          </div>

          {/* Zone 2: Primary Navigation (5 crisp single-line links) */}
          {user ? (
            <nav className="flex items-center gap-6 h-full overflow-x-auto" aria-label="Primary">
              {navItems.map((item) => {
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`h-full inline-flex items-center text-[13px] font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                      isActive
                        ? 'border-[#1E3A5F] text-[#1E3A5F] font-semibold'
                        : 'border-transparent text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </nav>
          ) : (
            <div className="hidden md:flex items-center gap-6 text-[13px] text-slate-500 whitespace-nowrap">
              <span>Lincoln University College</span>
              <span className="text-slate-300">·</span>
              <span>APA 7th Edition</span>
              <span className="text-slate-300">·</span>
              <span>SPSS Cross-Verification</span>
            </div>
          )}

          {/* Zone 3: Single Primary Action CTA */}
          <div className="shrink-0">
            {user ? (
              <button
                type="button"
                onClick={() => setUploadOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#1E3A5F] text-white rounded-md hover:bg-[#152B47] transition-colors whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                {t.uploadCta}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={signingIn}
                className="inline-flex items-center gap-2.5 px-4 py-2 text-[13px] font-medium bg-white text-[#1F1F1F] border border-[#DADCE0] rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap disabled:opacity-60"
              >
                {signingIn ? (
                  <Loader2 className="w-4 h-4 animate-spin text-slate-500" />
                ) : (
                  <GoogleGIcon className="w-4 h-4" />
                )}
                {t.signInGoogle}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Slim Workspace Context Sub-Bar (signed-in utility controls) */}
      {user && (
        <div className="bg-slate-50 border-b border-slate-200">
          <div className="max-w-[1600px] mx-auto px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              {projects.length > 0 ? (
                <div className="flex items-center gap-2">
                  <label htmlFor="project-select" className="text-slate-500 font-medium">
                    {lang === 'ne' ? 'थेसिस:' : 'Manuscript:'}
                  </label>
                  <select
                    id="project-select"
                    value={activeProject?.id ?? ''}
                    onChange={(e) => {
                      const id = Number(e.target.value);
                      if (id) void loadProjectDetail(id);
                    }}
                    className="max-w-[320px] truncate px-2.5 py-1 bg-white border border-slate-300 rounded text-xs font-medium text-slate-800 focus:outline-none focus:border-[#1E3A5F]"
                  >
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title} (V{p.versionNumber})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <span className="text-slate-500">
                  {lang === 'ne'
                    ? 'कुनै थेसिस लोड गरिएको छैन'
                    : 'No manuscript loaded yet'}
                </span>
              )}

              <button
                type="button"
                onClick={handleLoadDemoThesis}
                disabled={loadingDemo}
                className="inline-flex items-center gap-1.5 text-slate-700 hover:text-[#1E3A5F] font-medium underline underline-offset-2 disabled:opacity-50"
              >
                {loadingDemo && <Loader2 className="w-3 h-3 animate-spin" />}
                {lang === 'ne' ? 'लिन्कन डेमो लोड' : 'Load Lincoln Demo'}
              </button>

              <span className="text-slate-300">·</span>

              <button
                type="button"
                onClick={() => {
                  setVoiceActiveIssue(null);
                  setVoiceOpen(true);
                }}
                className="inline-flex items-center gap-1.5 text-[#1E3A5F] hover:text-[#152B47] font-semibold"
              >
                <Mic className="w-3.5 h-3.5" />
                {t.voiceChat}
              </button>
            </div>

            <div className="flex items-center gap-4 text-slate-600">
              <div className="inline-flex items-center border border-slate-300 rounded bg-white overflow-hidden">
                <button
                  type="button"
                  onClick={() => handleLanguageChange('en')}
                  className={`px-2 py-0.5 text-[11px] font-semibold ${
                    lang === 'en'
                      ? 'bg-[#1E3A5F] text-white'
                      : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => handleLanguageChange('ne')}
                  className={`px-2 py-0.5 text-[11px] font-semibold ${
                    lang === 'ne'
                      ? 'bg-[#1E3A5F] text-white'
                      : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  नेपाली
                </button>
              </div>

              <span className="hidden lg:inline text-[11px] text-slate-500 font-mono">
                {byok.provider === 'managed'
                  ? 'AI: Server Proxy'
                  : byok.provider === 'gemini'
                    ? 'AI: Personal Gemini BYOK'
                    : 'AI: OpenRouter BYOK'}
              </span>

              <span className="hidden sm:inline text-slate-300">·</span>
              <span className="hidden sm:inline text-slate-700 truncate max-w-[180px]">
                {user.email}
              </span>
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1 text-slate-600 hover:text-red-700 font-medium"
              >
                <LogOut className="w-3.5 h-3.5" />
                {t.signOut}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 max-w-[1600px] w-full mx-auto px-4 py-3">
        {!authReady ? (
          <div className="min-h-[60vh] flex items-center justify-center">
            <div className="flex items-center gap-2.5 text-sm text-slate-600">
              <Loader2 className="w-4 h-4 animate-spin text-[#1E3A5F]" />
              Initializing secure academic workspace...
            </div>
          </div>
        ) : !user ? (
          /* Signed-Out Editorial Landing & Sign-In Gate */
          <div className="max-w-6xl mx-auto py-8 lg:py-14 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-6 space-y-6">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-widest text-[#1E3A5F]">
                  {t.heroSubtitle}
                </p>
                <div className="inline-flex items-center border border-slate-300 rounded bg-white overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setLang('en')}
                    className={`px-2.5 py-1 text-xs font-semibold ${
                      lang === 'en' ? 'bg-[#1E3A5F] text-white' : 'text-slate-600'
                    }`}
                  >
                    English
                  </button>
                  <button
                    type="button"
                    onClick={() => setLang('ne')}
                    className={`px-2.5 py-1 text-xs font-semibold ${
                      lang === 'ne' ? 'bg-[#1E3A5F] text-white' : 'text-slate-600'
                    }`}
                  >
                    नेपाली
                  </button>
                </div>
              </div>

              <h1 className="font-serif text-3xl lg:text-4xl font-semibold text-slate-900 leading-tight">
                {lang === 'ne'
                  ? 'लिन्कन युनिभर्सिटी र APA 7th Edition अनुसार तपाईंको थेसिस र SPSS डाटाको प्रमाण-आधारित प्रमाणीकरण।'
                  : 'Evidence-based validation for Lincoln University theses, APA 7th Edition formatting, and SPSS datasets.'}
              </h1>

              <p className="text-sm text-slate-600 leading-relaxed">
                {lang === 'ne'
                  ? 'आफ्नो Word (.docx) वा PDF थेसिस र SPSS/Excel डाटा अपलोड गर्नुहोस्। साइड-बाइ-साइड प्रिभ्युमा प्रत्येक पृष्ठको त्रुटि हेर्नुहोस्, Google Docs, MS Word र IBM SPSS (v25–v29) मा चरणबद्ध समाधान सिक्नुहोस्, र लाइभ भ्वाइस च्याटबाट स्पष्ट बुझ्नुहोस्।'
                  : 'Upload your Word (.docx), PDF, or PowerPoint manuscript alongside your SPSS/Excel dataset. Review page-by-page annotations side by side, follow exact step-by-step guides for Google Docs, Microsoft Word, and IBM SPSS (v25–v29), and discuss every finding through live voice mentoring.'}
              </p>

              <div className="space-y-3 pt-1">
                <div className="flex items-start gap-3 text-xs text-slate-700">
                  <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold text-slate-900">
                      Original Document Protection:
                    </span>{' '}
                    AI never auto-rewrites your thesis. Accept, reject, or manually edit each
                    recommendation with full V1/V2/V3 version rollback and APA 7 DOCX export.
                  </div>
                </div>
                <div className="flex items-start gap-3 text-xs text-slate-700">
                  <Database className="w-4 h-4 text-[#1E3A5F] shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold text-slate-900">
                      Real Statistical Cross-Check:
                    </span>{' '}
                    Upload .xlsx, .csv, or .sav survey data to verify N, Mean, SD, Outliers,
                    Cronbach&apos;s α, and Pearson r/p against Chapter 4 tables.
                  </div>
                </div>
                <div className="flex items-start gap-3 text-xs text-slate-700">
                  <CheckCircle2 className="w-4 h-4 text-[#1E3A5F] shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold text-slate-900">
                      Ethical Academic Clarity &amp; Source Grounding:
                    </span>{' '}
                    Improve academic tone without deceptive plagiarism spinning, and verify DOIs or
                    APA 7 rules live via Google Search.
                  </div>
                </div>
              </div>

              <div className="pt-2 space-y-3">
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={signingIn}
                  className="inline-flex items-center gap-3 px-5 py-3 text-sm font-medium bg-white text-[#1F1F1F] border border-[#DADCE0] rounded-md shadow-xs hover:bg-slate-50 transition-colors disabled:opacity-60"
                >
                  {signingIn ? (
                    <Loader2 className="w-4 h-4 animate-spin text-slate-600" />
                  ) : (
                    <GoogleGIcon className="w-5 h-5" />
                  )}
                  {lang === 'ne'
                    ? 'आफ्नो निजी कार्यक्षेत्र खोल्न Google बाट साइन इन गर्नुहोस्'
                    : 'Sign in with Google to open your private workspace'}
                </button>
                {authError && <p className="text-xs text-red-700">{authError}</p>}
                <p className="text-[11px] text-slate-500">
                  Private per-user PostgreSQL &amp; Firestore isolation · Optional Google Drive,
                  Docs, Gmail, Calendar &amp; Meet sync · Session-only BYOK support
                </p>
              </div>
            </div>

            {/* Right Column: Clean Editorial Preview Card of the 3-Pane Reviewer */}
            <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg overflow-hidden shadow-xs">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800">
                  Lincoln_University_MBA_Thesis_Draft.docx
                </span>
                <span className="font-mono text-slate-500 tabular-nums">
                  Page 14 · V1 Original Protected
                </span>
              </div>
              <div className="p-6 space-y-5">
                <div className="font-serif text-[14px] leading-7 text-slate-800 space-y-3 border-b border-slate-200 pb-5">
                  <p className="font-bold text-slate-900">CHAPTER 4: DATA ANALYSIS AND FINDINGS</p>
                  <p>
                    A total of{' '}
                    <span className="bg-red-100/90 border-b-2 border-red-500 px-0.5">
                      300 valid questionnaires
                    </span>{' '}
                    were analyzed using IBM SPSS Statistics. As reported by{' '}
                    <span className="bg-amber-100/90 border-b-2 border-amber-500 px-0.5">
                      Shrestha, Adhikari, &amp; Karki (2021)
                    </span>
                    , digital banking adoption significantly improved satisfaction (
                    <span className="bg-sky-100/80 border-b-2 border-sky-500 px-0.5">
                      p = .000
                    </span>
                    ).
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div className="space-y-1.5">
                    <p className="font-mono text-[11px] text-red-700 font-semibold">
                      CRITICAL · SPSS-CROSS-01
                    </p>
                    <p className="font-semibold text-slate-900">
                      Sample Size Mismatch (Claimed 300 vs Dataset N = 25)
                    </p>
                    <p className="text-slate-600 leading-relaxed">
                      Verify Valid N in SPSS v29 via{' '}
                      <span className="font-mono text-slate-800">
                        Analyze &gt; Descriptive Statistics &gt; Descriptives
                      </span>{' '}
                      before exporting Chapter 4.
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <p className="font-mono text-[11px] text-amber-700 font-semibold">
                      MAJOR · APA7-CITE-03
                    </p>
                    <p className="font-semibold text-slate-900">
                      3+ Authors Require &ldquo;et al.&rdquo; from First Citation
                    </p>
                    <p className="text-slate-600 leading-relaxed">
                      Change to <span className="font-mono text-slate-800">Shrestha et al. (2021)</span>{' '}
                      and report exact p-value as{' '}
                      <span className="font-mono text-slate-800">p &lt; .001</span> per APA 7th Ed.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* Signed-In Application Workspace */
          <div className="space-y-4">
            {workspaceError && (
              <div className="bg-red-50 border border-red-200 text-red-800 text-xs px-4 py-2.5 rounded-md flex items-center justify-between">
                <span>{workspaceError}</span>
                <button
                  type="button"
                  onClick={() => setWorkspaceError('')}
                  className="text-red-700 font-semibold underline"
                >
                  Dismiss
                </button>
              </div>
            )}

            {activeTab === 'workspace' && (
              <>
                {loadingProjects || loadingDetail ? (
                  <div className="bg-white border border-slate-200 rounded-lg p-12 flex items-center justify-center gap-3 text-sm text-slate-600">
                    <Loader2 className="w-4 h-4 animate-spin text-[#1E3A5F]" />
                    {lang === 'ne'
                      ? 'तपाईंको निजी थेसिस कार्यक्षेत्र लोड हुँदैछ...'
                      : 'Loading your private thesis workspace...'}
                  </div>
                ) : activeProject ? (
                  <ReviewWorkspace
                    lang={lang}
                    project={activeProject}
                    issues={issues}
                    versions={versions}
                    byok={byok}
                    onProjectChange={(updated) => {
                      setActiveProject(updated);
                      setProjects((prev) =>
                        prev.map((p) => (p.id === updated.id ? updated : p))
                      );
                    }}
                    onIssuesChange={setIssues}
                    onVersionsChange={setVersions}
                    onOpenVoiceMentor={(issue) => {
                      setVoiceActiveIssue(issue);
                      setVoiceOpen(true);
                    }}
                    onOpenUploadModal={() => setUploadOpen(true)}
                    onOpenSpssTab={() => setActiveTab('spss')}
                  />
                ) : (
                  /* Empty Signed-In Onboarding State */
                  <div className="max-w-3xl mx-auto my-10 bg-white border border-slate-200 rounded-lg p-8 space-y-6">
                    <div className="space-y-2">
                      <p className="text-xs font-semibold uppercase tracking-widest text-[#1E3A5F]">
                        {t.heroSubtitle}
                      </p>
                      <h2 className="font-serif text-2xl font-semibold text-slate-900">
                        {lang === 'ne'
                          ? 'आफ्नो पहिलो थेसिस वा अनुसन्धान डकुमेन्ट सुरु गर्नुहोस्'
                          : 'Start validating your first thesis or research manuscript'}
                      </h2>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {t.originalProtected}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <button
                        type="button"
                        onClick={() => setUploadOpen(true)}
                        className="text-left p-5 border border-slate-200 rounded-lg hover:border-[#1E3A5F] hover:bg-slate-50/70 transition-colors space-y-2"
                      >
                        <div className="w-9 h-9 rounded bg-[#1E3A5F] text-white flex items-center justify-center">
                          <Upload className="w-4 h-4" />
                        </div>
                        <p className="text-sm font-semibold text-slate-900">
                          {lang === 'ne'
                            ? 'आफ्नो थेसिस अपलोड गर्नुहोस्'
                            : 'Upload Your Thesis Manuscript'}
                        </p>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          Supports Word (.docx), PDF (.pdf), PowerPoint (.pptx), or plain text plus
                          optional official University Guideline rules.
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={handleLoadDemoThesis}
                        disabled={loadingDemo}
                        className="text-left p-5 border border-slate-200 rounded-lg hover:border-[#1E3A5F] hover:bg-slate-50/70 transition-colors space-y-2 disabled:opacity-60"
                      >
                        <div className="w-9 h-9 rounded bg-slate-100 text-[#1E3A5F] border border-slate-200 flex items-center justify-center">
                          {loadingDemo ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Sparkles className="w-4 h-4" />
                          )}
                        </div>
                        <p className="text-sm font-semibold text-slate-900">
                          {t.loadSample}
                        </p>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          Loads a realistic Lincoln University MBA thesis draft and matching SPSS
                          survey CSV with real APA 7, citation, and statistical discrepancies.
                        </p>
                      </button>
                    </div>

                    <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center gap-4 text-[11px] text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <FileText className="w-3.5 h-3.5" /> Lincoln 1.5&quot; Left Binding Margin
                      </span>
                      <span>·</span>
                      <span>APA 7th Edition Citations &amp; Tables</span>
                      <span>·</span>
                      <span>Google Docs, MS Word &amp; SPSS v25–v29 Guides</span>
                    </div>
                  </div>
                )}
              </>
            )}

            {activeTab === 'spss' && (
              <SpssDataPanel
                lang={lang}
                project={activeProject}
                datasets={datasets}
                byok={byok}
                onDatasetUploaded={(dataset) => setDatasets((prev) => [dataset, ...prev])}
                onDatasetUpdated={(updated) =>
                  setDatasets((prev) =>
                    prev.map((d) => (d.id === updated.id ? updated : d))
                  )
                }
                onSpssVersionChange={handleSpssVersionChange}
              />
            )}

            {activeTab === 'rules' && <RulesEnginePanel lang={lang} byok={byok} />}

            {activeTab === 'google' && (
              <GoogleWorkspacePanel
                lang={lang}
                project={activeProject}
                issues={issues}
                byok={byok}
                onImportedProject={(proj) => {
                  void handleProjectCreated(proj);
                }}
              />
            )}

            {activeTab === 'security' && (
              <PrivacySecurityPanel
                lang={lang}
                byok={byok}
                onByokChange={setByok}
                projects={projects}
                onDeleteProject={handleDeleteProject}
              />
            )}
          </div>
        )}
      </main>

      {/* Modals & Drawers */}
      <UploadThesisModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        lang={lang}
        byok={byok}
        onUploaded={(proj) => {
          void handleProjectCreated(proj);
        }}
      />

      <LiveVoiceChatPanel
        open={voiceOpen}
        onClose={() => setVoiceOpen(false)}
        lang={lang}
        spssVersion={activeProject?.spssVersion || '29'}
        thesisExcerpt={(activeProject?.currentText || activeProject?.originalText || '').slice(
          0,
          4000
        )}
        activeIssue={voiceActiveIssue}
        byok={byok}
      />
    </div>
  );
}
