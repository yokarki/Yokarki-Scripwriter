import React, { useMemo, useState } from 'react';
import { FileText, History, Plus, Search, Trash2, Cloud, HardDrive } from 'lucide-react';
import {
  FORMAT_LABELS,
  ScriptProjectRecord,
  ScriptVersionRecord,
} from '../types/script';

interface VersionSidebarProps {
  projects: ScriptProjectRecord[];
  activeProjectId: string | null;
  versions: ScriptVersionRecord[];
  activeVersionId: string | null;
  onSelectProject: (project: ScriptProjectRecord) => void;
  onSelectVersion: (version: ScriptVersionRecord) => void;
  onNewScript: () => void;
  onDeleteProject: (project: ScriptProjectRecord) => void;
  onDeleteVersion: (version: ScriptVersionRecord) => void;
  isLoadingProjects: boolean;
  isSignedIn: boolean;
}

function formatShortDate(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
}

export const VersionSidebar: React.FC<VersionSidebarProps> = ({
  projects,
  activeProjectId,
  versions,
  activeVersionId,
  onSelectProject,
  onSelectVersion,
  onNewScript,
  onDeleteProject,
  onDeleteVersion,
  isLoadingProjects,
  isSignedIn,
}) => {
  const [searchQuery, setSearchQuery] = useState('');

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.topic.toLowerCase().includes(q) ||
        p.singlePayoff.toLowerCase().includes(q)
    );
  }, [projects, searchQuery]);

  return (
    <aside className="w-full lg:w-72 xl:w-80 shrink-0 border-b lg:border-b-0 lg:border-r border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex flex-col">
      {/* Library Header */}
      <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-medium text-zinc-600 dark:text-zinc-400">
            {isSignedIn ? (
              <Cloud className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <HardDrive className="w-3.5 h-3.5 text-zinc-400" />
            )}
            <span>{isSignedIn ? 'Cloud Library' : 'Local Workspace'}</span>
          </div>
          <button
            type="button"
            onClick={onNewScript}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Brief</span>
          </button>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search saved scripts…"
            className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 pl-8 pr-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-rose-600/30"
          />
        </div>
      </div>

      {/* Saved Scripts List */}
      <div className="flex-1 overflow-y-auto divide-y divide-zinc-100 dark:divide-zinc-800/80 max-h-80 lg:max-h-none">
        {isLoadingProjects ? (
          <div className="p-4 space-y-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="space-y-1.5 animate-pulse">
                <div className="h-3.5 w-3/4 rounded bg-zinc-200 dark:bg-zinc-800" />
                <div className="h-3 w-1/2 rounded bg-zinc-100 dark:bg-zinc-800/60" />
              </div>
            ))}
          </div>
        ) : filteredProjects.length === 0 ? (
          <div className="p-5 text-center space-y-2">
            <FileText className="w-5 h-5 mx-auto text-zinc-400" />
            <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
              {projects.length === 0 ? 'No saved scripts yet' : 'No matching scripts'}
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {projects.length === 0
                ? 'Every generated script and revision is automatically saved here.'
                : 'Try a different search term.'}
            </p>
          </div>
        ) : (
          filteredProjects.map((project) => {
            const isSelected = project.id === activeProjectId;
            return (
              <div
                key={project.id}
                className={`group transition-colors ${
                  isSelected
                    ? 'bg-zinc-100/80 dark:bg-zinc-800/70'
                    : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/40'
                }`}
              >
                <div className="flex items-start justify-between gap-2 p-3.5">
                  <button
                    type="button"
                    onClick={() => onSelectProject(project)}
                    className="flex-1 text-left min-w-0 space-y-1"
                  >
                    <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                      {project.title}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                      <span>v{project.latestVersionNumber}</span>
                      <span aria-hidden="true">·</span>
                      <span>{project.targetLengthMinutes} min</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{FORMAT_LABELS[project.resolvedFormat]}</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteProject(project)}
                    aria-label={`Delete ${project.title}`}
                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1.5 text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 transition-opacity shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Inline Version History for Selected Project */}
                {isSelected && versions.length > 0 && (
                  <div className="px-3.5 pb-3.5 pt-1 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-500 dark:text-zinc-400 pb-1">
                      <History className="w-3 h-3" />
                      <span>Saved Versions ({versions.length})</span>
                    </div>
                    <div className="space-y-1">
                      {versions.map((ver) => {
                        const isVerActive = ver.id === activeVersionId;
                        return (
                          <div
                            key={ver.id}
                            className={`group/ver flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-xs transition-colors ${
                              isVerActive
                                ? 'bg-white dark:bg-zinc-900 text-zinc-950 dark:text-zinc-50 border border-zinc-200 dark:border-zinc-700'
                                : 'text-zinc-600 dark:text-zinc-400 hover:bg-white/60 dark:hover:bg-zinc-900/60'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => onSelectVersion(ver)}
                              className="flex-1 text-left min-w-0"
                            >
                              <div className="font-medium truncate">{ver.versionLabel}</div>
                              <div className="text-[11px] font-mono tabular-nums text-zinc-400 dark:text-zinc-500">
                                {ver.totalWordCount}w · {ver.estimatedMinutes}m ·{' '}
                                {formatShortDate(ver.createdAtIso)}
                              </div>
                            </button>
                            {versions.length > 1 && (
                              <button
                                type="button"
                                onClick={() => onDeleteVersion(ver)}
                                aria-label={`Delete ${ver.versionLabel}`}
                                className="opacity-0 group-hover/ver:opacity-100 focus:opacity-100 p-1 text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 shrink-0"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};
