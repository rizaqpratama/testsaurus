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
  { ssr: false, loading: () => <div className="h-96 bg-[var(--surface-300)] rounded-md animate-pulse" /> },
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
    const trimmedTitle = title.trim();
    try {
      if (scenario) {
        await testCasesApi.update(scenario.id, { title: trimmedTitle, content, status, priority, metadata, tagIds: selectedTagIds });
        router.push(`/projects/${projectId}/embedded-scenarios/${scenario.id}`);
      } else {
        const res = await testCasesApi.createEmbedded(projectId, { title: trimmedTitle, content, status, priority, metadata, tagIds: selectedTagIds });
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
        <div className="rounded-[var(--rounded-md)] border border-[var(--semantic-error)]/25 bg-[var(--semantic-error)]/10 px-4 py-3 text-[var(--body-sm)] text-[var(--semantic-error)]">
          {error}
        </div>
      )}

      {title && (
        <div className="flex items-center gap-2 rounded-[var(--rounded-md)] border border-[var(--primary)]/20 bg-[var(--primary)]/10 px-3 py-2 text-[var(--body-sm)] text-[var(--primary)]">
          <svg className="w-3.5 h-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
          </svg>
          <span>Call this scenario with: <code className="rounded-[var(--rounded-xs)] bg-[var(--surface-strong)] px-1 font-mono text-[var(--caption)] text-[var(--ink)]">When call("{title}")</code></span>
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
        <label className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
          Gherkin Steps
        </label>
        <GherkinEditor value={content} onChange={setContent} height="400px" completionSteps={completionSteps} embeddedTitles={embeddedTitles} />
        <p className="text-[var(--caption)] text-[var(--muted)]">
          Write the reusable steps using Given, When, Then, And, But keywords.
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">Tags</label>
        <TagSelector
          allTags={tags}
          selectedIds={selectedTagIds}
          onSelect={(id) => setSelectedTagIds((prev) => [...prev, id])}
          onDeselect={(id) => setSelectedTagIds((prev) => prev.filter((x) => x !== id))}
          onCreate={handleCreateTag}
        />
      </div>

      <MetadataEditor items={metadata} onChange={setMetadata} />

      <div className="flex justify-end gap-3 border-t border-[var(--hairline)] pt-2">
        <Button type="button" variant="secondary" onClick={() => router.back()}>Cancel</Button>
        <Button type="submit" variant="cta" disabled={loading}>
          {loading ? <><Spinner className="w-4 h-4" /> Saving...</> : scenario ? 'Update Scenario' : 'Create Scenario'}
        </Button>
      </div>
    </form>
  );
}
