'use client';

import { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { testCasesApi } from '@/lib/api/test-cases';
import { tagsApi } from '@/lib/api/tags';
import { foldersApi } from '@/lib/api/folders';
import { testSuitesApi } from '@/lib/api/test-suites';
import { useAppStore } from '@/store';
import type { TestCase, Tag, Folder } from '@/types';
import Input from '@/components/ui/Input';
import Select from '@/components/ui/Select';
import Button from '@/components/ui/Button';
import TagSelector from '@/components/ui/TagSelector';
import MetadataEditor from './MetadataEditor';
import Spinner from '@/components/ui/Spinner';
import { formatGherkin } from '@/lib/gherkin';

const GherkinEditor = dynamic(
  () => import('@/components/editor/GherkinEditor'),
  { ssr: false, loading: () => <div className="h-96 bg-[var(--surface-300)] rounded-md animate-pulse" /> },
);

interface TestCaseFormProps {
  projectId: number;
  testCase?: TestCase;
  initialFolderId?: number;
}

export default function TestCaseForm({ projectId, testCase, initialFolderId }: TestCaseFormProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { selectedTestSuiteIds } = useAppStore();
  const urlSuiteId = searchParams.get('suiteId');
  const [suiteId, setSuiteId] = useState<number | undefined>(undefined);

  useEffect(() => {
    const saved = selectedTestSuiteIds[projectId];
    if (saved) { setSuiteId(saved); return; }
    if (urlSuiteId) { const id = Number(urlSuiteId); if (!isNaN(id)) setSuiteId(id); }
  }, []);

  const [title, setTitle] = useState(testCase?.title || '');
  const [content, setContent] = useState(testCase?.content || '');
  const [status, setStatus] = useState(testCase?.status || 'draft');
  const [priority, setPriority] = useState(testCase?.priority || 'medium');
  const [folderId, setFolderId] = useState<number>(testCase?.folderId || initialFolderId || 0);
  const [metadata, setMetadata] = useState(testCase?.metadata?.map(m => ({ key: m.key, value: m.value })) || []);
  const [selectedTagIds, setSelectedTagIds] = useState<number[]>(testCase?.tags?.map(t => t.id) || []);

  const [folders, setFolders] = useState<Folder[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [suites, setSuites] = useState<{ id: number; name: string }[]>([]);
  const [completionSteps, setCompletionSteps] = useState<string[]>([]);
  const [embeddedTitles, setEmbeddedTitles] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const [showCreateFolder, setShowCreateFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [folderError, setFolderError] = useState('');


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
    if (!suiteId) return;
    foldersApi.getTree(projectId, suiteId).then((r) => {
      const flat = flattenFolders(r.data);
      setFolders(flat);
      setFolderId(flat.length > 0 ? flat[0].id : 0);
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

  const TAG_COLORS = ['#6366f1', '#ec4899', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ef4444', '#14b8a6'];

  const handleCreateTag = async (name: string) => {
    const color = TAG_COLORS[tags.length % TAG_COLORS.length];
    const res = await tagsApi.create(projectId, { name, color });
    const newTag = res.data;
    setTags((prev) => [...prev, newTag]);
    setSelectedTagIds((prev) => [...prev, newTag.id]);
    return newTag;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return setError('Title is required');
    if (!folderId) return setError('Please select a folder');
    setLoading(true);
    setError('');
    try {
      if (testCase) {
        await testCasesApi.update(testCase.id, {
          title,
          content,
          status,
          priority,
          metadata,
          tagIds: selectedTagIds,
        });
        router.push(`/projects/${projectId}/test-cases/${testCase.id}`);
      } else {
        const res = await testCasesApi.create(folderId, {
          title,
          content,
          status,
          priority,
          metadata,
          tagIds: selectedTagIds,
        });
        router.push(`/projects/${projectId}/test-cases/${res.data.id}`);
      }
      router.refresh();
    } catch (err: any) {
      setError(err.message || 'Failed to save test case');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6">
      {error && (
        <div className="bg-destructive/10 border border-destructive/30 text-destructive text-sm px-4 py-3 rounded-md">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="md:col-span-2">
          <Input
            label="Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Describe the test case..."
            autoFocus
          />
        </div>

        <div className="flex flex-col gap-1">
          <Select
            label="Test Suite"
            value={suiteId ?? ''}
            onChange={(e) => {
              const id = Number(e.target.value);
              setSuiteId(id);
              setFolderId(0);
              setFolders([]);
            }}
          >
            <option value="">Select suite...</option>
            {suites.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </Select>

          <Select
            label="Folder"
            value={folderId}
            onChange={(e) => setFolderId(Number(e.target.value))}
          >
            <option value="">Select folder...</option>
            {(folders as any[]).map((f) => (
              <option key={f.id} value={f.id}>
                {'—'.repeat(f.depth)} {f.name}
              </option>
            ))}
          </Select>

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

        <div className="grid grid-cols-2 gap-4">
          <Select
            label="Status"
            value={status}
            onChange={(e) => setStatus(e.target.value as any)}
          >
            <option value="draft">Draft</option>
            <option value="active">Active</option>
            <option value="deprecated">Deprecated</option>
          </Select>

          <Select
            label="Priority"
            value={priority}
            onChange={(e) => setPriority(e.target.value as any)}
          >
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
            <option value="critical">Critical</option>
          </Select>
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
        <p className="text-xs text-[var(--muted-foreground)]">
          Supports Gherkin syntax: Feature, Scenario, Given, When, Then, And, But
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="text-[var(--title-sm)] font-medium leading-[1.4] text-[var(--ink)]">Labels</label>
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
    </form>
  );
}
