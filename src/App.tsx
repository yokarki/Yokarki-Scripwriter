import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { Moon, Sun, ArrowRight, FileText } from 'lucide-react';
import { auth, signInWithGoogle, signOutUser } from './firebase';
import {
  deleteScriptProject,
  deleteScriptVersion,
  ensureUserProfile,
  listScriptProjects,
  listScriptVersions,
  saveGeneratedScriptVersion,
} from './services/scriptStore';
import {
  FORMAT_LABELS,
  GeneratedScriptPayload,
  ScriptBeat,
  ScriptInputs,
  ScriptProjectRecord,
  ScriptVersionRecord,
} from './types/script';
import { BriefForm } from './components/BriefForm';
import { VersionSidebar } from './components/VersionSidebar';
import { ScriptViewer } from './components/ScriptViewer';
import { SkillSpecView } from './components/SkillSpecView';
import { ErrorBoundary } from './components/ErrorBoundary';

type TopSection = 'studio' | 'library' | 'spec';

const DEFAULT_INPUTS: ScriptInputs = {
  topic: '',
  singlePayoff: '',
  language: 'en',
  requestedFormat: 'auto',
  resolvedFormat: 'education_tutorial',
  requestedHookFormula: 'auto',
  resolvedHookFormula: 'bold_claim',
  targetLengthMinutes: 8,
  speakingPaceWpm: 150,
  thumbnailPromise: '',
  keyPoints: '',
};

function StudioApp() {
  const [section, setSection] = useState<TopSection>('studio');
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('arcscript_theme') === 'dark';
    } catch {
      return false;
    }
  });

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [projects, setProjects] = useState<ScriptProjectRecord[]>([]);
  const [isLoadingProjects, setIsLoadingProjects] = useState(true);
  const [activeProject, setActiveProject] = useState<ScriptProjectRecord | null>(null);

  const [versions, setVersions] = useState<ScriptVersionRecord[]>([]);
  const [activeVersion, setActiveVersion] = useState<ScriptVersionRecord | null>(null);

  const [inputs, setInputs] = useState<ScriptInputs>(DEFAULT_INPUTS);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isTightening, setIsTightening] = useState(false);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('arcscript_theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        try {
          await ensureUserProfile(nextUser);
        } catch (err) {
          console.error('Failed ensuring profile:', err);
        }
      }
    });
    return unsubscribe;
  }, []);

  const loadProjects = useCallback(async (uid: string | null) => {
    setIsLoadingProjects(true);
    try {
      const loaded = await listScriptProjects(uid);
      setProjects(loaded);
      if (loaded.length > 0) {
        const first = loaded[0];
        setActiveProject(first);
        const loadedVersions = await listScriptVersions(uid, first.id);
        setVersions(loadedVersions);
        if (loadedVersions.length > 0) {
          setActiveVersion(loadedVersions[0]);
          setInputs(loadedVersions[0].inputs);
        }
      } else {
        setActiveProject(null);
        setVersions([]);
        setActiveVersion(null);
      }
    } catch (err) {
      console.error('Error loading projects:', err);
      setErrorMessage(err instanceof Error ? err.message : 'Unable to load saved scripts.');
    } finally {
      setIsLoadingProjects(false);
    }
  }, []);

  useEffect(() => {
    if (!authReady) return;
    void loadProjects(user?.uid ?? null);
  }, [authReady, user?.uid, loadProjects]);

  const handleSelectProject = async (project: ScriptProjectRecord) => {
    setActiveProject(project);
    setErrorMessage(null);
    try {
      const loadedVersions = await listScriptVersions(
        project.storageSource === 'cloud' ? user?.uid ?? null : null,
        project.id
      );
      setVersions(loadedVersions);
      if (loadedVersions.length > 0) {
        setActiveVersion(loadedVersions[0]);
        setInputs(loadedVersions[0].inputs);
      } else {
        setActiveVersion(null);
      }
      setSection('studio');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to load script versions.');
    }
  };

  const handleSelectVersion = (ver: ScriptVersionRecord) => {
    setActiveVersion(ver);
    setInputs(ver.inputs);
    setErrorMessage(null);
  };

  const handleNewScript = () => {
    setActiveProject(null);
    setVersions([]);
    setActiveVersion(null);
    setInputs(DEFAULT_INPUTS);
    setErrorMessage(null);
    setSection('studio');
  };

  const extractReadableError = (raw: unknown, fallback: string): string => {
    if (typeof raw !== 'string' || !raw.trim()) return fallback;
    if (raw.trim().startsWith('{')) {
      try {
        const parsed = JSON.parse(raw) as { error?: { message?: string } };
        if (parsed?.error?.message) return parsed.error.message;
      } catch {
        // ignore
      }
    }
    return raw;
  };

  const handleGenerate = async () => {
    setIsGenerating(true);
    setErrorMessage(null);
    try {
      const res = await fetch('/api/scripts/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(inputs),
      });
      const rawBody = await res.text();
      let data: Record<string, unknown> = {};
      try {
        data = rawBody ? (JSON.parse(rawBody) as Record<string, unknown>) : {};
      } catch {
        data = {};
      }
      if (!res.ok) {
        throw new Error(extractReadableError(data?.error, `Script generation failed (${res.status}).`));
      }

      const payload = data as unknown as GeneratedScriptPayload;
      const nextVerNum =
        activeProject && (!user || activeProject.storageSource === 'cloud')
          ? activeProject.latestVersionNumber + 1
          : 1;

      const versionLabel =
        nextVerNum === 1
          ? 'v1 · Initial Script'
          : `v${nextVerNum} · Regenerated (${inputs.targetLengthMinutes}m)`;

      const { project, version } = await saveGeneratedScriptVersion({
        user,
        existingProject: activeProject,
        inputs,
        payload,
        versionLabel,
      });

      setActiveProject(project);
      setProjects((prev) => [project, ...prev.filter((p) => p.id !== project.id)]);
      setVersions((prev) =>
        activeProject && prev.some((v) => v.scriptId === project.id)
          ? [version, ...prev]
          : [version]
      );
      setActiveVersion(version);
      setInputs(version.inputs);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to generate script.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleTightenDraft = async (instruction: string) => {
    if (!activeVersion) return;
    setIsTightening(true);
    setErrorMessage(null);
    try {
      const res = await fetch('/api/scripts/tighten', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentScript: {
            workingTitle: activeVersion.workingTitle,
            thumbnailPromise: activeVersion.thumbnailPromise,
            resolvedFormat: activeVersion.inputs.resolvedFormat,
            resolvedHookFormula: activeVersion.inputs.resolvedHookFormula,
            hook: activeVersion.hook,
            beats: activeVersion.beats,
            payoff: activeVersion.payoff,
          },
          inputs: activeVersion.inputs,
          instruction,
        }),
      });
      const rawBody = await res.text();
      let data: Record<string, unknown> = {};
      try {
        data = rawBody ? (JSON.parse(rawBody) as Record<string, unknown>) : {};
      } catch {
        data = {};
      }
      if (!res.ok) {
        throw new Error(extractReadableError(data?.error, `Failed to tighten draft (${res.status}).`));
      }

      const payload = data as unknown as GeneratedScriptPayload;
      const nextVerNum = activeProject ? activeProject.latestVersionNumber + 1 : 1;
      const versionLabel = instruction.trim()
        ? `v${nextVerNum} · Tightened: ${instruction.trim().slice(0, 48)}`
        : `v${nextVerNum} · Read-Aloud Tightened`;

      const { project, version } = await saveGeneratedScriptVersion({
        user,
        existingProject: activeProject,
        inputs: activeVersion.inputs,
        payload,
        versionLabel,
      });

      setActiveProject(project);
      setProjects((prev) => [project, ...prev.filter((p) => p.id !== project.id)]);
      setVersions((prev) => [version, ...prev]);
      setActiveVersion(version);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to tighten script.');
    } finally {
      setIsTightening(false);
    }
  };

  const handleSaveEditedVersion = async (edited: {
    workingTitle: string;
    hookSpokenText: string;
    beats: ScriptBeat[];
    payoffSpokenText: string;
    fullScriptMarkdown: string;
    beatSheetMarkdown: string;
    totalWordCount: number;
    estimatedMinutes: number;
  }) => {
    if (!activeVersion) return;
    setIsSavingEdit(true);
    setErrorMessage(null);
    try {
      const nextVerNum = activeProject ? activeProject.latestVersionNumber + 1 : 1;
      const payload: GeneratedScriptPayload = {
        workingTitle: edited.workingTitle,
        thumbnailPromise: activeVersion.thumbnailPromise,
        resolvedFormat: activeVersion.inputs.resolvedFormat,
        resolvedHookFormula: activeVersion.inputs.resolvedHookFormula,
        hook: { ...activeVersion.hook, spokenText: edited.hookSpokenText },
        beats: edited.beats,
        payoff: { ...activeVersion.payoff, spokenText: edited.payoffSpokenText },
        fullScriptMarkdown: edited.fullScriptMarkdown,
        beatSheetMarkdown: edited.beatSheetMarkdown,
        totalWordCount: edited.totalWordCount,
        estimatedMinutes: edited.estimatedMinutes,
      };

      const { project, version } = await saveGeneratedScriptVersion({
        user,
        existingProject: activeProject,
        inputs: activeVersion.inputs,
        payload,
        versionLabel: `v${nextVerNum} · Manual Edit`,
      });

      setActiveProject(project);
      setProjects((prev) => [project, ...prev.filter((p) => p.id !== project.id)]);
      setVersions((prev) => [version, ...prev]);
      setActiveVersion(version);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to save version.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDeleteProject = async (project: ScriptProjectRecord) => {
    try {
      await deleteScriptProject(user, project);
      const remaining = projects.filter((p) => p.id !== project.id);
      setProjects(remaining);
      if (activeProject?.id === project.id) {
        if (remaining.length > 0) {
          await handleSelectProject(remaining[0]);
        } else {
          handleNewScript();
        }
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to delete script.');
    }
  };

  const handleDeleteVersion = async (ver: ScriptVersionRecord) => {
    try {
      await deleteScriptVersion(user, ver);
      const remaining = versions.filter((v) => v.id !== ver.id);
      setVersions(remaining);
      if (activeVersion?.id === ver.id) {
        setActiveVersion(remaining[0] || null);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to delete version.');
    }
  };

  const handleAuthAction = async () => {
    setAuthError(null);
    try {
      if (user) {
        await signOutUser();
      } else {
        await signInWithGoogle();
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-zinc-50 dark:bg-zinc-950 text-zinc-950 dark:text-zinc-50">
      {/* Top Bar Contract: Zone 1 (Wordmark) — Zone 2 (Nav Links) — Zone 3 (1 Primary Action) */}
      <header className="h-14 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-6 flex items-center justify-between gap-8 shrink-0">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => setSection('studio')}
          className="font-display text-lg font-bold tracking-tight text-zinc-950 dark:text-zinc-50 whitespace-nowrap shrink-0"
        >
          ArcScript
        </button>

        {/* Zone 2: Clean single-line text nav links */}
        <nav className="flex items-center gap-6 text-sm font-medium">
          <button
            type="button"
            onClick={() => setSection('studio')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              section === 'studio'
                ? 'border-rose-600 text-zinc-950 dark:text-zinc-50'
                : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100'
            }`}
          >
            Studio
          </button>
          <button
            type="button"
            onClick={() => setSection('library')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              section === 'library'
                ? 'border-rose-600 text-zinc-950 dark:text-zinc-50'
                : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100'
            }`}
          >
            Saved Scripts
          </button>
          <button
            type="button"
            onClick={() => setSection('spec')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              section === 'spec'
                ? 'border-rose-600 text-zinc-950 dark:text-zinc-50'
                : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100'
            }`}
          >
            Skill Architecture
          </button>
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={handleAuthAction}
            className={`px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              user
                ? 'border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700'
                : 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 hover:bg-zinc-800 dark:hover:bg-zinc-200'
            }`}
          >
            {user ? `Sign out (${user.displayName?.split(' ')[0] || 'Creator'})` : 'Sign in to Sync'}
          </button>
        </div>
      </header>

      {/* Workspace Sub-Toolbar (Contextual Breadcrumb + Theme Switch) */}
      <div className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-6 py-2.5 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex items-center gap-2 text-zinc-500 dark:text-zinc-400 min-w-0">
          <span>Workspace</span>
          <span aria-hidden="true">/</span>
          <span className="text-zinc-900 dark:text-zinc-100 font-medium truncate max-w-md">
            {section === 'spec'
              ? 'Skill Architecture'
              : section === 'library'
              ? 'Saved Scripts Library'
              : activeProject
              ? activeProject.title
              : 'New Script Brief'}
          </span>
          {section === 'studio' && activeVersion && (
            <>
              <span aria-hidden="true">/</span>
              <span className="font-mono text-zinc-600 dark:text-zinc-300 shrink-0">
                v{activeVersion.versionNumber}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-4 shrink-0">
          {authError && (
            <span className="text-rose-600 dark:text-rose-400">{authError}</span>
          )}
          <button
            type="button"
            onClick={() => setDarkMode((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 transition-colors whitespace-nowrap"
          >
            {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{darkMode ? 'Light theme' : 'Dark theme'}</span>
          </button>
        </div>
      </div>

      {/* Main Content */}
      {section === 'spec' && (
        <main className="flex-1">
          <SkillSpecView />
        </main>
      )}

      {section === 'library' && (
        <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-8 space-y-6">
          <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-zinc-200 dark:border-zinc-800 pb-4">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                Saved Scripts & Versions
              </h1>
              <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
                {user
                  ? 'Synced to your Cloud Firestore account across sessions.'
                  : 'Stored in your browser. Sign in above to sync versions to Cloud Firestore.'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleNewScript}
              className="rounded-lg bg-rose-600 hover:bg-rose-700 px-4 py-2 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0"
            >
              Create New Script
            </button>
          </div>

          {projects.length === 0 ? (
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-12 text-center space-y-3">
              <FileText className="w-6 h-6 mx-auto text-zinc-400" />
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                No saved scripts yet
              </h2>
              <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
                Generate your first script in the Studio. Every generation and tightened revision is automatically versioned and stored.
              </p>
              <button
                type="button"
                onClick={handleNewScript}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 px-4 py-2 text-xs font-medium text-white transition-colors"
              >
                <span>Open Studio</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    <th className="py-3 px-4">Working Title</th>
                    <th className="py-3 px-4 hidden md:table-cell">Format</th>
                    <th className="py-3 px-4 text-right">Target</th>
                    <th className="py-3 px-4 text-right">Versions</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 text-sm">
                  {projects.map((p) => (
                    <tr
                      key={p.id}
                      className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="font-medium text-zinc-950 dark:text-zinc-50">
                          {p.title}
                        </div>
                        <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate max-w-md">
                          {p.singlePayoff}
                        </div>
                      </td>
                      <td className="py-3 px-4 hidden md:table-cell text-xs text-zinc-600 dark:text-zinc-400">
                        {FORMAT_LABELS[p.resolvedFormat]}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-zinc-600 dark:text-zinc-400">
                        {p.targetLengthMinutes} min
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-zinc-600 dark:text-zinc-400">
                        v{p.latestVersionNumber}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleSelectProject(p)}
                          className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline whitespace-nowrap"
                        >
                          Open
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </main>
      )}

      {section === 'studio' && (
        <div className="flex-1 flex flex-col lg:flex-row min-h-0">
          <VersionSidebar
            projects={projects}
            activeProjectId={activeProject?.id ?? null}
            versions={versions}
            activeVersionId={activeVersion?.id ?? null}
            onSelectProject={handleSelectProject}
            onSelectVersion={handleSelectVersion}
            onNewScript={handleNewScript}
            onDeleteProject={handleDeleteProject}
            onDeleteVersion={handleDeleteVersion}
            isLoadingProjects={isLoadingProjects}
            isSignedIn={Boolean(user)}
          />

          <main className="flex-1 min-w-0 flex flex-col xl:flex-row">
            {/* Brief / Input Pane */}
            <section className="w-full xl:w-[420px] shrink-0 border-b xl:border-b-0 xl:border-r border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 overflow-y-auto">
              <BriefForm
                inputs={inputs}
                onChange={setInputs}
                onGenerate={handleGenerate}
                isGenerating={isGenerating}
                hasActiveProject={Boolean(activeProject)}
                errorMessage={errorMessage}
              />
            </section>

            {/* Production Output Pane */}
            <section className="flex-1 min-w-0 p-6 sm:p-8 overflow-y-auto">
              {activeVersion ? (
                <div className="max-w-4xl mx-auto">
                  <ScriptViewer
                    version={activeVersion}
                    onSaveEditedVersion={handleSaveEditedVersion}
                    onTightenDraft={handleTightenDraft}
                    isTightening={isTightening}
                    isSavingEdit={isSavingEdit}
                  />
                </div>
              ) : (
                <div className="max-w-2xl mx-auto py-14 space-y-8">
                  <div className="space-y-3">
                    <h1 className="text-3xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50 [text-wrap:balance]">
                      Retention-Engineered Scripts, Built Beat by Beat
                    </h1>
                    <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                      Enter your video topic and one-sentence payoff on the left to generate a full production script and editing beat sheet. Every generated draft and tightened revision is automatically saved to your version history.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-zinc-200 dark:border-zinc-800 pt-6">
                    <div className="space-y-1">
                      <div className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                        0:00–0:30
                      </div>
                      <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        Retention Cliff Hook
                      </div>
                      <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                        Opens a knowledge gap matched to your format and pays off the thumbnail promise immediately.
                      </p>
                    </div>
                    <div className="space-y-1">
                      <div className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                        3–5 Beats
                      </div>
                      <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        Mini-Hooks & Interrupts
                      </div>
                      <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                        Every beat pairs a micro-promise, delivery, bridge, midpoint trigger, and 90–120s visual cues.
                      </p>
                    </div>
                    <div className="space-y-1">
                      <div className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                        Payoff Surplus
                      </div>
                      <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        Bonus Insight & 1 CTA
                      </div>
                      <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                        Recaps one line per beat, adds a surprise insight beyond the hook, and closes cleanly.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </section>
          </main>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StudioApp />
    </ErrorBoundary>
  );
}
