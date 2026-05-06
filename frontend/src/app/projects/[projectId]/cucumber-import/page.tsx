'use client';
// TEMPORARY — remove when Cucumber Studio migration is complete.

import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { CheckCircle2, ChevronLeft, ChevronRight, Folder as FolderIcon, Search, Sparkles, X } from 'lucide-react';
import { cucumberImportApi } from '@/lib/api/cucumber-import';
import { foldersApi } from '@/lib/api/folders';
import type { CucumberFolder, CucumberScenario, CucumberImportResult, CucumberMigrationState, Folder } from '@/types';
import type { CucumberScenariosResponse } from '@/lib/api/cucumber-import';
import Button from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';

type Step = 'configure' | 'browse' | 'review' | 'done';

interface FlatFolder {
  id: number;
  label: string;
  depth: number;
}

function flattenFolders(folders: Folder[], depth = 0): FlatFolder[] {
  const result: FlatFolder[] = [];
  for (const f of folders) {
    result.push({ id: f.id, label: f.name, depth });
    if (f.children?.length) {
      result.push(...flattenFolders(f.children, depth + 1));
    }
  }
  return result;
}

function PriorityBadge({ priority }: { priority: string | null }) {
  const colors: Record<string, string> = {
    critical: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
    high: 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400',
    medium: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400',
    low: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
  };
  if (!priority) return null;
  return (
    <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${colors[priority] ?? 'bg-gray-100 text-gray-600'}`}>
      {priority}
    </span>
  );
}

function MigrationBadge({ migration }: { migration?: CucumberMigrationState }) {
  if (!migration || migration.status === 'pending') return null;

  if (migration.status === 'imported') {
    return (
      <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400">
        Imported
      </span>
    );
  }

  const label = migration.skipMode === 'inherited' ? 'Skipped by parent' : 'Skipped';
  return (
    <span
      title={migration.skipReason ?? undefined}
      className="text-xs font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
    >
      {label}
    </span>
  );
}

function isScenarioSelectable(scenario: CucumberScenario) {
  return scenario.migration?.status !== 'imported' && scenario.migration?.status !== 'skipped';
}

function canToggleSkip(migration: CucumberMigrationState | undefined, entityType: 'folder' | 'scenario') {
  if (!migration || migration.status === 'pending') return true;
  if (migration.status === 'imported') return false;
  if (entityType === 'folder') return migration.skipMode !== 'inherited';
  if (migration.skipSource === 'folder' && migration.skipMode === 'inherited') return false;
  return true;
}

export default function CucumberImportPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const projectId = Number(params.projectId);

  const [step, setStep] = useState<Step>('configure');
  const [error, setError] = useState('');

  // Configure step
  const [cucumberProjectId, setCucumberProjectId] = useState('');
  const [startFolderId, setStartFolderId] = useState('');
  const [configuring, setConfiguring] = useState(false);

  // Browse step
  const [breadcrumbs, setBreadcrumbs] = useState<CucumberFolder[]>([]);
  const [currentFolders, setCurrentFolders] = useState<CucumberFolder[]>([]);
  const [scenarios, setScenarios] = useState<CucumberScenario[]>([]);
  const [scenariosMeta, setScenariosMeta] = useState<CucumberScenariosResponse['meta'] | null>(null);
  const [scenariosPage, setScenariosPage] = useState(1);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [loadingFolders, setLoadingFolders] = useState(false);
  const [loadingScenarios, setLoadingScenarios] = useState(false);
  // Map of id → full scenario object so selection persists across pages
  const [selectedScenarios, setSelectedScenarios] = useState<Map<string, CucumberScenario>>(new Map());
  const [skipActionKey, setSkipActionKey] = useState<string | null>(null);

  // Review step
  const [targetFolderId, setTargetFolderId] = useState<number | ''>('');
  const [tsaurusFolders, setTsaurusFolders] = useState<FlatFolder[]>([]);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState('');

  // Done step
  const [importResult, setImportResult] = useState<CucumberImportResult | null>(null);
  const restoredFromUrl = useRef(false);
  const currentFolderIdForPagination =
    breadcrumbs.length > 0 ? breadcrumbs[breadcrumbs.length - 1].id : undefined;

  // Load Testsaurus folders for review step
  useEffect(() => {
    if (step === 'review' && tsaurusFolders.length === 0) {
      foldersApi.getTree(projectId).then((res) => {
        setTsaurusFolders(flattenFolders(res.data));
      });
    }
  }, [step, projectId, tsaurusFolders.length]);

  // Debounce search input (400 ms)
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchTerm), 400);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  // Reload scenarios whenever the debounced search term changes (only while browsing)
  useEffect(() => {
    if (step !== 'browse') return;
    loadScenarios(currentFolderIdForPagination, 1, debouncedSearch);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  useEffect(() => {
    const query = new URLSearchParams();
    query.set('step', step);
    if (cucumberProjectId.trim()) query.set('cucumberProjectId', cucumberProjectId.trim());
    if (startFolderId.trim()) query.set('startFolderId', startFolderId.trim());
    if (currentFolderIdForPagination) query.set('folderId', currentFolderIdForPagination);
    if (searchTerm.trim()) query.set('search', searchTerm.trim());
    if (targetFolderId) query.set('targetFolderId', String(targetFolderId));

    const nextUrl = query.toString()
      ? `/projects/${projectId}/cucumber-import?${query.toString()}`
      : `/projects/${projectId}/cucumber-import`;

    router.replace(nextUrl, { scroll: false });
  }, [
    cucumberProjectId,
    currentFolderIdForPagination,
    projectId,
    router,
    searchTerm,
    startFolderId,
    step,
    targetFolderId,
  ]);

  useEffect(() => {
    setSelectedScenarios((prev) => {
      const next = new Map(prev);
      for (const scenario of scenarios) {
        if (!isScenarioSelectable(scenario)) {
          next.delete(scenario.id);
        } else if (next.has(scenario.id)) {
          next.set(scenario.id, scenario);
        }
      }
      return next;
    });
  }, [scenarios]);

  const loadScenarios = useCallback(
    async (folderId: string | undefined, page: number, search = '') => {
      setLoadingScenarios(true);
      try {
        const sRes = await cucumberImportApi.listScenarios(projectId, cucumberProjectId, {
          folderId,
          page,
          search: search || undefined,
        });
        setScenarios(sRes.data);
        setScenariosMeta(sRes.meta);
        setScenariosPage(page);
      } catch (e: any) {
        setError(e?.message ?? 'Failed to load scenarios');
      } finally {
        setLoadingScenarios(false);
      }
    },
    [cucumberProjectId, projectId],
  );

  const loadFoldersAndScenarios = useCallback(
    async (folderId?: string, search = '') => {
      setLoadingFolders(true);
      setLoadingScenarios(true);
      setError('');
      try {
        const [fRes, sRes] = await Promise.all([
          cucumberImportApi.listFolders(projectId, cucumberProjectId, folderId),
          cucumberImportApi.listScenarios(projectId, cucumberProjectId, { folderId, page: 1, search: search || undefined }),
        ]);
        setCurrentFolders(fRes.data);
        setScenarios(sRes.data);
        setScenariosMeta(sRes.meta);
        setScenariosPage(1);
      } catch (e: any) {
        setError(e?.message ?? 'Failed to load from Cucumber Studio');
      } finally {
        setLoadingFolders(false);
        setLoadingScenarios(false);
      }
    },
    [cucumberProjectId, projectId],
  );

  useEffect(() => {
    if (restoredFromUrl.current) return;
    restoredFromUrl.current = true;

    const stepParam = searchParams.get('step');
    const cucumberProjectIdParam = searchParams.get('cucumberProjectId');
    const startFolderIdParam = searchParams.get('startFolderId');
    const currentFolderIdParam = searchParams.get('folderId');
    const searchParam = searchParams.get('search');
    const targetFolderIdParam = searchParams.get('targetFolderId');

    if (cucumberProjectIdParam) setCucumberProjectId(cucumberProjectIdParam);
    if (startFolderIdParam) setStartFolderId(startFolderIdParam);
    if (searchParam) {
      setSearchTerm(searchParam);
      setDebouncedSearch(searchParam);
    }
    if (targetFolderIdParam) {
      const parsed = Number(targetFolderIdParam);
      if (!Number.isNaN(parsed) && parsed > 0) {
        setTargetFolderId(parsed);
      }
    }

    if (stepParam === 'browse' || stepParam === 'review') {
      if (!cucumberProjectIdParam) return;

      const folderId = currentFolderIdParam ?? startFolderIdParam ?? undefined;
      if (folderId) {
        setBreadcrumbs([{ id: folderId, name: `Folder ${folderId}`, parentId: null }]);
      }

      setStep(stepParam);
      loadFoldersAndScenarios(folderId, searchParam ?? '');
    }
  }, [loadFoldersAndScenarios, searchParams]);

  async function handleBrowse() {
    if (!cucumberProjectId.trim()) {
      setError('Cucumber Studio project ID is required');
      return;
    }
    setConfiguring(true);
    setError('');
    try {
      const folderId = startFolderId.trim() || undefined;
      const [fRes, sRes] = await Promise.all([
        cucumberImportApi.listFolders(projectId, cucumberProjectId.trim(), folderId),
        cucumberImportApi.listScenarios(projectId, cucumberProjectId.trim(), { folderId, page: 1 }),
      ]);
      setCurrentFolders(fRes.data);
      setScenarios(sRes.data);
      setScenariosMeta(sRes.meta);
      setScenariosPage(1);
      if (folderId) {
        setBreadcrumbs([{ id: folderId, name: `Folder ${folderId}`, parentId: null }]);
      }
      setStep('browse');
    } catch (e: any) {
      setError(e?.message ?? 'Failed to connect to Cucumber Studio');
    } finally {
      setConfiguring(false);
    }
  }

  async function handleFolderNavigate(folder: CucumberFolder) {
    setBreadcrumbs((prev) => [...prev, folder]);
    await loadFoldersAndScenarios(folder.id, debouncedSearch);
  }

  async function handleBreadcrumbNav(index: number) {
    // index -1 = root
    const newCrumbs = breadcrumbs.slice(0, index + 1);
    setBreadcrumbs(newCrumbs);
    const parentId = newCrumbs.length > 0 ? newCrumbs[newCrumbs.length - 1].id : undefined;
    await loadFoldersAndScenarios(parentId, debouncedSearch);
  }

  function toggleScenario(scenario: CucumberScenario) {
    if (!isScenarioSelectable(scenario)) return;
    setSelectedScenarios((prev) => {
      const next = new Map(prev);
      if (next.has(scenario.id)) next.delete(scenario.id);
      else next.set(scenario.id, scenario);
      return next;
    });
  }

  function toggleAllOnPage() {
    const allOnPage = scenarios.filter(isScenarioSelectable);
    if (allOnPage.length === 0) return;
    const allSelected = allOnPage.every((s) => selectedScenarios.has(s.id));
    setSelectedScenarios((prev) => {
      const next = new Map(prev);
      if (allSelected) {
        allOnPage.forEach((s) => next.delete(s.id));
      } else {
        allOnPage.forEach((s) => next.set(s.id, s));
      }
      return next;
    });
  }

  async function handleSkipToggle(
    entityType: 'folder' | 'scenario',
    item: CucumberFolder | CucumberScenario,
  ) {
    if (!cucumberProjectId.trim()) return;

    const key = `${entityType}:${item.id}`;
    setSkipActionKey(key);
    setError('');

    try {
      const migration = item.migration;
      const isDirectSkip = migration?.status === 'skipped' && migration.skipMode !== 'inherited';

      if (isDirectSkip) {
        await cucumberImportApi.removeSkip(projectId, {
          cucumberProjectId: cucumberProjectId.trim(),
          entityType,
          entityId: item.id,
        });
      } else {
        await cucumberImportApi.createSkip(projectId, {
          cucumberProjectId: cucumberProjectId.trim(),
          entityType,
          entityId: item.id,
        });
        if (entityType === 'scenario') {
          setSelectedScenarios((prev) => {
            const next = new Map(prev);
            next.delete(item.id);
            return next;
          });
        }
      }

      await loadFoldersAndScenarios(currentFolderIdForPagination, debouncedSearch);
    } catch (e: any) {
      setError(e?.message ?? 'Failed to update skip state');
    } finally {
      setSkipActionKey(null);
    }
  }

  async function handleImport() {
    if (!targetFolderId) {
      setImportError('Please select a target folder');
      return;
    }
    setImporting(true);
    setImportError('');
    try {
      const res = await cucumberImportApi.importScenarios(projectId, {
        cucumberProjectId: cucumberProjectId.trim(),
        scenarios: Array.from(selectedScenarios.values()),
        targetFolderId: targetFolderId as number,
      });
      setImportResult(res.data);
      setStep('done');
      router.refresh();
    } catch (e: any) {
      setImportError(e?.message ?? 'Import failed');
    } finally {
      setImporting(false);
    }
  }

  function resetToStart() {
    setStep('configure');
    setCucumberProjectId('');
    setStartFolderId('');
    setBreadcrumbs([]);
    setCurrentFolders([]);
    setScenarios([]);
    setScenariosMeta(null);
    setScenariosPage(1);
    setSearchTerm('');
    setDebouncedSearch('');
    setSelectedScenarios(new Map());
    setTargetFolderId('');
    setTsaurusFolders([]);
    setImportResult(null);
    setError('');
    setImportError('');
    setSkipActionKey(null);
  }

  return (
    <div className="p-6 max-w-6xl mx-auto flex flex-col gap-4">
      {/* Temporary feature banner */}
      <div className="rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-900/20 dark:border-amber-800 px-4 py-3 text-sm text-amber-700 dark:text-amber-400">
        <strong>Temporary feature</strong> — this import tool will be removed once the migration is complete.
      </div>

      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-2">
          <svg width="22" height="22" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
            {/* outer body */}
            <circle cx="50" cy="50" r="46" fill="#b5d98a" stroke="#4a7c2f" strokeWidth="7" />
            {/* inner flesh segments */}
            <path d="M50 50 L50 14" stroke="#4a7c2f" strokeWidth="5" strokeLinecap="round" />
            <path d="M50 50 L18 68" stroke="#4a7c2f" strokeWidth="5" strokeLinecap="round" />
            <path d="M50 50 L82 68" stroke="#4a7c2f" strokeWidth="5" strokeLinecap="round" />
            {/* segment fills */}
            <path d="M50 50 L50 14 A36 36 0 0 1 82 68 Z" fill="#78b833" opacity="0.6" />
            <path d="M50 50 L82 68 A36 36 0 0 1 18 68 Z" fill="#78b833" opacity="0.6" />
            <path d="M50 50 L18 68 A36 36 0 0 1 50 14 Z" fill="#78b833" opacity="0.6" />
            {/* seeds */}
            <ellipse cx="50" cy="30" rx="4" ry="6" fill="white" transform="rotate(0 50 30)" />
            <ellipse cx="30" cy="64" rx="4" ry="6" fill="white" transform="rotate(60 30 64)" />
            <ellipse cx="70" cy="64" rx="4" ry="6" fill="white" transform="rotate(-60 70 64)" />
          </svg>
          Import from Cucumber Studio
        </h1>
        {step !== 'configure' && (
          <Button variant="ghost" size="sm" onClick={resetToStart}>
            Start over
          </Button>
        )}
      </div>

      {/* Step indicator */}
      <div className="flex items-center gap-2 text-sm text-gray-500">
        {(['configure', 'browse', 'review', 'done'] as Step[]).map((s, i) => (
          <span
            key={s}
            className={`capitalize ${step === s ? 'font-semibold text-indigo-600 dark:text-indigo-400' : ''}`}
          >
            {i + 1}. {s}
            {i < 3 && <span className="ml-2 text-gray-300">›</span>}
          </span>
        ))}
      </div>

      {/* ── Step 1: Configure ── */}
      {step === 'configure' && (
        <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-6 flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <label className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
              Cucumber Studio Project ID <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={cucumberProjectId}
              onChange={(e) => setCucumberProjectId(e.target.value)}
              placeholder="e.g. 33813"
              className="w-full max-w-xs rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
              Start from Folder ID{' '}
              <span className="text-gray-400 font-normal">(optional — leave blank to start from root)</span>
            </label>
            <input
              type="text"
              value={startFolderId}
              onChange={(e) => setStartFolderId(e.target.value)}
              placeholder="e.g. 462047"
              className="w-full max-w-xs rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          {error && <p className="text-sm text-red-500">{error}</p>}
          <div>
            <Button onClick={handleBrowse} disabled={configuring}>
              {configuring ? <><Spinner className="w-4 h-4 mr-2" /> Loading…</> : 'Browse'}
            </Button>
          </div>
        </div>
      )}

      {/* ── Step 2: Browse ── */}
      {step === 'browse' && (
        <div className="flex flex-col gap-4">
          {/* Breadcrumbs */}
          <nav className="flex items-center gap-1 text-sm text-muted-foreground">
            <Button
              onClick={() => handleBreadcrumbNav(-1)}
              variant="ghost"
              size="xs"
              className="h-auto px-0 text-muted-foreground hover:bg-transparent hover:text-brand-600 dark:hover:text-brand-400"
            >
              Root
            </Button>
            {breadcrumbs.map((crumb, i) => (
              <span key={crumb.id} className="flex items-center gap-1">
                <span className="text-border">/</span>
                <Button
                  onClick={() => handleBreadcrumbNav(i)}
                  variant="ghost"
                  size="xs"
                  className={`h-auto px-0 hover:bg-transparent hover:text-brand-600 dark:hover:text-brand-400 ${
                    i === breadcrumbs.length - 1 ? 'font-medium text-foreground' : 'text-muted-foreground'
                  }`}
                >
                  {crumb.name}
                </Button>
              </span>
            ))}
          </nav>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Folders panel */}
            <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-4 flex flex-col gap-2">
              <p className="text-[var(--caption)] font-semibold text-[var(--muted)]">Folders</p>
              {loadingFolders ? (
                <div className="flex justify-center py-4"><Spinner /></div>
              ) : currentFolders.length === 0 ? (
                <p className="text-sm text-gray-400 italic">No sub-folders</p>
              ) : (
                currentFolders.map((folder) => (
                  <div
                    key={folder.id}
                    className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                  >
                    <button
                      onClick={() => handleFolderNavigate(folder)}
                      className="flex flex-1 items-center gap-2 min-w-0 text-left"
                    >
                      <svg className="w-4 h-4 text-amber-500 shrink-0" fill="currentColor" viewBox="0 0 20 20">
                        <path d="M2 6a2 2 0 012-2h5l2 2h5a2 2 0 012 2v6a2 2 0 01-2 2H4a2 2 0 01-2-2V6z" />
                      </svg>
                      <span className="truncate">{folder.name}</span>
                    </button>
                    <MigrationBadge migration={folder.migration} />
                    <button
                      type="button"
                      disabled={!canToggleSkip(folder.migration, 'folder') || skipActionKey === `folder:${folder.id}`}
                      onClick={() => handleSkipToggle('folder', folder)}
                      className="text-xs text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 disabled:opacity-40"
                    >
                      {folder.migration?.status === 'skipped' && folder.migration.skipMode !== 'inherited' ? 'Unskip' : 'Skip'}
                    </button>
                  </div>
                ))
              )}
            </div>

            {/* Scenarios panel */}
            <div className="md:col-span-2 bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 flex flex-col">
              <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 dark:border-gray-800">
                <p className="text-[var(--caption)] font-semibold text-[var(--muted)]">
                  Scenarios{scenariosMeta ? ` (${scenariosMeta.total})` : ''}
                </p>
                {scenarios.some(isScenarioSelectable) && (
                  <Button
                    onClick={toggleAllOnPage}
                    variant="link"
                    size="xs"
                    className="h-auto p-0 text-brand-600 dark:text-brand-400"
                  >
                    {scenarios.filter(isScenarioSelectable).every((s) => selectedScenarios.has(s.id)) ? 'Deselect page' : 'Select page'}
                  </Button>
                )}
              </div>

              {/* Search bar */}
              <div className="px-3 py-2 border-b border-gray-100 dark:border-gray-800">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Search by name, tag, or folder…"
                    className="w-full pl-7 pr-7 py-1.5 text-xs rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 placeholder-gray-400 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  />
                  {searchTerm && (
                    <Button
                      onClick={() => setSearchTerm('')}
                      variant="ghost"
                      size="icon-xs"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      <X className="size-3.5" />
                    </Button>
                  )}
                </div>
                {debouncedSearch && (
                  <p className="mt-1 text-xs text-gray-400">
                    Searching{currentFolderIdForPagination ? ' in this folder and subfolders' : ' across entire project'}
                  </p>
                )}
              </div>

              <div className="flex-1 overflow-y-auto max-h-96 divide-y divide-gray-100 dark:divide-gray-800">
                {loadingScenarios ? (
                  <div className="flex justify-center py-8"><Spinner /></div>
                ) : scenarios.length === 0 ? (
                  <p className="text-sm text-gray-400 italic px-4 py-6">No scenarios in this folder</p>
                ) : (
                  scenarios.map((s) => (
                    <label
                      key={s.id}
                      className={`flex items-start gap-3 px-4 py-3 transition-colors ${isScenarioSelectable(s) ? 'cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800' : 'opacity-80'}`}
                    >
                      <input
                        type="checkbox"
                        checked={selectedScenarios.has(s.id)}
                        onChange={() => toggleScenario(s)}
                        disabled={!isScenarioSelectable(s)}
                        className="mt-0.5 h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-gray-800 dark:text-gray-100 truncate">{s.name}</p>
                        {s.folderName && (
                          <p className="text-xs text-gray-400 truncate">{s.folderName}</p>
                        )}
                        {s.tags.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {s.tags.map((t) => (
                              <span key={t.id} className="text-xs text-gray-500 bg-gray-100 dark:bg-gray-800 px-1.5 py-0.5 rounded">
                                {t.key}:{t.value}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="flex flex-col items-end gap-2 shrink-0">
                        <PriorityBadge priority={s.priority} />
                        <MigrationBadge migration={s.migration} />
                        <button
                          type="button"
                          disabled={!canToggleSkip(s.migration, 'scenario') || skipActionKey === `scenario:${s.id}`}
                          onClick={(e) => {
                            e.preventDefault();
                            handleSkipToggle('scenario', s);
                          }}
                          className="text-xs text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 disabled:opacity-40"
                        >
                          {s.migration?.status === 'skipped' && s.migration.skipMode !== 'inherited' ? 'Unskip' : 'Skip'}
                        </button>
                      </div>
                    </label>
                  ))
                )}
              </div>

              {/* Pagination */}
              {scenariosMeta && scenariosMeta.pages > 1 && (
                <div className="flex items-center justify-between px-4 py-2 border-t border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/50">
                  <span className="text-xs text-gray-400">
                    Page {scenariosMeta.page} of {scenariosMeta.pages}
                  </span>
                  <div className="flex items-center gap-1">
                    <Button
                      disabled={scenariosMeta.page <= 1 || loadingScenarios}
                      onClick={() => loadScenarios(currentFolderIdForPagination, scenariosMeta.page - 1, debouncedSearch)}
                      variant="outline"
                      size="xs"
                    >
                      <ChevronLeft className="size-3" />
                      Prev
                    </Button>
                    <Button
                      disabled={scenariosMeta.page >= scenariosMeta.pages || loadingScenarios}
                      onClick={() => loadScenarios(currentFolderIdForPagination, scenariosMeta.page + 1, debouncedSearch)}
                      variant="outline"
                      size="xs"
                    >
                      Next
                      <ChevronRight className="size-3" />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {error && <p className="text-sm text-red-500">{error}</p>}

          <div className="flex items-center gap-3">
            <Button
              onClick={() => setStep('review')}
              disabled={selectedScenarios.size === 0}
            >
              Review selected ({selectedScenarios.size})
            </Button>
            <span className="text-sm text-gray-400">
              {selectedScenarios.size} scenario{selectedScenarios.size !== 1 ? 's' : ''} selected across all pages
            </span>
          </div>
        </div>
      )}

      {/* ── Step 3: Review ── */}
      {step === 'review' && (
        <div className="flex flex-col gap-4">
          {/* Selected scenarios list */}
          <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 flex flex-col">
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 dark:border-gray-800">
              <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">
                {selectedScenarios.size} scenario{selectedScenarios.size !== 1 ? 's' : ''} selected for import
              </p>
              <Button
                onClick={() => setSelectedScenarios(new Map())}
                variant="link"
                size="xs"
                className="h-auto p-0 text-brand-600 dark:text-brand-400"
              >
                Deselect all
              </Button>
            </div>
            <div className="overflow-y-auto max-h-[600px] divide-y divide-gray-100 dark:divide-gray-800">
              {Array.from(selectedScenarios.values()).map((s) => {
                const id = s.id;
                const expanded = expandedIds.has(id);
                const importedMetadata = [
                  { key: 'cucumberStudioId', value: s.id },
                  { key: 'cucumberStudioProjectId', value: cucumberProjectId },
                  ...(s.folderName ? [{ key: 'cucumberStudioFolder', value: s.folderName }] : []),
                  ...s.tags.map((t) => ({ key: `cucumber_tag_${t.key}`, value: t.value })),
                ];
                return (
                  <div key={id}>
                    {/* Row header */}
                    <div className="flex items-start gap-3 px-4 py-3">
                      <input
                        type="checkbox"
                        checked
                        onChange={() => toggleScenario(s)}
                        className="mt-1 h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-gray-800 dark:text-gray-100">{s.name}</p>
                        {s.folderName && (
                          <p className="text-xs text-gray-400">{s.folderName}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <PriorityBadge priority={s.priority} />
                        <Button
                          onClick={() =>
                            setExpandedIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(id)) next.delete(id);
                              else next.add(id);
                              return next;
                            })
                          }
                          variant="link"
                          size="xs"
                          className="h-auto whitespace-nowrap p-0 text-brand-600 dark:text-brand-400"
                        >
                          {expanded ? 'Hide detail' : 'View detail'}
                        </Button>
                      </div>
                    </div>

                    {/* Expanded detail */}
                    {expanded && (
                      <div className="mx-4 mb-3 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50 text-sm divide-y divide-gray-200 dark:divide-gray-700">
                        {/* Steps / Gherkin */}
                        <div className="p-3 flex flex-col gap-1">
                          <p className="text-[var(--caption)] font-semibold text-[var(--muted)] mb-1">Steps</p>
                          {s.content ? (
                            <pre className="text-xs font-mono text-gray-700 dark:text-gray-300 whitespace-pre-wrap leading-5">
                              {s.content}
                            </pre>
                          ) : (
                            <p className="text-xs text-gray-400 italic">No steps</p>
                          )}
                        </div>

                        {/* Tags from Cucumber Studio */}
                        <div className="p-3 flex flex-col gap-1">
                          <p className="text-[var(--caption)] font-semibold text-[var(--muted)] mb-1">Cucumber Tags</p>
                          {s.tags.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5">
                              {s.tags.map((t) => (
                                <span
                                  key={t.id}
                                  className="inline-flex items-center gap-1 text-xs bg-white dark:bg-gray-700 border border-gray-200 dark:border-gray-600 text-gray-600 dark:text-gray-300 px-2 py-0.5 rounded-full"
                                >
                                  <span className="text-gray-400">{t.key}:</span>
                                  <span className="font-medium">{t.value}</span>
                                </span>
                              ))}
                            </div>
                          ) : (
                            <p className="text-xs text-gray-400 italic">No tags</p>
                          )}
                        </div>

                        {/* Metadata that will be stored on import */}
                        <div className="p-3 flex flex-col gap-1">
                          <p className="text-[var(--caption)] font-semibold text-[var(--muted)] mb-1">
                            Metadata on import
                          </p>
                          <div className="grid grid-cols-1 gap-0.5">
                            {importedMetadata.map((m) => (
                              <div key={m.key} className="flex items-baseline gap-2 text-xs">
                                <span className="font-mono text-gray-400 shrink-0">{m.key}</span>
                                <span className="text-gray-300 dark:text-gray-600">=</span>
                                <span className="text-gray-700 dark:text-gray-300 truncate">{m.value}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Target folder picker */}
          <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-4 flex flex-col gap-3">
            <p className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
              Import into folder <span className="text-red-500">*</span>
            </p>
            {tsaurusFolders.length === 0 ? (
              <div className="flex items-center gap-2 text-sm text-gray-400">
                <Spinner className="w-4 h-4" /> Loading folders…
              </div>
            ) : (
              <div className="border border-gray-200 dark:border-gray-700 rounded-lg max-h-56 overflow-y-auto">
                {tsaurusFolders.map((f) => (
                  <Button
                    key={f.id}
                    onClick={() => setTargetFolderId(f.id)}
                    variant="ghost"
                    size="sm"
                    className={`w-full justify-start gap-2 px-3 text-left ${
                      targetFolderId === f.id
                        ? 'bg-brand-50 text-brand-700 dark:bg-brand-900/20 dark:text-brand-300'
                        : 'text-foreground'
                    }`}
                    style={{ paddingLeft: `${12 + f.depth * 16}px` }}
                  >
                    <FolderIcon className="size-4 shrink-0 text-amber-500" />
                    <span className="truncate">{f.label}</span>
                  </Button>
                ))}
              </div>
            )}
          </div>

          {importError && <p className="text-sm text-red-500">{importError}</p>}

          <div className="flex items-center gap-3">
            <Button onClick={handleImport} disabled={importing || !targetFolderId}>
              {importing ? <><Spinner className="w-4 h-4 mr-2" /> Importing…</> : `Import ${selectedScenarios.size} test case${selectedScenarios.size !== 1 ? 's' : ''}`}
            </Button>
            <Button variant="secondary" onClick={() => setStep('browse')}>
              Back to browse
            </Button>
          </div>
        </div>
      )}

      {/* ── Step 4: Done ── */}
      {step === 'done' && importResult && (
        <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-6 flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-green-100 dark:bg-green-900/30">
              <CheckCircle2 className="size-5 text-green-600 dark:text-green-400" />
            </div>
            <div>
              <p className="font-semibold text-gray-900 dark:text-gray-100">
                Import complete
              </p>
              <p className="text-sm text-gray-500">
                {importResult.imported} imported
                {importResult.skipped > 0 && `, ${importResult.skipped} skipped`}
                {importResult.errors.length > 0 && `, ${importResult.errors.length} failed`}
              </p>
            </div>
          </div>

          {importResult.errors.length > 0 && (
            <div className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 p-3">
              <p className="text-sm font-medium text-red-700 dark:text-red-400 mb-2">Errors</p>
              <ul className="text-sm text-red-600 dark:text-red-300 space-y-1">
                {importResult.errors.map((e) => (
                  <li key={e.scenarioId}>
                    <span className="font-mono text-xs">{e.scenarioId}</span>: {e.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex items-center gap-3">
            <Link href={`/projects/${projectId}/test-cases`}>
              <Button>Go to test cases</Button>
            </Link>
            <Button variant="secondary" onClick={resetToStart}>
              Import more
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
