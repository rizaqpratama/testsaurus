'use client';

import { useEffect, useRef, useState } from 'react';
import Button from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { projectBackupsApi } from '@/lib/api/project-backups';
import { projectsApi } from '@/lib/api/projects';
import type {
  Project,
  ProjectBackupRecord,
  ProjectBackupRestoreResult,
  ProjectBackupValidationResult,
} from '@/types';

function formatDate(value: string | Date | null | undefined) {
  if (!value) return '-';
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? '-' : date.toLocaleString();
}

function formatBytes(value: number | null | undefined) {
  if (!value) return '-';
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

export default function ProjectBackupSettings({ projectId }: { projectId: number }) {
  const restoreFileInputRef = useRef<HTMLInputElement>(null);
  const [currentProject, setCurrentProject] = useState<Project | null>(null);
  const [backups, setBackups] = useState<ProjectBackupRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [validating, setValidating] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [validation, setValidation] = useState<ProjectBackupValidationResult | null>(null);
  const [restoreResult, setRestoreResult] = useState<ProjectBackupRestoreResult | null>(null);
  const [confirmText, setConfirmText] = useState('');

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const [projectsRes, backupsRes] = await Promise.all([
        projectsApi.list(),
        projectBackupsApi.list(projectId),
      ]);
      setCurrentProject(projectsRes.data.find((item) => item.id === projectId) ?? null);
      setBackups(backupsRes.data);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load backup settings.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [projectId]);

  async function handleCreateBackup() {
    setCreating(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await projectBackupsApi.create(projectId);
      setSuccess(`Backup created: ${res.data.filename}`);
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to create backup.');
    } finally {
      setCreating(false);
    }
  }

  async function handleDownload(backupId: number) {
    setDownloadingId(backupId);
    setError(null);
    try {
      const { blob, filename } = await projectBackupsApi.download(projectId, backupId);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to download backup.');
    } finally {
      setDownloadingId(null);
    }
  }

  async function handleDelete(backupId: number) {
    setDeletingId(backupId);
    setError(null);
    setSuccess(null);
    try {
      await projectBackupsApi.remove(projectId, backupId);
      setSuccess('Backup deleted.');
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to delete backup.');
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  }

  async function handleValidate() {
    if (!restoreFile) {
      setError('Choose a backup ZIP file first.');
      return;
    }
    setValidating(true);
    setError(null);
    setSuccess(null);
    setRestoreResult(null);
    try {
      const res = await projectBackupsApi.validateRestore(projectId, restoreFile);
      setValidation(res.data);
      setSuccess('Backup validated. Review the warnings before restore.');
    } catch (e: unknown) {
      setValidation(null);
      setError(e instanceof Error ? e.message : 'Failed to validate backup.');
    } finally {
      setValidating(false);
    }
  }

  async function handleRestore() {
    if (!restoreFile || !currentProject) {
      setError('Choose a backup ZIP first.');
      return;
    }
    if (confirmText.trim() !== currentProject.name) {
      setError(`Type "${currentProject.name}" to confirm the destructive restore.`);
      return;
    }
    setRestoring(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await projectBackupsApi.restore(projectId, restoreFile);
      setRestoreResult(res.data);
      setSuccess(`Restore completed for ${res.data.projectName}.`);
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to restore backup.');
    } finally {
      setRestoring(false);
    }
  }

  if (loading) {
    return <p className="text-[var(--body-sm)] text-[var(--muted)]">Loading backup settings...</p>;
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-[var(--rounded-md)] border border-[var(--semantic-error)]/25 bg-[var(--semantic-error)]/10 px-3 py-2 text-[var(--body-sm)] text-[var(--semantic-error)]">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-[var(--rounded-md)] border border-[var(--semantic-success)]/25 bg-[var(--semantic-success)]/10 px-3 py-2 text-[var(--body-sm)] text-[var(--semantic-success)]">
          {success}
        </div>
      )}

      <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface-card)] p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h3 className="text-[var(--title-md)] font-semibold text-[var(--ink)]">Create backup</h3>
            <p className="mt-1 text-[var(--body-md)] text-[var(--muted)]">
              Generate a ZIP backup with project data and stored files.
            </p>
          </div>
          <Button variant="cta" onClick={handleCreateBackup} disabled={creating}>
            {creating ? <><Spinner className="mr-2 h-4 w-4" />Creating...</> : 'Create Backup'}
          </Button>
        </div>
      </div>

      <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface-card)] p-6">
        <h3 className="text-[var(--title-md)] font-semibold text-[var(--ink)]">Backup history</h3>
        <div className="mt-4 overflow-x-auto">
          {backups.length === 0 ? (
            <p className="text-[var(--body-md)] text-[var(--muted)]">No backups yet.</p>
          ) : (
            <table className="w-full text-[var(--body-md)] text-[var(--body)]">
              <thead className="border-b border-[var(--hairline)] text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--muted)]">
                <tr>
                  <th className="px-3 py-2 text-left">Created</th>
                  <th className="px-3 py-2 text-left">Trigger</th>
                  <th className="px-3 py-2 text-left">Status</th>
                  <th className="px-3 py-2 text-left">Size</th>
                  <th className="px-3 py-2 text-left">File</th>
                  <th className="px-3 py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {backups.map((backup) => (
                  <tr key={backup.id} className="border-b border-[var(--hairline)]">
                    <td className="px-3 py-3 text-[var(--ink)]">{formatDate(backup.createdAt)}</td>
                    <td className="px-3 py-3 capitalize text-[var(--ink)]">{backup.trigger}</td>
                    <td className="px-3 py-3">
                      <span className={`inline-flex rounded-[var(--rounded-pill)] px-2 py-0.5 text-[var(--caption)] font-medium ${
                        backup.status === 'completed'
                          ? 'bg-[var(--semantic-success)]/10 text-[var(--semantic-success)]'
                          : backup.status === 'failed'
                            ? 'bg-[var(--semantic-error)]/10 text-[var(--semantic-error)]'
                            : 'bg-[var(--muted)]/10 text-[var(--muted)]'
                      }`}>
                        {backup.status}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-[var(--ink)]">{formatBytes(backup.sizeBytes)}</td>
                    <td className="px-3 py-3 text-[var(--body)]">{backup.filename}</td>
                    <td className="px-3 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={backup.status !== 'completed' || downloadingId === backup.id || deletingId === backup.id}
                          onClick={() => handleDownload(backup.id)}
                        >
                          {downloadingId === backup.id ? 'Downloading...' : 'Download'}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={deletingId === backup.id || downloadingId === backup.id}
                          onClick={() => setConfirmDeleteId(backup.id)}
                        >
                          {deletingId === backup.id ? 'Deleting...' : 'Delete'}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmDeleteId !== null}
        title="Delete Backup?"
        description="This will permanently remove the backup record and its stored ZIP file."
        confirmLabel="Delete"
        confirmVariant="destructive"
        loading={deletingId !== null}
        onCancel={() => {
          if (deletingId === null) setConfirmDeleteId(null);
        }}
        onConfirm={() => {
          if (confirmDeleteId !== null) {
            void handleDelete(confirmDeleteId);
          }
        }}
      />

      <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface-card)] p-6">
        <h3 className="text-[var(--title-md)] font-semibold text-[var(--ink)]">Restore backup</h3>
        <p className="mt-1 text-[var(--body-md)] text-[var(--muted)]">
          Restoring replaces all current content in this project.
        </p>

        <div className="mt-4 grid gap-4">
          <div>
            <input
              ref={restoreFileInputRef}
              type="file"
              accept=".zip,application/zip"
              onChange={(e) => {
                setRestoreFile(e.target.files?.[0] ?? null);
                setValidation(null);
                setRestoreResult(null);
              }}
              className="hidden"
            />
            <div className="flex h-[44px] items-center justify-between gap-2 rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-3">
              <span className="truncate text-[var(--body-md)] text-[var(--ink)]">
                {restoreFile?.name ?? 'No file chosen'}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => restoreFileInputRef.current?.click()}
              >
                Choose File
              </Button>
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-3">
          <Button variant="outline" onClick={handleValidate} disabled={validating || !restoreFile}>
            {validating ? 'Validating...' : 'Validate Backup'}
          </Button>
          <Button
            variant="cta"
            onClick={handleRestore}
            disabled={
              restoring ||
              !restoreFile ||
              !validation?.canRestore ||
              !currentProject ||
              confirmText.trim() !== currentProject.name
            }
          >
            {restoring ? 'Restoring...' : 'Restore Backup'}
          </Button>
        </div>

        {validation && (
          <div className="mt-4 rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] p-4 text-[var(--body-md)]">
            <p className="font-medium text-[var(--ink)]">
              Backup from {validation.sourceProjectName} to {validation.targetProjectName}
            </p>
            <p className="mt-2 text-[var(--muted)]">
              Schema v{validation.schemaVersion}. Restore {validation.canRestore ? 'can proceed' : 'is blocked'}.
            </p>
            <div className="mt-3 grid gap-2 md:grid-cols-2">
              {Object.entries(validation.sections).map(([key, value]) => (
                <div key={key} className="rounded-[var(--rounded-sm)] border border-[var(--hairline)] bg-[var(--surface-card)] px-3 py-2">
                  <span className="font-medium text-[var(--ink)] capitalize">{key.replace(/([A-Z])/g, ' $1').trim()}</span>: <span className="text-[var(--body)]">{value}</span>
                </div>
              ))}
            </div>
            {validation.warnings.length > 0 && (
              <div className="mt-3 space-y-1 text-[var(--muted)]">
                {validation.warnings.map((warning) => (
                  <p key={warning}>- {warning}</p>
                ))}
              </div>
            )}
            {validation.missingFiles.length > 0 && (
              <div className="mt-3 text-[var(--semantic-error)]">
                {validation.missingFiles.map((item) => (
                  <p key={item}>- Missing file: {item}</p>
                ))}
              </div>
            )}
            <div className="mt-4">
              <label className="mb-2 block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
                Type <span className="font-mono">{currentProject?.name ?? 'project name'}</span> to confirm overwrite
              </label>
              <input
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                className="h-[44px] w-full rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-4 py-3 text-[var(--body-md)] text-[var(--ink)] placeholder:text-[var(--muted-soft)]"
                placeholder={currentProject?.name ?? ''}
              />
            </div>
          </div>
        )}

        {restoreResult && (
          <div className="mt-4 rounded-[var(--rounded-md)] border border-[var(--semantic-success)]/30 bg-[var(--semantic-success)]/10 p-4 text-[var(--body-md)] text-[var(--semantic-success)]">
            <p className="font-medium">Restore finished at {formatDate(restoreResult.restoredAt)}</p>
            {restoreResult.warnings.map((warning) => (
              <p key={warning} className="mt-1">- {warning}</p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
