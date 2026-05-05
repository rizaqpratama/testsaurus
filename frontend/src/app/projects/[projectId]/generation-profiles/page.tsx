'use client';

import { useState, useEffect, use } from 'react';
import { Plus } from 'lucide-react';
import { generationProfilesApi } from '@/lib/api/generation-profiles';
import type { GenerationProfile } from '@/lib/api/generation-profiles';
import { aiGenerationApi } from '@/lib/api/ai-generation';
import { foldersApi } from '@/lib/api/folders';
import Button from '@/components/ui/Button';
import { cn } from '@/lib/cn';

const PLACEHOLDER = `Examples of what you can write here:
- Always write two scenarios per AC item — one happy path, one failure scenario.
- Use active voice in step descriptions (e.g. "the user clicks" not "is clicked").
- Prefix each scenario title with the user role: "As a guest user, ...".
- Use project-specific terms: "booking" not "reservation", "merchant" not "seller".
- Steps should reference UI elements by their label, not by position.`;

interface ProfileFormProps {
  projectId: number;
  initial?: GenerationProfile;
  onSave: (data: { name: string; description: string; content: string }) => Promise<void>;
  onCancel: () => void;
}

function ProfileForm({ projectId, initial, onSave, onCancel }: ProfileFormProps) {
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [content, setContent] = useState(initial?.content ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // AI Assistant state
  const [showAi, setShowAi] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiFolderId, setAiFolderId] = useState<number | undefined>();
  const [aiLoading, setAiLoading] = useState(false);
  const [folders, setFolders] = useState<{ id: number; name: string }[]>([]);

  useEffect(() => {
    async function loadFolders() {
      try {
        const res = await foldersApi.getTree(projectId); // getTree returns the full structure
        // Simple flatten of the tree for the dropdown
        const flattened: { id: number; name: string }[] = [];
        const traverse = (items: any[], depth = 0) => {
          items.forEach((item) => {
            flattened.push({ id: item.id, name: `${'—'.repeat(depth)} ${item.name}` });
            if (item.children) traverse(item.children, depth + 1);
          });
        };
        traverse(res.data);
        setFolders(flattened);
      } catch {
        // ignore folder load errors for the assistant
      }
    }
    loadFolders();
  }, [projectId]);

  async function handleAiSuggest() {
    if (!aiPrompt.trim()) return;
    setAiLoading(true);
    setError('');
    try {
      const res = await aiGenerationApi.generateProfileSuggestion(projectId, {
        prompt: aiPrompt.trim(),
        folderId: aiFolderId,
      });
      setContent(res.data);
      setShowAi(false);
    } catch (err: any) {
      setError(err?.message ?? 'AI suggestion failed');
    } finally {
      setAiLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !content.trim()) return;
    setSaving(true);
    setError('');
    try {
      await onSave({ name: name.trim(), description: description.trim(), content: content.trim() });
    } catch (err: any) {
      setError(err?.message ?? 'Failed to save');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <label className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">Name <span className="text-[var(--destructive)]">*</span></label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Mobile Team Style, Jira AC Conventions"
          className="rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none focus:border-[var(--ring)] focus:ring-2 focus:ring-[var(--ring)]/20"
        />
      </div>

      <div className="flex flex-col gap-1">
        <label className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">Description <span className="text-[var(--muted-foreground)] font-normal">(optional)</span></label>
        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Short note shown in the profile selector"
          className="rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none focus:border-[var(--ring)] focus:ring-2 focus:ring-[var(--ring)]/20"
        />
      </div>

      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between">
          <label className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
            Guidelines <span className="text-[var(--destructive)]">*</span>
            <span className="text-[var(--muted-foreground)] font-normal ml-1">— written in plain text, injected into the AI prompt</span>
          </label>
          <button
            type="button"
            onClick={() => setShowAi(!showAi)}
            className="text-[var(--caption)] font-semibold text-[var(--ink)] hover:opacity-80 flex items-center gap-1 transition-colors"
          >
            {showAi ? '✕ Close Assistant' : '✨ AI Assistant'}
          </button>
        </div>

        {showAi && (
          <div className="mt-2 mb-3 p-4 rounded-md border border-[var(--chart-3)]/20 bg-[var(--chart-3)]/10 flex flex-col gap-3 animate-in fade-in slide-in-from-top-2 duration-200">
            <div className="flex flex-col gap-1">
              <label className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">What should this profile focus on?</label>
              <textarea
                rows={2}
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="e.g. Focus on edge cases for mobile checkout, follow biometric authentication patterns..."
                className="rounded border border-[var(--chart-3)]/20 bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none focus:border-[var(--ring)] focus:ring-2 focus:ring-[var(--ring)]/20"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">Learn style from folder (optional)</label>
              <select
                value={aiFolderId ?? ''}
                onChange={(e) => setAiFolderId(e.target.value ? Number(e.target.value) : undefined)}
                className="rounded border border-[var(--chart-3)]/20 bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)] outline-none focus:border-[var(--ring)] focus:ring-2 focus:ring-[var(--ring)]/20"
              >
                <option value="">None (General style)</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>{f.name}</option>
                ))}
              </select>
            </div>

            <Button
              type="button"
              variant="cta"
              size="sm"
              disabled={aiLoading || !aiPrompt.trim()}
              onClick={handleAiSuggest}
            >
              {aiLoading ? 'Generating...' : '✨ Generate Guidelines'}
            </Button>
            <p className="text-[10px] text-[var(--muted-foreground)] italic">This will replace the current guidelines text.</p>
          </div>
        )}

        <textarea
          rows={10}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder={PLACEHOLDER}
          className="rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm font-mono text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none focus:border-[var(--ring)] focus:ring-2 focus:ring-[var(--ring)]/20 resize-y"
        />
      </div>

      {error && <p className="text-xs text-[var(--destructive)]">{error}</p>}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" size="sm" onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="cta" size="sm" disabled={saving || !name.trim() || !content.trim()}>
          {saving ? 'Saving…' : initial ? 'Save changes' : 'Create profile'}
        </Button>
      </div>
    </form>
  );
}

export default function GenerationProfilesPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId: projectIdStr } = use(params);
  const projectId = Number(projectIdStr);

  const [profiles, setProfiles] = useState<GenerationProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingContent, setEditingContent] = useState<string>('');
  const [deletingId, setDeletingId] = useState<number | null>(null);

  async function loadProfiles() {
    setLoading(true);
    try {
      const res = await generationProfilesApi.list(projectId);
      setProfiles(res.data);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadProfiles(); }, [projectId]);

  async function handleCreate(data: { name: string; description: string; content: string }) {
    await generationProfilesApi.create(projectId, data);
    setCreating(false);
    loadProfiles();
  }

  async function startEdit(profile: GenerationProfile) {
    const res = await generationProfilesApi.get(profile.id);
    setEditingContent(res.data.content ?? '');
    setEditingId(profile.id);
  }

  async function handleUpdate(id: number, data: { name: string; description: string; content: string }) {
    await generationProfilesApi.update(id, data);
    setEditingId(null);
    loadProfiles();
  }

  async function handleDelete(id: number) {
    setDeletingId(id);
    try {
      await generationProfilesApi.delete(id);
      loadProfiles();
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-6 py-8">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-semibold text-[var(--foreground)]">
            <span className="text-[var(--chart-3)]">✦</span>
            Generation Profiles
          </h1>
          <p className="text-sm text-[var(--muted-foreground)] mt-1">
            Project-specific writing guidelines injected into the AI prompt during test case generation.
          </p>
        </div>
        {!creating && (
          <Button size="sm" variant="cta" onClick={() => setCreating(true)}>
            <Plus className="size-3.5" />
            New Profile
          </Button>
        )}
      </div>

      {/* New profile form */}
      {creating && (
        <div className="rounded-lg border border-[var(--chart-3)]/20 bg-[var(--chart-3)]/5 p-5">
          <h2 className="text-sm font-semibold text-[var(--foreground)] mb-4">New Profile</h2>
          <ProfileForm
            projectId={projectId}
            onSave={handleCreate}
            onCancel={() => setCreating(false)}
          />
        </div>
      )}

      {/* Profile list */}
      {loading ? (
        <p className="text-sm text-gray-400 dark:text-gray-500">Loading…</p>
      ) : profiles.length === 0 && !creating ? (
        <div className="text-center py-16 border border-dashed border-[var(--border)] rounded-lg">
          <p className="text-sm text-[var(--muted-foreground)]">No generation profiles yet.</p>
          <p className="text-xs text-[var(--muted-foreground)] mt-1">
            Create one to customize how the AI generates test cases for this project.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {profiles.map((profile) => (
            <div
              key={profile.id}
              className={cn(
                'rounded-lg border bg-[var(--card)] overflow-hidden',
                editingId === profile.id
                  ? 'border-[var(--chart-3)]/20'
                  : 'border-[var(--border)]',
              )}
            >
              {editingId === profile.id ? (
                <div className="p-5">
                  <h2 className="text-sm font-semibold text-[var(--foreground)] mb-4">Edit Profile</h2>
                  <ProfileForm
                    projectId={projectId}
                    initial={{ ...profile, content: editingContent }}
                    onSave={(data) => handleUpdate(profile.id, data)}
                    onCancel={() => setEditingId(null)}
                  />
                </div>
              ) : (
                <div className="px-5 py-4 flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-0.5">
                      <span className="text-sm font-semibold text-[var(--foreground)]">{profile.name}</span>
                    </div>
                    {profile.description && (
                      <p className="text-xs text-[var(--muted-foreground)]">{profile.description}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button variant="secondary" size="sm" onClick={() => startEdit(profile)}>Edit</Button>
                    <button
                      onClick={() => handleDelete(profile.id)}
                      disabled={deletingId === profile.id}
                      className="p-1 rounded text-[var(--muted-foreground)] hover:text-[var(--destructive)] transition-colors disabled:opacity-50"
                      title="Delete profile"
                    >
                      {deletingId === profile.id ? (
                        <span className="text-xs">...</span>
                      ) : (
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                          <path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>
                        </svg>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
