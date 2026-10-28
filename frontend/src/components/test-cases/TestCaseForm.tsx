'use client';

import { useState, useEffect, useRef, useMemo } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ChevronDown,
  Circle,
  CheckCircle2,
  Archive,
  Bot,
  Wrench,
  Timer,
  Ban,
  HelpCircle,
  Layers,
  Folder as FolderIcon,
} from 'lucide-react';
import { testCasesApi } from '@/lib/api/test-cases';
import { tagsApi } from '@/lib/api/tags';
import { foldersApi } from '@/lib/api/folders';
import { testSuitesApi } from '@/lib/api/test-suites';
import { useAppStore } from '@/store';
import { PRIORITY_OPTIONS } from '@/lib/priority-options';
import { TAG_COLORS } from '@/lib/tag-colors';
import type { TestCase, Tag, Folder } from '@/types';
import Input from '@/components/ui/Input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/Select';
import Button from '@/components/ui/Button';
import TagSelector from '@/components/ui/TagSelector';
import MetadataEditor from './MetadataEditor';
import Spinner from '@/components/ui/Spinner';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import DuplicateTitleWarning, { conflictRefLabel } from './DuplicateTitleWarning';
import { useDuplicateTitleCheck } from './hooks/useDuplicateTitleCheck';
import {
  formatGherkin,
  extractFirstScenarioTitle,
  extractLeadingCommentsBeforeFirstScenario,
  extractExamplesHeaders,
  diffExamplesHeaders,
  renameExampleColumn,
  validateGherkinContent,
} from '@/lib/gherkin';
import { humanizeGherkinValidationMessage } from '@testsaurus/shared';

const GherkinEditor = dynamic(
  () => import('@/components/editor/GherkinEditor'),
  { ssr: false, loading: () => <div className="h-96 bg-[var(--surface-300)] rounded-md animate-pulse" /> },
);

interface TestCaseFormProps {
  projectId: number;
  testCase?: TestCase;
  initialFolderId?: number;
}

const STATUS_OPTIONS = [
  { value: 'draft', label: 'Draft', icon: Circle },
  { value: 'active', label: 'Active', icon: CheckCircle2 },
  { value: 'deprecated', label: 'Deprecated', icon: Archive },
] as const;

const COVERAGE_OPTIONS = [
  { value: 'manual', label: 'Manual', icon: Circle },
  { value: 'auto', label: 'Auto', icon: Bot },
  { value: 'modified', label: 'Modified', icon: Wrench },
  { value: 'stale', label: 'Stale', icon: Timer },
  { value: 'skipped', label: 'Skipped', icon: Ban },
  { value: 'other', label: 'Other', icon: HelpCircle },
] as const;

export default function TestCaseForm({ projectId, testCase, initialFolderId }: TestCaseFormProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { selectedTestSuiteIds } = useAppStore();
  const urlSuiteId = searchParams.get('suiteId');
  const [suiteId, setSuiteId] = useState<number | undefined>(testCase?.folder?.testSuiteId);

  useEffect(() => {
    if (testCase?.folder?.testSuiteId) return;
    const saved = selectedTestSuiteIds[projectId];
    if (saved) { setSuiteId(saved); return; }
    if (urlSuiteId) { const id = Number(urlSuiteId); if (!isNaN(id)) setSuiteId(id); }
  }, []);

  const [title, setTitle] = useState(testCase?.title || '');
  const [content, setContent] = useState(testCase?.content || '');
  const gherkinValidationMessage = useMemo(
    () => (content.trim() ? validateGherkinContent(content) : null),
    [content],
  );
  const [description, setDescription] = useState(testCase?.description ?? '');
  const [status, setStatus] = useState(testCase?.status || 'draft');
  const [priority, setPriority] = useState(testCase?.priority || 'medium');
  const [automationTestCoverage, setAutomationTestCoverage] = useState(testCase?.automationTestCoverage || 'manual');
  const [folderId, setFolderId] = useState<number>(testCase?.folderId || initialFolderId || 0);
  const [metadata, setMetadata] = useState(testCase?.metadata?.map(m => ({ key: m.key, value: m.value })) || []);
  const [selectedTagIds, setSelectedTagIds] = useState<number[]>(testCase?.tags?.map(t => t.id) || []);

  const [folders, setFolders] = useState<Folder[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [suites, setSuites] = useState<{ id: number; name: string }[]>([]);
  const [completionSteps, setCompletionSteps] = useState<string[]>([]);
  const [embeddedTitles, setEmbeddedTitles] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [submitGherkinError, setSubmitGherkinError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [pendingDuplicateSave, setPendingDuplicateSave] = useState(false);
  /** The title the user last chose to save despite a duplicate warning. */
  const confirmedTitleRef = useRef<string | null>(null);
  const formErrorRef = useRef<HTMLDivElement | null>(null);
  const gherkinErrorRef = useRef<HTMLDivElement | null>(null);

  const gherkinAlertMessage = gherkinValidationMessage ?? submitGherkinError;

  function focusValidationBlock(ref: React.RefObject<HTMLDivElement | null>) {
    requestAnimationFrame(() => {
      ref.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      ref.current?.focus({ preventScroll: true });
    });
  }

  function isGherkinRelatedMessage(message: string): boolean {
    return /Line \d+:|Doc String|placeholder <|Cannot save:|unfinished|Examples column|Gherkin syntax/i.test(message);
  }

  function showGherkinBlock(message: string) {
    setSubmitGherkinError(humanizeGherkinValidationMessage(message));
    setError('');
    focusValidationBlock(gherkinErrorRef);
  }

  function showFormError(message: string) {
    setSubmitGherkinError(null);
    setError(message);
    focusValidationBlock(formErrorRef);
  }

  useEffect(() => {
    setSubmitGherkinError(null);
  }, [content]);

  const normalizedTitle = title.trim().toLowerCase();
  const { duplicates } = useDuplicateTitleCheck(projectId, title, {
    excludeId: testCase?.id,
    savedTitle: testCase?.title,
  });

  // Track the title we last auto-filled from the Gherkin content so we can
  // tell whether the user has manually edited it since. When `title` differs
  // from `lastAutoFilledTitleRef.current`, we leave it alone.
  const lastAutoFilledTitleRef = useRef('');

  // Same contract as lastAutoFilledTitleRef, but for the description derived
  // from the `#` comments above the first scenario. The two back off
  // independently: editing one by hand doesn't stop the other from syncing.
  const lastAutoFilledDescriptionRef = useRef('');

  // Track the previous Examples column headers so we can detect renames
  // (column at index i has a new name) and propagate the new name to every
  // `<oldColumn>` placeholder in the file via `renameExampleColumn`.
  const prevExamplesHeadersRef = useRef<string[] | null>(null);

  const [showCreateFolder, setShowCreateFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [folderError, setFolderError] = useState('');
  const [folderQuery, setFolderQuery] = useState('');
  const [folderDropdownOpen, setFolderDropdownOpen] = useState(false);
  const [folderHighlightedIndex, setFolderHighlightedIndex] = useState(0);
  const folderDropdownRef = useRef<HTMLDivElement | null>(null);


  useEffect(() => {
    testSuitesApi.list(projectId).then((r) => {
      setSuites(r.data);
      if (!suiteId && r.data.length > 0) {
        const defaultSuite = r.data.find((s: any) => s.isDefault);
        setSuiteId(defaultSuite?.id ?? r.data[0].id);
      }
    });
  }, [projectId, suiteId]);

  useEffect(() => {
    if (folderDropdownOpen) return;
    const selected = folders.find((f) => f.id === folderId);
    if (selected) {
      setFolderQuery(`${'—'.repeat((selected as any).depth)} ${selected.name}`.trim());
      return;
    }
    setFolderQuery('');
  }, [folderId, folders, folderDropdownOpen]);

  useEffect(() => {
    const onMouseDown = (event: MouseEvent) => {
      if (!folderDropdownRef.current) return;
      if (!folderDropdownRef.current.contains(event.target as Node)) {
        setFolderDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, []);

  useEffect(() => {
    if (!suiteId) return;
    foldersApi.getTree(projectId, suiteId).then((r) => {
      const flat = flattenFolders(r.data);
      setFolders(flat);
      if (!testCase?.folderId) {
        setFolderId((cur) => (cur && flat.some((f) => f.id === cur) ? cur : (flat[0]?.id ?? 0)));
      }
    });
    tagsApi.listByProject(projectId).then((r) => setTags(r.data));
    testCasesApi.getSteps(projectId).then((r) => setCompletionSteps(r.data));
    testCasesApi.listEmbedded(projectId).then((r) => setEmbeddedTitles(r.data.map((es) => es.title)));
  }, [projectId, suiteId]);

  const flattenFolders = (tree: Folder[], depth = 0): (Folder & { depth: number })[] => {
    return tree.flatMap((f) => [
      { ...f, depth },
      ...flattenFolders(f.children || [], depth + 1),
    ]);
  };

  const handleCreateFolder = async () => {
    if (!newFolderName.trim()) return setFolderError('Name is required');
    setCreatingFolder(true);
    setFolderError('');
    try {
      const res = await foldersApi.create(projectId, { name: newFolderName.trim(), testSuiteId: suiteId });
      const newFolder = { ...res.data, depth: 0 };
      setFolders((prev) => [...prev, newFolder]);
      setFolderId(res.data.id);
      setShowCreateFolder(false);
      setNewFolderName('');
    } catch (err: any) {
      setFolderError(err.message || 'Failed to create folder');
    } finally {
      setCreatingFolder(false);
    }
  };

  const selectedStatus = STATUS_OPTIONS.find((o) => o.value === status) ?? STATUS_OPTIONS[0];
  const selectedCoverage = COVERAGE_OPTIONS.find((o) => o.value === automationTestCoverage) ?? COVERAGE_OPTIONS[0];
  const selectedPriority = PRIORITY_OPTIONS.find((o) => o.value === priority) ?? PRIORITY_OPTIONS[1];
  const filteredFolders = folders.filter((f: any) =>
    `${'—'.repeat(f.depth)} ${f.name}`.toLowerCase().includes(folderQuery.toLowerCase()),
  );

  const selectFolderOption = (folder: any) => {
    const label = `${'—'.repeat(folder.depth)} ${folder.name}`.trim();
    setFolderId(folder.id);
    setFolderQuery(label);
    setFolderDropdownOpen(false);
  };

  useEffect(() => {
    if (!folderDropdownOpen) {
      setFolderHighlightedIndex(0);
      return;
    }
    if (filteredFolders.length === 0) {
      setFolderHighlightedIndex(0);
      return;
    }
    setFolderHighlightedIndex((prev) => Math.min(prev, filteredFolders.length - 1));
  }, [folderDropdownOpen, filteredFolders.length]);

  const handleCreateTag = async (name: string) => {
    const color = TAG_COLORS[tags.length % TAG_COLORS.length];
    const res = await tagsApi.create(projectId, { name, color });
    const newTag = res.data;
    setTags((prev) => [...prev, newTag]);
    setSelectedTagIds((prev) => [...prev, newTag.id]);
    return newTag;
  };

  // On the Create page only, sync the Title field with the first scenario's
  // name from the Gherkin content. Skips when the user has manually edited
  // the title since the last sync (i.e. title differs from
  // lastAutoFilledTitleRef.current).
  useEffect(() => {
    if (testCase) return;
    const firstScenarioName = extractFirstScenarioTitle(content);
    if (!firstScenarioName) return;
    if (title && title !== lastAutoFilledTitleRef.current) return;
    lastAutoFilledTitleRef.current = firstScenarioName;
    setTitle(firstScenarioName);
  }, [content, testCase, title]);

  const handleTitleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setTitle(e.target.value);
  };

  useEffect(() => {
    if (testCase) return;
    const comments = extractLeadingCommentsBeforeFirstScenario(content);
    if (!comments) return;
    if (description && description !== lastAutoFilledDescriptionRef.current) return;
    lastAutoFilledDescriptionRef.current = comments;
    setDescription(comments);
  }, [content, testCase, description]);

  // When the user renames a column in the first Examples: table of a Scenario
  // Outline, every <oldColumn> placeholder (scenario title, step lines) is
  // rewritten to <newColumn> in place via `renameExampleColumn`. Insert/delete
  // (size mismatch) is ignored — only position-based renames propagate.
  useEffect(() => {
    const newHeaders = extractExamplesHeaders(content);
    if (newHeaders === null) {
      prevExamplesHeadersRef.current = null;
      return;
    }

    const prevHeaders = prevExamplesHeadersRef.current;
    if (prevHeaders && prevHeaders.length > 0 && newHeaders.length > 0) {
      const renames = diffExamplesHeaders(prevHeaders, newHeaders);
      if (renames.length > 0) {
        let updated = content;
        for (const [oldName, newName] of renames) {
          updated = renameExampleColumn(updated, oldName, newName);
        }
        // Update ref BEFORE setContent so the follow-up render finds no diff
        // and converges (no infinite loop).
        prevExamplesHeadersRef.current = newHeaders;
        if (updated !== content) setContent(updated);
        return;
      }
    }

    prevExamplesHeadersRef.current = newHeaders;
  }, [content]);

  const save = async () => {
    setLoading(true);
    setError('');
    setSubmitGherkinError(null);
    // The server trims too, but sending the trimmed value keeps what was saved
    // and what the field shows from disagreeing after a save.
    const trimmedTitle = title.trim();
    try {
      if (testCase) {
        await testCasesApi.update(testCase.id, {
          title: trimmedTitle,
          content,
          description,
          status,
          priority,
          folderId,
          automationTestCoverage,
          metadata,
          tagIds: selectedTagIds,
        });
        router.push(`/projects/${projectId}/test-cases/${testCase.id}`);
      } else {
        const res = await testCasesApi.create(folderId, {
          title: trimmedTitle,
          content,
          description: description.trim() ? description : undefined,
          status,
          priority,
          automationTestCoverage,
          metadata,
          tagIds: selectedTagIds,
        });
        router.push(`/projects/${projectId}/test-cases/${res.data.id}`);
      }
      router.refresh();
    } catch (err: any) {
      const message = err.message || 'Failed to save test case';
      if (isGherkinRelatedMessage(message)) {
        showGherkinBlock(message);
      } else {
        showFormError(message);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      showFormError('Title is required');
      return;
    }
    if (!folderId) {
      showFormError('Please select a folder');
      return;
    }

    const gherkinError = validateGherkinContent(content);
    if (gherkinError) {
      showGherkinBlock(gherkinError);
      return;
    }

    // Soft rule: a duplicate name only interrupts the save once. Confirming is
    // recorded against the exact title confirmed, so editing the title into a
    // *different* collision asks again rather than riding the earlier answer.
    if (duplicates.length > 0 && confirmedTitleRef.current !== normalizedTitle) {
      setPendingDuplicateSave(true);
      return;
    }
    await save();
  };

  const handleDuplicateConfirm = async () => {
    confirmedTitleRef.current = normalizedTitle;
    await save();
    setPendingDuplicateSave(false);
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6">
      {error && (
        <div
          ref={formErrorRef}
          tabIndex={-1}
          role="alert"
          className="rounded-md border border-[var(--destructive)]/30 bg-[var(--destructive)]/10 px-4 py-3 text-sm text-[var(--destructive)] outline-none"
        >
          {error}
        </div>
      )}

      <div className="flex flex-col gap-5">
        <div>
          <Input
            label="Title"
            value={title}
            onChange={handleTitleChange}
            placeholder="Describe the test case..."
            autoFocus
          />
          <DuplicateTitleWarning projectId={projectId} duplicates={duplicates} />
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
            Description <span className="font-normal text-[var(--muted-foreground)]">(optional)</span>
          </label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What does this test case cover? Auto-filled from # comments above the first Scenario."
            rows={3}
            className="w-full min-w-0 rounded-md border border-[var(--border)] bg-transparent px-3 py-1.5 text-base transition-colors outline-none placeholder:text-[var(--muted-foreground)] focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/30 resize-y"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="flex flex-col gap-1">
            <label className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">Status</label>
            <Select value={status} onValueChange={(v) => setStatus(v as any)}>
              <SelectTrigger className="w-full h-9 bg-[var(--background)]">
                <SelectValue>
                  <span className="inline-flex items-center gap-2">
                    <selectedStatus.icon className="size-4 text-[var(--muted-foreground)]" />
                    <span>{selectedStatus.label}</span>
                  </span>
                </SelectValue>
              </SelectTrigger>
              <SelectContent position="popper" align="start">
                {STATUS_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    <span className="inline-flex items-center gap-2">
                      <option.icon className="size-4 text-[var(--muted-foreground)]" />
                      <span>{option.label}</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">Automation Test Coverage</label>
            <Select value={automationTestCoverage} onValueChange={(v) => setAutomationTestCoverage(v as any)}>
              <SelectTrigger className="w-full h-9 bg-[var(--background)]">
                <SelectValue>
                  <span className="inline-flex items-center gap-2">
                    <selectedCoverage.icon className="size-4 text-[var(--muted-foreground)]" />
                    <span>{selectedCoverage.label}</span>
                  </span>
                </SelectValue>
              </SelectTrigger>
              <SelectContent position="popper" align="start">
                {COVERAGE_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    <span className="inline-flex items-center gap-2">
                      <option.icon className="size-4 text-[var(--muted-foreground)]" />
                      <span>{option.label}</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">Priority</label>
            <Select value={priority} onValueChange={(v) => setPriority(v as any)}>
              <SelectTrigger className="w-full h-9 bg-[var(--background)]">
                <SelectValue>
                  <span className="inline-flex items-center gap-2">
                    <selectedPriority.icon className="size-4 text-[var(--muted-foreground)]" />
                    <span>{selectedPriority.label}</span>
                  </span>
                </SelectValue>
              </SelectTrigger>
              <SelectContent position="popper" align="start">
                {PRIORITY_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    <span className="inline-flex items-center gap-2">
                      <option.icon className="size-4 text-[var(--muted-foreground)]" />
                      <span>{option.label}</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
          <div className="md:col-span-1 flex flex-col gap-1">
            <label className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">Test Suite</label>
            <Select
              value={suiteId ? String(suiteId) : undefined}
              onValueChange={(v) => {
                const id = Number(v);
                if (!id || id === suiteId) return;
                setSuiteId(id);
                setFolderId(0);
                setFolders([]);
              }}
            >
              <SelectTrigger className="w-full h-9 bg-[var(--background)]">
                <SelectValue placeholder="Select suite..." />
              </SelectTrigger>
              <SelectContent position="popper" align="start">
                {suites.map((s) => (
                  <SelectItem key={s.id} value={String(s.id)}>
                    <span className="inline-flex items-center gap-2">
                      <Layers className="size-4 text-[var(--muted-foreground)]" />
                      <span>{s.name}</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="md:col-span-2 flex flex-col gap-1">
            <label className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">Folder</label>
            <div className="relative" ref={folderDropdownRef}>
              <div className="flex h-9 w-full items-center rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5">
                <FolderIcon className="mr-2 size-4 text-[var(--muted-foreground)]" />
                <input
                  value={folderQuery}
                  onFocus={() => { setFolderDropdownOpen(true); setFolderQuery(''); }}
                  onChange={(e) => {
                    setFolderQuery(e.target.value);
                    setFolderDropdownOpen(true);
                    setFolderHighlightedIndex(0);
                  }}
                  onKeyDown={(e) => {
                    if (!folderDropdownOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
                      e.preventDefault();
                      setFolderDropdownOpen(true);
                      return;
                    }

                    if (!folderDropdownOpen) return;

                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setFolderHighlightedIndex((prev) =>
                        filteredFolders.length === 0 ? 0 : Math.min(prev + 1, filteredFolders.length - 1),
                      );
                      return;
                    }

                    if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setFolderHighlightedIndex((prev) =>
                        filteredFolders.length === 0 ? 0 : Math.max(prev - 1, 0),
                      );
                      return;
                    }

                    if (e.key === 'Enter') {
                      if (filteredFolders.length === 0) return;
                      e.preventDefault();
                      selectFolderOption(filteredFolders[folderHighlightedIndex]);
                      return;
                    }

                    if (e.key === 'Tab') {
                      if (filteredFolders.length > 0) {
                        selectFolderOption(filteredFolders[folderHighlightedIndex]);
                      } else {
                        setFolderDropdownOpen(false);
                      }
                      return;
                    }

                    if (e.key === 'Escape') {
                      e.preventDefault();
                      setFolderDropdownOpen(false);
                    }
                  }}
                  placeholder="Search folder..."
                  className="w-full bg-transparent text-sm outline-none placeholder:text-[var(--muted-foreground)]"
                />
                <ChevronDown className="size-4 text-[var(--muted-foreground)]" />
              </div>

              {folderDropdownOpen && (
                <div className="absolute z-50 mt-1 max-h-64 w-full overflow-auto rounded-lg border border-[var(--border)] bg-[var(--popover)] shadow-md">
                  {filteredFolders.length === 0 ? (
                    <div className="px-3 py-2 text-xs text-[var(--muted-foreground)]">No folders found</div>
                  ) : (
                    filteredFolders.map((f: any) => {
                      const label = `${'—'.repeat(f.depth)} ${f.name}`.trim();
                      const isHighlighted = filteredFolders[folderHighlightedIndex]?.id === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onMouseEnter={() => setFolderHighlightedIndex(filteredFolders.findIndex((x: any) => x.id === f.id))}
                          onClick={() => selectFolderOption(f)}
                          className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-[var(--accent)] hover:text-[var(--accent-foreground)] ${
                            isHighlighted ? 'bg-[var(--accent)] text-[var(--accent-foreground)]' : ''
                          }`}
                        >
                          <FolderIcon className="size-4 text-[var(--muted-foreground)]" />
                          <span className="truncate">{label}</span>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            {!showCreateFolder ? (
              <button
                type="button"
                onClick={() => setShowCreateFolder(true)}
                className="self-start text-xs text-[var(--accent)] hover:opacity-80 mt-1"
              >
                + New folder
              </button>
            ) : (
              <div className="mt-1 flex flex-col gap-1">
                <div className="flex gap-2 items-center">
                  <input
                    type="text"
                    value={newFolderName}
                    onChange={(e) => { setNewFolderName(e.target.value); setFolderError(''); }}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleCreateFolder(); } if (e.key === 'Escape') { setShowCreateFolder(false); setNewFolderName(''); } }}
                    placeholder="Folder name..."
                    autoFocus
                    className="flex-1 text-sm border border-[var(--border)] rounded-md px-2 py-1 bg-[var(--background)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--ring)]"
                  />
                  <button
                    type="button"
                    onClick={handleCreateFolder}
                    disabled={creatingFolder}
                    className="text-xs bg-[var(--primary)] text-[var(--primary-foreground)] px-3 py-1 rounded-md hover:opacity-90 disabled:opacity-50"
                  >
                    {creatingFolder ? 'Creating...' : 'Create'}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setShowCreateFolder(false); setNewFolderName(''); setFolderError(''); }}
                    className="text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)] px-2 py-1"
                  >
                    Cancel
                  </button>
                </div>
                {folderError && <p className="text-xs text-red-600">{folderError}</p>}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between">
          <label className="text-[var(--title-sm)] font-medium leading-[1.4] text-[var(--ink)]">
            Gherkin Content
          </label>
          <button
            type="button"
            onClick={() => setContent((prev) => formatGherkin(prev))}
            className="text-xs text-[var(--accent)] hover:opacity-80 font-medium"
          >
            Format
          </button>
        </div>
        <GherkinEditor value={content} onChange={setContent} height="400px" completionSteps={completionSteps} embeddedTitles={embeddedTitles} />
        {gherkinAlertMessage && (
          <div
            ref={gherkinErrorRef}
            tabIndex={-1}
            role="alert"
            className="rounded-md border border-[var(--destructive)]/30 bg-[var(--destructive)]/10 px-3 py-2 text-sm text-[var(--destructive)] outline-none"
          >
            {gherkinAlertMessage}
          </div>
        )}
        <p className="text-xs text-[var(--muted-foreground)]">
          Supports Gherkin syntax: Feature, Scenario, Given, When, Then, And, But
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="text-[var(--title-sm)] font-medium leading-[1.4] text-[var(--ink)]">Tags</label>
        <TagSelector
          allTags={tags}
          selectedIds={selectedTagIds}
          onSelect={(id) => setSelectedTagIds((prev) => [...prev, id])}
          onDeselect={(id) => setSelectedTagIds((prev) => prev.filter((x) => x !== id))}
          onCreate={handleCreateTag}
        />
      </div>

      <MetadataEditor items={metadata} onChange={setMetadata} />

      <div className="flex justify-end gap-3 pt-2 border-t border-[var(--border)]">
        <Button
          type="button"
          variant="secondary"
          onClick={() => router.back()}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={loading}>
          {loading ? <><Spinner className="w-4 h-4" /> Saving...</> : testCase ? 'Update Test Case' : 'Create Test Case'}
        </Button>
      </div>

      <ConfirmDialog
        open={pendingDuplicateSave}
        title="Duplicate test case name"
        description={
          duplicates.length > 0 ? (
            <>
              <Link
                href={`/projects/${projectId}/test-cases/${duplicates[0].id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium underline underline-offset-2"
              >
                {conflictRefLabel(duplicates[0])}
              </Link>
              {duplicates.length > 1 && ` and ${duplicates.length - 1} other${duplicates.length > 2 ? 's' : ''}`}
              {` already ${duplicates.length > 1 ? 'use' : 'uses'} the name "${title.trim()}". Names don't have to be unique — save anyway if this is intentional.`}
            </>
          ) : undefined
        }
        confirmLabel="Save anyway"
        confirmVariant="default"
        loading={loading}
        loadingLabel="Saving..."
        onConfirm={() => void handleDuplicateConfirm()}
        onCancel={() => setPendingDuplicateSave(false)}
      />
    </form>
  );
}
