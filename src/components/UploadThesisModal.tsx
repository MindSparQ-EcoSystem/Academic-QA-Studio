import React, { useState } from 'react';
import { Upload, X, Loader2, FileText } from 'lucide-react';
import { ByokSettings, ThesisProject } from '../types';
import { Lang } from '../shared/academicRules';
import { apiFetch } from '../lib/api';

interface UploadThesisModalProps {
  open: boolean;
  onClose: () => void;
  lang: Lang;
  byok: ByokSettings;
  onUploaded: (project: ThesisProject) => void;
}

export const UploadThesisModal: React.FC<UploadThesisModalProps> = ({
  open,
  onClose,
  lang,
  byok,
  onUploaded,
}) => {
  const [thesisFile, setThesisFile] = useState<File | null>(null);
  const [guidelineFile, setGuidelineFile] = useState<File | null>(null);
  const [pastedText, setPastedText] = useState('');
  const [title, setTitle] = useState('');
  const [guidelineProfile, setGuidelineProfile] = useState('lincoln_apa7');
  const [spssVersion, setSpssVersion] = useState('29');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!thesisFile && !pastedText.trim()) {
      setError('Upload a thesis file (.docx, .pdf, .txt, .pptx) or paste manuscript text.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const formData = new FormData();
      if (thesisFile) formData.append('thesisFile', thesisFile);
      if (guidelineFile) formData.append('guidelineFile', guidelineFile);
      if (pastedText.trim()) formData.append('pastedText', pastedText.trim());
      if (title.trim()) formData.append('title', title.trim());
      formData.append('guidelineProfile', guidelineProfile);
      formData.append('spssVersion', spssVersion);

      const res = await apiFetch<{ project: ThesisProject }>(
        '/api/projects/upload',
        { method: 'POST', body: formData },
        byok
      );
      onUploaded(res.project);
      setThesisFile(null);
      setGuidelineFile(null);
      setPastedText('');
      setTitle('');
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-lg max-w-xl w-full shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {lang === 'ne'
                ? 'थेसिस र युनिभर्सिटी गाइडलाइन अपलोड गर्नुहोस्'
                : 'Upload Thesis Manuscript & University Guideline'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Supports DOCX (recommended), PDF, PPTX, and TXT. Original file is preserved as immutable V1.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
            aria-label="Close upload modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
          {error && (
            <div className="text-red-800 bg-red-50 border border-red-200 rounded-md p-3">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="font-medium text-slate-700 block">Standard Profile</label>
              <select
                value={guidelineProfile}
                onChange={(e) => setGuidelineProfile(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
              >
                <option value="lincoln_apa7">Lincoln University + APA 7th Ed.</option>
                <option value="pure_apa7">Pure APA 7th Edition</option>
                <option value="custom">Custom University Guideline</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="font-medium text-slate-700 block">
                Your IBM SPSS Version
              </label>
              <select
                value={spssVersion}
                onChange={(e) => setSpssVersion(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
              >
                <option value="29">IBM SPSS Statistics 29</option>
                <option value="28">IBM SPSS Statistics 28</option>
                <option value="27">IBM SPSS Statistics 27</option>
                <option value="26">IBM SPSS Statistics 26</option>
                <option value="25">IBM SPSS Statistics 25</option>
              </select>
            </div>
          </div>

          <div className="space-y-1">
            <label className="font-medium text-slate-700 block">
              Thesis File (.docx, .pdf, .txt, .pptx)
            </label>
            <label className="flex items-center justify-center gap-2 px-4 py-5 border border-dashed border-slate-300 rounded-md bg-slate-50 hover:bg-slate-100 cursor-pointer transition-colors">
              <Upload className="w-4 h-4 text-[#1E3A5F]" />
              <span className="text-slate-700 font-medium">
                {thesisFile ? thesisFile.name : 'Choose thesis file from computer'}
              </span>
              <input
                type="file"
                accept=".docx,.pdf,.txt,.pptx,.md"
                onChange={(e) => setThesisFile(e.target.files?.[0] || null)}
                className="hidden"
              />
            </label>
          </div>

          <div className="space-y-1">
            <label className="font-medium text-slate-700 block">
              Optional: Official University Thesis Guideline (.pdf / .docx)
            </label>
            <label className="flex items-center justify-between px-3 py-2.5 border border-slate-300 rounded-md bg-white hover:bg-slate-50 cursor-pointer">
              <span className="text-slate-600 inline-flex items-center gap-2 truncate">
                <FileText className="w-3.5 h-3.5 text-slate-400" />
                {guidelineFile
                  ? guidelineFile.name
                  : 'Attach university handbook (takes priority over generic APA 7)'}
              </span>
              <span className="text-[#1E3A5F] font-medium shrink-0 ml-2">Browse</span>
              <input
                type="file"
                accept=".pdf,.docx,.txt"
                onChange={(e) => setGuidelineFile(e.target.files?.[0] || null)}
                className="hidden"
              />
            </label>
          </div>

          <div className="space-y-1">
            <label className="font-medium text-slate-700 block">
              Or Paste Chapter / Thesis Text Directly
            </label>
            <textarea
              rows={4}
              value={pastedText}
              onChange={(e) => setPastedText(e.target.value)}
              placeholder="Paste abstract, chapter, tables, or references if not uploading a file..."
              className="w-full p-2.5 border border-slate-300 rounded-md font-serif focus:outline-none focus:border-[#1E3A5F]"
            />
          </div>

          <div className="space-y-1">
            <label className="font-medium text-slate-700 block">
              Document Title (Optional)
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Auto-detected from Title Page if left blank"
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-slate-600 hover:text-slate-900 font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 bg-[#1E3A5F] text-white font-medium rounded-md hover:bg-[#162C49] inline-flex items-center gap-2 disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Extracting &amp; Saving...
                </>
              ) : (
                'Create Private Audit Workspace'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
