import React, { useEffect, useState } from 'react';
import {
  FileText,
  Mail,
  Calendar,
  Video,
  MessageSquare,
  FolderOpen,
  Table,
  StickyNote,
  Pin,
  Trash2,
  Plus,
  Loader2,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import {
  createResearchNote,
  deleteResearchNote,
  fetchResearchNotes,
  getWorkspaceAccessToken,
  ResearchNoteRecord,
  signInWithGoogleWorkspace,
  toggleResearchNotePin,
} from '../lib/firebase';
import { ByokSettings, ThesisProject, ValidationIssue } from '../types';
import { Lang } from '../shared/academicRules';
import { apiFetch } from '../lib/api';

interface GoogleWorkspacePanelProps {
  lang: Lang;
  project: ThesisProject | null;
  issues: ValidationIssue[];
  byok: ByokSettings;
  onImportedProject: (project: ThesisProject) => void;
}

interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
}

interface ConfirmModalState {
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => Promise<void>;
}

export const GoogleWorkspacePanel: React.FC<GoogleWorkspacePanelProps> = ({
  lang,
  project,
  issues,
  byok,
  onImportedProject,
}) => {
  const [accessToken, setAccessToken] = useState<string | null>(
    getWorkspaceAccessToken()
  );
  const [driveFiles, setDriveFiles] = useState<DriveFileItem[]>([]);
  const [loadingDrive, setLoadingDrive] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Gmail composer
  const [supervisorEmail, setSupervisorEmail] = useState('');
  const [emailSubject, setEmailSubject] = useState(
    project ? `Thesis Audit Summary: ${project.title}` : 'Thesis Audit Summary'
  );

  // Calendar + Meet scheduler
  const [meetingTitle, setMeetingTitle] = useState('Thesis Supervision & APA 7 Review');
  const [meetingDate, setMeetingDate] = useState(() => {
    const d = new Date(Date.now() + 86400000);
    return d.toISOString().slice(0, 16);
  });
  const [createdMeetUri, setCreatedMeetUri] = useState('');

  // Sheets & Forms import
  const [sheetId, setSheetId] = useState('');
  const [formId, setFormId] = useState('');
  const [sheetPreview, setSheetPreview] = useState<string[][]>([]);
  const [formResponseCount, setFormResponseCount] = useState<number | null>(null);

  // Chat spaces
  const [chatNotice, setChatNotice] = useState('');

  // Firestore Research Notes
  const [notes, setNotes] = useState<ResearchNoteRecord[]>([]);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteCategory, setNoteCategory] = useState<ResearchNoteRecord['category']>('supervisor');
  const [savingNote, setSavingNote] = useState(false);

  // Mandatory confirmation dialog for any mutating Google Workspace action
  const [confirmModal, setConfirmModal] = useState<ConfirmModalState | null>(null);

  useEffect(() => {
    fetchResearchNotes()
      .then(setNotes)
      .catch(() => {});
  }, []);

  const ensureWorkspaceToken = async (): Promise<string | null> => {
    const current = getWorkspaceAccessToken();
    if (current) {
      setAccessToken(current);
      return current;
    }
    const res = await signInWithGoogleWorkspace();
    setAccessToken(res.workspaceAccessToken);
    return res.workspaceAccessToken;
  };

  const handleLoadDriveFiles = async () => {
    setLoadingDrive(true);
    setError('');
    setNotice('');
    try {
      const token = await ensureWorkspaceToken();
      if (!token) throw new Error('Google Workspace access token unavailable.');

      const res = await fetch(
        `https://www.googleapis.com/drive/v3/files?pageSize=15&fields=files(id,name,mimeType,modifiedTime)&q=${encodeURIComponent(
          "trashed = false and (mimeType='application/vnd.google-apps.document' or mimeType='application/vnd.google-apps.spreadsheet' or mimeType='application/pdf' or mimeType='application/vnd.openxmlformats-officedocument.wordprocessingml.document')"
        )}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      const data = (await res.json()) as {
        files?: DriveFileItem[];
        error?: { message?: string };
      };
      if (!res.ok) {
        throw new Error(data.error?.message || 'Unable to list Google Drive files.');
      }
      setDriveFiles(data.files || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Google Drive request failed.');
    } finally {
      setLoadingDrive(false);
    }
  };

  const handleImportGoogleDoc = async (file: DriveFileItem) => {
    setActionBusy(true);
    setError('');
    setNotice('');
    try {
      const token = await ensureWorkspaceToken();
      if (!token) throw new Error('Reconnect Google Workspace first.');

      let text = '';
      if (file.mimeType === 'application/vnd.google-apps.document') {
        const exportRes = await fetch(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}/export?mimeType=text/plain`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (!exportRes.ok) throw new Error('Failed to export Google Doc text.');
        text = await exportRes.text();
      } else {
        throw new Error(
          'Direct import currently supports Google Docs. For PDF/DOCX on Drive, download and upload via Upload Thesis.'
        );
      }

      const formData = new FormData();
      formData.append('pastedText', text);
      formData.append('title', file.name);
      formData.append('guidelineProfile', 'lincoln_apa7');
      formData.append('spssVersion', project?.spssVersion || '29');

      const uploaded = await apiFetch<{ project: ThesisProject }>(
        '/api/projects/upload',
        { method: 'POST', body: formData },
        byok
      );
      onImportedProject(uploaded.project);
      setNotice(`Imported "${file.name}" from Google Drive into your Review Workspace.`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setActionBusy(false);
    }
  };

  const requestExportToGoogleDocs = () => {
    if (!project) return;
    setConfirmModal({
      title: 'Create Approved Google Doc in Your Drive?',
      description: `This will create a new Google Docs file titled "${project.title} (V${project.versionNumber} Approved)" in your Google Drive containing your current approved manuscript text. Your original thesis remains unchanged.`,
      confirmLabel: 'Create Google Doc',
      onConfirm: async () => {
        const token = await ensureWorkspaceToken();
        if (!token) throw new Error('Reconnect Google Workspace to export.');

        const createRes = await fetch('https://docs.googleapis.com/v1/documents', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            title: `${project.title} (V${project.versionNumber} Approved)`,
          }),
        });
        const created = (await createRes.json()) as {
          documentId?: string;
          error?: { message?: string };
        };
        if (!createRes.ok || !created.documentId) {
          throw new Error(created.error?.message || 'Unable to create Google Doc.');
        }

        const textBody = (project.currentText || project.originalText || '').slice(0, 45000);
        await fetch(
          `https://docs.googleapis.com/v1/documents/${created.documentId}:batchUpdate`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              requests: [
                {
                  insertText: {
                    location: { index: 1 },
                    text: textBody,
                  },
                },
              ],
            }),
          }
        );

        setNotice(
          `Created Google Doc successfully: https://docs.google.com/document/d/${created.documentId}/edit`
        );
      },
    });
  };

  const requestCreateGmailDraft = () => {
    if (!supervisorEmail.trim()) {
      setError('Enter your supervisor’s email address first.');
      return;
    }
    const summaryBody = `Dear Supervisor,\n\nPlease find the APA 7 / Lincoln University thesis QA summary for "${
      project?.title || 'My Thesis'
    }" (Version V${project?.versionNumber || 1}):\n- Total issues audited: ${
      issues.length
    }\n- Critical issues: ${issues.filter((i) => i.severity === 'critical').length}\n- Approved edits ready: ${
      issues.filter((i) => i.decisionStatus === 'accepted' || i.decisionStatus === 'manual_edited')
        .length
    }\n\nBest regards,`;

    setConfirmModal({
      title: 'Create Gmail Draft for Supervisor?',
      description: `This will save a Gmail draft addressed to ${supervisorEmail} with subject "${emailSubject}" so you can review and send it from Gmail.`,
      confirmLabel: 'Create Gmail Draft',
      onConfirm: async () => {
        const token = await ensureWorkspaceToken();
        if (!token) throw new Error('Reconnect Google Workspace first.');

        const mimeMessage = [
          `To: ${supervisorEmail}`,
          `Subject: ${emailSubject}`,
          'Content-Type: text/plain; charset="UTF-8"',
          '',
          summaryBody,
        ].join('\r\n');

        const encoded = btoa(unescape(encodeURIComponent(mimeMessage)))
          .replace(/\+/g, '-')
          .replace(/\//g, '_')
          .replace(/=+$/, '');

        const res = await fetch(
          'https://gmail.googleapis.com/gmail/v1/users/me/drafts',
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ message: { raw: encoded } }),
          }
        );
        const data = (await res.json()) as { id?: string; error?: { message?: string } };
        if (!res.ok) {
          throw new Error(data.error?.message || 'Unable to create Gmail draft.');
        }
        setNotice(`Saved supervisor audit summary as a Gmail Draft (ID: ${data.id}).`);
      },
    });
  };

  const requestScheduleMeetAndCalendar = () => {
    setConfirmModal({
      title: 'Schedule Supervisor Review on Google Calendar + Meet?',
      description: `This will create a Google Meet conference link and add "${meetingTitle}" on ${new Date(
        meetingDate
      ).toLocaleString()} to your primary Google Calendar.`,
      confirmLabel: 'Create Calendar Event & Meet',
      onConfirm: async () => {
        const token = await ensureWorkspaceToken();
        if (!token) throw new Error('Reconnect Google Workspace first.');

        // 1. Create Google Meet space
        const meetRes = await fetch('https://meet.googleapis.com/v2/spaces', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({}),
        });
        const meetData = (await meetRes.json()) as {
          meetingUri?: string;
          error?: { message?: string };
        };
        const meetUri = meetData.meetingUri || '';
        if (meetUri) setCreatedMeetUri(meetUri);

        // 2. Add to Google Calendar
        const startIso = new Date(meetingDate).toISOString();
        const endIso = new Date(new Date(meetingDate).getTime() + 45 * 60000).toISOString();
        const calRes = await fetch(
          'https://www.googleapis.com/calendar/v3/calendars/primary/events',
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              summary: meetingTitle,
              description: `Thesis Review: ${project?.title || 'Draft'}\nGoogle Meet Link: ${
                meetUri || 'See Calendar'
              }`,
              start: { dateTime: startIso },
              end: { dateTime: endIso },
            }),
          }
        );
        const calData = (await calRes.json()) as {
          htmlLink?: string;
          error?: { message?: string };
        };
        if (!calRes.ok) {
          throw new Error(calData.error?.message || 'Unable to create Calendar event.');
        }
        setNotice(
          `Scheduled "${meetingTitle}" on Google Calendar${meetUri ? ` with Google Meet: ${meetUri}` : ''}.`
        );
      },
    });
  };

  const handleInspectGoogleSheet = async () => {
    if (!sheetId.trim()) return;
    setActionBusy(true);
    setError('');
    try {
      const token = await ensureWorkspaceToken();
      if (!token) throw new Error('Reconnect Google Workspace first.');
      const res = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
          sheetId.trim()
        )}/values/A1:H10`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const data = (await res.json()) as {
        values?: string[][];
        error?: { message?: string };
      };
      if (!res.ok) throw new Error(data.error?.message || 'Unable to read Google Sheet.');
      setSheetPreview(data.values || []);
      setNotice(`Loaded ${(data.values || []).length} preview row(s) from Google Sheets.`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Google Sheets read failed.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleInspectGoogleForm = async () => {
    if (!formId.trim()) return;
    setActionBusy(true);
    setError('');
    try {
      const token = await ensureWorkspaceToken();
      if (!token) throw new Error('Reconnect Google Workspace first.');
      const res = await fetch(
        `https://forms.googleapis.com/v1/forms/${encodeURIComponent(formId.trim())}/responses`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const data = (await res.json()) as {
        responses?: unknown[];
        error?: { message?: string };
      };
      if (!res.ok) throw new Error(data.error?.message || 'Unable to read Google Form responses.');
      setFormResponseCount(data.responses?.length ?? 0);
      setNotice(
        `Verified Google Form response count: N = ${data.responses?.length ?? 0} submitted questionnaire responses.`
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Google Forms read failed.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleCheckGoogleChat = async () => {
    setActionBusy(true);
    setChatNotice('');
    try {
      const token = await ensureWorkspaceToken();
      if (!token) throw new Error('Reconnect Google Workspace first.');
      const res = await fetch('https://chat.googleapis.com/v1/spaces', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as {
        spaces?: { name: string; displayName?: string }[];
        error?: { message?: string };
      };
      if (!res.ok) {
        setChatNotice(
          `${data.error?.message || 'Google Chat API requires a Business/Enterprise Workspace account and Chat App configuration in Google Cloud Console.'}`
        );
      } else {
        setChatNotice(
          `Connected to Google Chat — found ${data.spaces?.length || 0} Workspace space(s).`
        );
      }
    } catch (err: unknown) {
      setChatNotice(err instanceof Error ? err.message : 'Google Chat unavailable.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim()) return;
    setSavingNote(true);
    setError('');
    try {
      const created = await createResearchNote({
        title: noteTitle,
        content: noteContent,
        category: noteCategory,
      });
      setNotes((prev) => [created, ...prev]);
      setNoteTitle('');
      setNoteContent('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save research note.');
    } finally {
      setSavingNote(false);
    }
  };

  const handleTogglePin = async (note: ResearchNoteRecord) => {
    try {
      await toggleResearchNotePin(note.id, !note.pinned);
      setNotes((prev) =>
        prev.map((n) => (n.id === note.id ? { ...n, pinned: !n.pinned } : n))
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to update note.');
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    try {
      await deleteResearchNote(noteId);
      setNotes((prev) => prev.filter((n) => n.id !== noteId));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to delete note.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-lg font-semibold text-slate-900">
            {lang === 'ne'
              ? 'गुगल वर्कस्पेस र रिसर्च नोट्स सिंक'
              : 'Google Workspace & Synced Research Notes'}
          </h1>
          <p className="text-xs text-slate-600 max-w-2xl">
            Import thesis drafts from Google Drive, export approved edits to Google Docs, cross-check Google Sheets &amp; Forms survey counts, draft supervisor summaries in Gmail, and book Google Meet sessions. Every write requires your explicit confirmation.
          </p>
        </div>

        <button
          type="button"
          onClick={handleLoadDriveFiles}
          disabled={loadingDrive}
          className="px-4 py-2 text-xs font-medium bg-[#1E3A5F] text-white rounded-md hover:bg-[#162C49] inline-flex items-center gap-2 whitespace-nowrap"
        >
          {loadingDrive ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5" />
          )}
          {accessToken ? 'Refresh Google Drive' : 'Connect Google Workspace'}
        </button>
      </div>

      {notice && (
        <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-4 py-3 break-all">
          {notice}
        </div>
      )}
      {error && (
        <div className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-md px-4 py-3">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Google Drive + Docs */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <FolderOpen className="w-4 h-4 text-[#1E3A5F]" />
              Google Drive &amp; Google Docs
            </h2>
            {project && (
              <button
                type="button"
                onClick={requestExportToGoogleDocs}
                className="px-3 py-1.5 text-xs font-medium text-[#1E3A5F] border border-[#1E3A5F]/30 rounded-md hover:bg-sky-50 inline-flex items-center gap-1.5"
              >
                <FileText className="w-3.5 h-3.5" />
                Export V{project.versionNumber} to Google Docs
              </button>
            )}
          </div>

          {driveFiles.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">
              Click “{accessToken ? 'Refresh Google Drive' : 'Connect Google Workspace'}” above to browse your recent Google Docs, PDFs, DOCX files, and research spreadsheets.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-md max-h-64 overflow-y-auto">
              {driveFiles.map((f) => (
                <div
                  key={f.id}
                  className="px-3 py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900 truncate">{f.name}</div>
                    <div className="text-[11px] text-slate-500 font-mono truncate">
                      {f.mimeType.includes('document')
                        ? 'Google Doc'
                        : f.mimeType.includes('spreadsheet')
                        ? 'Google Sheet'
                        : f.mimeType.includes('pdf')
                        ? 'PDF'
                        : 'DOCX'}
                    </div>
                  </div>
                  {f.mimeType === 'application/vnd.google-apps.document' && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => handleImportGoogleDoc(f)}
                      className="px-2.5 py-1 text-[11px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded shrink-0"
                    >
                      Import
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Gmail + Calendar + Meet */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Mail className="w-4 h-4 text-[#1E3A5F]" />
              Supervisor Audit Summary (Gmail Draft)
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <input
                type="email"
                value={supervisorEmail}
                onChange={(e) => setSupervisorEmail(e.target.value)}
                placeholder="supervisor@lincoln.edu.my"
                className="px-3 py-2 border border-slate-300 rounded-md"
              />
              <input
                type="text"
                value={emailSubject}
                onChange={(e) => setEmailSubject(e.target.value)}
                placeholder="Email Subject"
                className="px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
            <button
              type="button"
              onClick={requestCreateGmailDraft}
              className="px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 rounded-md hover:bg-slate-50 text-slate-800"
            >
              Draft Audit Summary in Gmail
            </button>
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#1E3A5F]" />
              Schedule Viva / Supervision (Calendar + Google Meet)
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <input
                type="text"
                value={meetingTitle}
                onChange={(e) => setMeetingTitle(e.target.value)}
                className="px-3 py-2 border border-slate-300 rounded-md"
              />
              <input
                type="datetime-local"
                value={meetingDate}
                onChange={(e) => setMeetingDate(e.target.value)}
                className="px-3 py-2 border border-slate-300 rounded-md font-mono"
              />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={requestScheduleMeetAndCalendar}
                className="px-3.5 py-2 text-xs font-medium bg-[#1E3A5F] text-white rounded-md hover:bg-[#162C49] inline-flex items-center gap-1.5"
              >
                <Video className="w-3.5 h-3.5" />
                Create Meet &amp; Calendar Event
              </button>
              {createdMeetUri && (
                <a
                  href={createdMeetUri}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs text-[#1E3A5F] hover:underline inline-flex items-center gap-1"
                >
                  Open Meet Link <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>
        </div>

        {/* Google Sheets, Forms & Chat */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Table className="w-4 h-4 text-[#1E3A5F]" />
            Survey Data Verification (Google Sheets, Forms &amp; Chat)
          </h2>

          <div className="space-y-3 text-xs">
            <div className="flex gap-2">
              <input
                type="text"
                value={sheetId}
                onChange={(e) => setSheetId(e.target.value)}
                placeholder="Paste Google Sheet ID to inspect survey rows"
                className="flex-1 px-3 py-2 border border-slate-300 rounded-md font-mono"
              />
              <button
                type="button"
                onClick={handleInspectGoogleSheet}
                disabled={actionBusy || !sheetId.trim()}
                className="px-3 py-2 border border-slate-300 rounded-md hover:bg-slate-50 font-medium"
              >
                Read Sheet
              </button>
            </div>

            {sheetPreview.length > 0 && (
              <div className="overflow-x-auto border border-slate-200 rounded-md max-h-36">
                <table className="w-full text-[11px] font-mono">
                  <tbody>
                    {sheetPreview.map((row, rIdx) => (
                      <tr key={rIdx} className="border-b border-slate-100">
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="px-2 py-1 text-slate-700">
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex gap-2">
              <input
                type="text"
                value={formId}
                onChange={(e) => setFormId(e.target.value)}
                placeholder="Paste Google Form ID to verify questionnaire response N"
                className="flex-1 px-3 py-2 border border-slate-300 rounded-md font-mono"
              />
              <button
                type="button"
                onClick={handleInspectGoogleForm}
                disabled={actionBusy || !formId.trim()}
                className="px-3 py-2 border border-slate-300 rounded-md hover:bg-slate-50 font-medium"
              >
                Check N
              </button>
            </div>

            {formResponseCount !== null && (
              <div className="text-xs font-mono text-emerald-800 bg-emerald-50 border border-emerald-200 rounded p-2">
                Google Forms Verified Sample Size: N = {formResponseCount}
              </div>
            )}

            <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
              <span className="text-slate-600 inline-flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5" />
                Google Chat Spaces (Workspace Business/Enterprise)
              </span>
              <button
                type="button"
                onClick={handleCheckGoogleChat}
                className="px-2.5 py-1 border border-slate-300 rounded hover:bg-slate-50 text-slate-700"
              >
                Check Spaces
              </button>
            </div>
            {chatNotice && (
              <p className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded p-2.5">
                {chatNotice}
              </p>
            )}
          </div>
        </div>

        {/* Firestore Private Synced Research Notes (Replaces Enterprise-Only Keep) */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <StickyNote className="w-4 h-4 text-[#1E3A5F]" />
              Synced Research Notes &amp; Supervisor Checklist
            </h2>
            <span className="text-[11px] text-slate-500">Private Firestore Sync</span>
          </div>

          <form onSubmit={handleAddNote} className="space-y-2 text-xs">
            <div className="flex gap-2">
              <input
                type="text"
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                placeholder="Note title (e.g., Fix Table 4.1 p-value before defense)"
                className="flex-1 px-3 py-2 border border-slate-300 rounded-md"
                required
              />
              <select
                value={noteCategory}
                onChange={(e) =>
                  setNoteCategory(e.target.value as ResearchNoteRecord['category'])
                }
                className="px-2.5 py-2 border border-slate-300 rounded-md bg-white"
              >
                <option value="supervisor">Supervisor</option>
                <option value="apa7">APA 7</option>
                <option value="spss">SPSS</option>
                <option value="citation">Citation</option>
                <option value="general">General</option>
              </select>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={noteContent}
                onChange={(e) => setNoteContent(e.target.value)}
                placeholder="Optional note details or page reference..."
                className="flex-1 px-3 py-2 border border-slate-300 rounded-md"
              />
              <button
                type="submit"
                disabled={savingNote}
                className="px-3.5 py-2 bg-[#1E3A5F] text-white rounded-md hover:bg-[#162C49] inline-flex items-center gap-1 font-medium"
              >
                <Plus className="w-3.5 h-3.5" /> Save
              </button>
            </div>
          </form>

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-md max-h-56 overflow-y-auto">
            {notes.length === 0 ? (
              <p className="p-4 text-xs text-slate-500 text-center">
                No research notes yet. Save supervisor comments or defense reminders here.
              </p>
            ) : (
              notes.map((n) => (
                <div
                  key={n.id}
                  className="px-3.5 py-2.5 flex items-start justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-medium text-slate-900">
                      {n.pinned ? '★ ' : ''}
                      {n.title}
                    </div>
                    {n.content && <p className="text-slate-600 mt-0.5">{n.content}</p>}
                    <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                      {n.category}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleTogglePin(n)}
                      className={`p-1 rounded ${
                        n.pinned ? 'text-amber-600' : 'text-slate-400 hover:text-slate-700'
                      }`}
                      aria-label="Pin note"
                    >
                      <Pin className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteNote(n.id)}
                      className="p-1 text-slate-400 hover:text-red-600 rounded"
                      aria-label="Delete note"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Explicit Confirmation Modal for Mutating Google Workspace Actions */}
      {confirmModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-6 space-y-4 shadow-xl">
            <h3 className="text-base font-semibold text-slate-900">{confirmModal.title}</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              {confirmModal.description}
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={async () => {
                  setActionBusy(true);
                  setError('');
                  try {
                    await confirmModal.onConfirm();
                    setConfirmModal(null);
                  } catch (err: unknown) {
                    setError(
                      err instanceof Error ? err.message : 'Workspace operation failed.'
                    );
                    setConfirmModal(null);
                  } finally {
                    setActionBusy(false);
                  }
                }}
                className="px-4 py-2 text-xs font-medium bg-[#1E3A5F] text-white rounded-md hover:bg-[#162C49]"
              >
                {actionBusy ? 'Working...' : confirmModal.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
