'use client';

import { useEffect, useMemo, useState } from 'react';
import Button from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';
import { projectBackupsApi } from '@/lib/api/project-backups';
import { projectsApi } from '@/lib/api/projects';
import type {
  Project,
  ProjectBackupRecord,
  ProjectBackupRestoreResult,
  ProjectBackupValidationResult,
} from '@/types';

function formatDate(value: string | Date | null | undefined) {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
}

function formatBytes(value: number | null | undefined) {
  if (!value) return '—';
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

export default function ProjectBackupSettings({ projectId }: { projectId: number }) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [backups, setBackups] = useState<ProjectBackupRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [validating, setValidating] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [targetProjectId, setTargetProjectId] = useState(projectId);
  const [validation, setValidation] = useState<ProjectBackupValidationResult | null>(null);
  const [restoreResult, setRestoreResult] = useState<ProjectBackupRestoreResult | null>(null);
  const [confirmText, setConfirmText] = useState('');

  const targetProject = useMemo(
    () => projects.find((item) => item.id === targetProjectId) ?? null,
    [projects, targetProjectId],
  );

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const [projectsRes, backupsRes] = await Promise.all([
        projectsApi.list(),
        projectBackupsApi.list(projectId),
      ]);
      setProjects(projectsRes.data);
      setBackups(backupsRes.data);
      setTargetProjectId((current) => projectsRes.data.some((item) => item.id === current) ? current : projectId);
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
      const res = await projectBackupsApi.validateRestore(targetProjectId, restoreFile);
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
    if (!restoreFile || !targetProject) {
      setError('Choose a backup ZIP and target project first.');
      return;
    }
    if (confirmText.trim() !== targetProject.name) {
      setError(`Type "${targetProject.name}" to confirm the destructive restore.`);
      return;
    }
    setRestoring(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await projectBackupsApi.restore(targetProjectId, restoreFile);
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
    return <p className="text-sm text-gray-400">Loading backup settings…</p>;
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="px-3 py-2 rounded bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 text-sm">
          {error}
        </div>
      )}
      {success && (
        <div className="px-3 py-2 rounded bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400 text-sm">
          {success}
        </div>
      )}

      <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-4">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">Create backup</h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Generate a ZIP backup with project data and stored files.
            </p>
          </div>
          <Button onClick={handleCreateBackup} disabled={creating}>
            {creating ? <><Spinner className="mr-2 h-4 w-4" />Creating…</> : 'Create Backup'}
          </Button>
        </div>
      </div>

      <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-4">
        <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">Backup history</h3>
        <div className="mt-4 overflow-x-auto">
          {backups.length === 0 ? (
            <p className="text-sm text-gray-400">No backups yet.</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="border-b border-gray-200 dark:border-gray-700 text-xs uppercase text-gray-500 dark:text-gray-400">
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
                  <tr key={backup.id} className="border-b border-gray-100 dark:border-gray-800">
                    <td className="px-3 py-3 text-gray-700 dark:text-gray-300">{formatDate(backup.createdAt)}</td>
                    <td className="px-3 py-3 capitalize text-gray-700 dark:text-gray-300">{backup.trigger}</td>
                    <td className="px-3 py-3">
                      <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                        backup.status === 'completed'
                          ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                          : backup.status === 'failed'
                            ? 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'
                            : 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400'
                      }`}>
                        {backup.status}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-gray-700 dark:text-gray-300">{formatBytes(backup.sizeBytes)}</td>
                    <td className="px-3 py-3 text-gray-700 dark:text-gray-300">{backup.filename}</td>
                    <td className="px-3 py-3 text-right">
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={backup.status !== 'completed' || downloadingId === backup.id}
                        onClick={() => handleDownload(backup.id)}
                      >
                        {downloadingId === backup.id ? 'Downloading…' : 'Download'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <div className="rounded-lg border border-red-200 bg-red-50/40 dark:border-red-900/50 dark:bg-red-950/20 p-4">
        <h3 className="text-sm font-semibold text-red-800 dark:text-red-300">Restore backup</h3>
        <p className="mt-1 text-sm text-red-700/80 dark:text-red-300/80">
          Restoring replaces all current content in the selected project.
        </p>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">
              Backup ZIP
            </label>
            <input
              type="file"
              accept=".zip,application/zip"
              onChange={(e) => {
                setRestoreFile(e.target.files?.[0] ?? null);
                setValidation(null);
                setRestoreResult(null);
              }}
              className="w-full rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-gray-700 dark:text-gray-300"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">
              Target project
            </label>
            <select
              value={targetProjectId}
              onChange={(e) => {
                setTargetProjectId(Number(e.target.value));
                setValidation(null);
                setRestoreResult(null);
              }}
              className="w-full rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-gray-700 dark:text-gray-300"
            >
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-3">
          <Button variant="secondary" onClick={handleValidate} disabled={validating || !restoreFile}>
            {validating ? 'Validating…' : 'Validate Backup'}
          </Button>
          <Button
            onClick={handleRestore}
            disabled={
              restoring ||
              !restoreFile ||
              !validation?.canRestore ||
              !targetProject ||
              confirmText.trim() !== targetProject.name
            }
          >
            {restoring ? 'Restoring…' : 'Restore Backup'}
          </Button>
        </div>

        {validation && (
          <div className="mt-4 rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-4 text-sm">
            <p className="font-medium text-gray-900 dark:text-gray-100">
              Backup from {validation.sourceProjectName} to {validation.targetProjectName}
            </p>
            <p className="mt-2 text-gray-600 dark:text-gray-400">
              Schema v{validation.schemaVersion}. Restore {validation.canRestore ? 'can proceed' : 'is blocked'}.
            </p>
            <div className="mt-3 grid gap-2 md:grid-cols-2 text-gray-700 dark:text-gray-300">
              {Object.entries(validation.sections).map(([key, value]) => (
                <div key={key} className="rounded border border-gray-100 dark:border-gray-800 px-3 py-2">
                  <span className="font-medium">{key}</span>: {value}
                </div>
              ))}
            </div>
            {validation.warnings.length > 0 && (
              <div className="mt-3 space-y-1 text-amber-700 dark:text-amber-300">
                {validation.warnings.map((warning) => (
                  <p key={warning}>- {warning}</p>
                ))}
              </div>
            )}
            {validation.missingFiles.length > 0 && (
              <div className="mt-3 text-red-600 dark:text-red-400">
                {validation.missingFiles.map((item) => (
                  <p key={item}>- Missing file: {item}</p>
                ))}
              </div>
            )}
            <div className="mt-4">
              <label className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">
                Type <span className="font-mono">{targetProject?.name ?? 'project name'}</span> to confirm overwrite
              </label>
              <input
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                className="w-full rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-gray-700 dark:text-gray-300"
                placeholder={targetProject?.name ?? ''}
              />
            </div>
          </div>
        )}

        {restoreResult && (
          <div className="mt-4 rounded-md border border-green-200 dark:border-green-900/50 bg-green-50 dark:bg-green-900/20 p-4 text-sm text-green-800 dark:text-green-300">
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
