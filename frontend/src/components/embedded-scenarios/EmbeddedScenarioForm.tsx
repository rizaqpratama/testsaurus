'use client';

import { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { testCasesApi } from '@/lib/api/test-cases';
import { tagsApi } from '@/lib/api/tags';
import type { TestCase, Tag } from '@/types';
import Input from '@/components/ui/Input';
import Select from '@/components/ui/Select';
import Button from '@/components/ui/Button';
import TagSelector from '@/components/ui/TagSelector';
import MetadataEditor from '@/components/test-cases/MetadataEditor';
import Spinner from '@/components/ui/Spinner';

const GherkinEditor = dynamic(
  () => import('@/components/editor/GherkinEditor'),
  { ssr: false, loading: () => <div className="h-96 bg-gray-50 rounded-md animate-pulse" /> },
);

interface EmbeddedScenarioFormProps {
  projectId: number;
  scenario?: TestCase;
}

export default function EmbeddedScenarioForm({ projectId, scenario }: EmbeddedScenarioFormProps) {
  const router = useRouter();
  const [title, setTitle] = useState(scenario?.title || '');
  const [content, setContent] = useState(scenario?.content || '');
  const [status, setStatus] = useState(scenario?.status || 'draft');
  const [priority, setPriority] = useState(scenario?.priority || 'medium');
  const [metadata, setMetadata] = useState(scenario?.metadata?.map(m => ({ key: m.key, value: m.value })) || []);
  const [selectedTagIds, setSelectedTagIds] = useState<number[]>(scenario?.tags?.map(t => t.id) || []);
  const [tags, setTags] = useState<Tag[]>([]);
  const [completionSteps, setCompletionSteps] = useState<string[]>([]);
  const [embeddedTitles, setEmbeddedTitles] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    tagsApi.listByProject(projectId).then((r) => setTags(r.data));
    testCasesApi.getSteps(projectId).then((r) => setCompletionSteps(r.data));
    testCasesApi.listEmbedded(projectId).then((r) => setEmbeddedTitles(r.data.map((es) => es.title)));
  }, [projectId]);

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
    setLoading(true);
    setError('');
    try {
      if (scenario) {
        await testCasesApi.update(scenario.id, { title, content, status, priority, metadata, tagIds: selectedTagIds });
        router.push(`/projects/${projectId}/embedded-scenarios/${scenario.id}`);
      } else {
        const res = await testCasesApi.createEmbedded(projectId, { title, content, status, priority, metadata, tagIds: selectedTagIds });
        router.push(`/projects/${projectId}/embedded-scenarios/${res.data.id}`);
      }
      router.refresh();
    } catch (err: any) {
      setError(err.message || 'Failed to save embedded scenario');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6">
      {error && (
        <div className="bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 text-sm px-4 py-3 rounded-md">
          {error}
        </div>
      )}

      {title && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-violet-50 dark:bg-violet-900/20 border border-violet-200 dark:border-violet-800 text-sm text-violet-700 dark:text-violet-300">
          <svg className="w-3.5 h-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
          </svg>
          <span>Call this scenario with: <code className="font-mono bg-violet-100 dark:bg-violet-800/40 px-1 rounded">When call("{title}")</code></span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="md:col-span-2">
          <Input
            label="Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Name this reusable scenario..."
            autoFocus
          />
        </div>

        <div className="grid grid-cols-2 gap-4 md:col-span-2">
          <Select label="Status" value={status} onChange={(e) => setStatus(e.target.value as any)}>
            <option value="draft">Draft</option>
            <option value="active">Active</option>
            <option value="deprecated">Deprecated</option>
          </Select>
          <Select label="Priority" value={priority} onChange={(e) => setPriority(e.target.value as any)}>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
            <option value="critical">Critical</option>
          </Select>
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <label className="text-sm font-medium text-gray-700 dark:text-gray-300">
          Gherkin Steps
        </label>
        <GherkinEditor value={content} onChange={setContent} height="400px" completionSteps={completionSteps} embeddedTitles={embeddedTitles} />
        <p className="text-xs text-gray-400 dark:text-gray-500">
          Write the reusable steps using Given, When, Then, And, But keywords.
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Labels</label>
        <TagSelector
          allTags={tags}
          selectedIds={selectedTagIds}
          onSelect={(id) => setSelectedTagIds((prev) => [...prev, id])}
          onDeselect={(id) => setSelectedTagIds((prev) => prev.filter((x) => x !== id))}
          onCreate={handleCreateTag}
        />
      </div>

      <MetadataEditor items={metadata} onChange={setMetadata} />

      <div className="flex justify-end gap-3 pt-2 border-t border-gray-100 dark:border-gray-800">
        <Button type="button" variant="secondary" onClick={() => router.back()}>Cancel</Button>
        <Button type="submit" disabled={loading}>
          {loading ? <><Spinner className="w-4 h-4" /> Saving...</> : scenario ? 'Update Scenario' : 'Create Scenario'}
        </Button>
      </div>
    </form>
  );
}
