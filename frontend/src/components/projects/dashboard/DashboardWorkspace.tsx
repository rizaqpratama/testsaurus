'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type {
  DashboardList,
  DashboardWidget,
  ProjectDashboardDefinition,
  WidgetCatalogEntry,
  WidgetResult,
} from '@testsaurus/shared';
import { dashboardsApi } from '@/lib/api/dashboards';
import { useAppStore } from '@/store';
import Button from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/Field';
import EmptyState from '@/components/ui/EmptyState';
import Spinner from '@/components/ui/Spinner';
import Modal from '@/components/ui/Modal';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/Select';
import WidgetGrid from './WidgetGrid';
const message = (e: unknown) =>
  e instanceof Error ? e.message : 'Unable to complete dashboard action.';
function DashboardSession({ projectId }: { projectId: number }) {
  const userId = useAppStore((s) => s.currentUser?.id);
  const [list, setList] = useState<DashboardList | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [catalog, setCatalog] = useState<WidgetCatalogEntry[]>([]);
  const [catalogError, setCatalogError] = useState('');
  const [draft, setDraft] = useState<ProjectDashboardDefinition | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<Record<string, WidgetResult>>({});
  const [loadingData, setLoadingData] = useState(false);
  const [retry, setRetry] = useState(0);
  const [createMode, setCreateMode] = useState<'empty' | 'copy' | null>(null);
  const [newName, setNewName] = useState('');
  const [confirm, setConfirm] = useState<'delete' | 'reset' | null>(null);
  const [pendingSwitch, setPendingSwitch] = useState<number | null>(null);
  const alive = useRef(true);
  const current = list?.dashboards.find((d) => d.id === selected) ?? null;
  const shown = draft ?? current;
  const dirty = !!draft && JSON.stringify(draft) !== JSON.stringify(current);
  const load = useCallback(async () => {
    const response = await dashboardsApi.list(projectId);
    if (!alive.current) return;
    setList(response.data);
    setSelected(response.data.selectedDashboardId);
  }, [projectId]);
  useEffect(() => {
    alive.current = true;
    let active = true;
    const controller = new AbortController();
    setList(null);
    setDraft(null);
    setError('');
    setCatalog([]);
    dashboardsApi
      .list(projectId, controller.signal)
      .then((r) => {
        if (active) {
          setList(r.data);
          setSelected(r.data.selectedDashboardId);
        }
      })
      .catch((e) => {
        if (active) setError(message(e));
      });
    dashboardsApi
      .catalog(projectId, controller.signal)
      .then((r) => {
        if (active) {
          setCatalog(r.data);
          setCatalogError('');
        }
      })
      .catch((e) => {
        if (active) setCatalogError(message(e));
      });
    return () => {
      active = false;
      controller.abort();
      alive.current = false;
    };
  }, [projectId, userId]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    const guardLinks = (e: MouseEvent) => {
      const link = (e.target as Element)?.closest('a');
      if (
        link &&
        !window.confirm('Discard unsaved dashboard changes and leave?')
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', warn);
    document.addEventListener('click', guardLinks, true);
    return () => {
      window.removeEventListener('beforeunload', warn);
      document.removeEventListener('click', guardLinks, true);
    };
  }, [dirty]);
  const latestWidgets = useRef(shown?.widgets ?? []);
  latestWidgets.current = shown?.widgets ?? [];
  const metricQueryKey = JSON.stringify(
    (shown?.widgets ?? []).map((w) => [
      w.id,
      w.metricKey,
      w.metricVersion,
      w.metricConfig,
      w.hidden,
    ]),
  );
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setResults({});
    const widgets = latestWidgets.current.filter((w) => !w.hidden);
    if (!widgets.length) {
      setLoadingData(false);
      return;
    }
    setLoadingData(true);
    dashboardsApi
      .data(projectId, widgets, controller.signal)
      .then((r) => {
        if (active) setResults(r.data);
      })
      .catch(() => {
        if (active)
          setResults(
            Object.fromEntries(
              widgets.map((w) => [
                w.id,
                {
                  status: 'error',
                  code: 'request_failed',
                  message: 'Unable to load widget data. Retry to try again.',
                },
              ]),
            ),
          );
      })
      .finally(() => {
        if (active) setLoadingData(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [projectId, userId, metricQueryKey, retry]);
  const action = async (work: () => Promise<void>) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await work();
    } catch (e) {
      if (alive.current) setError(message(e));
    } finally {
      if (alive.current) setBusy(false);
    }
  };
  const replace = (d: ProjectDashboardDefinition) => {
    setList((old) =>
      old
        ? {
            ...old,
            dashboards: old.dashboards.map((x) => (x.id === d.id ? d : x)),
          }
        : old,
    );
  };
  const save = async () => {
    if (!draft) return;
    const r = await dashboardsApi.save(projectId, draft.id, {
      expectedRevision: draft.revision,
      name: draft.name,
      widgets: draft.widgets,
    });
    if (!alive.current) return;
    replace(r.data);
    setDraft(null);
  };
  const switchTo = async (id: number) => {
    await dashboardsApi.select(projectId, id);
    if (alive.current) {
      setSelected(id);
      setDraft(null);
      setPendingSwitch(null);
    }
  };
  const add = (entry: WidgetCatalogEntry) => {
    if (!draft || draft.widgets.length >= 30) return;
    const w = structuredClone(entry.defaultWidget);
    for (const bp of ['desktop', 'tablet', 'mobile'] as const)
      w.layouts[bp].y = Math.max(
        0,
        ...draft.widgets.map((x) => x.layouts[bp].y + x.layouts[bp].h),
      );
    setDraft({
      ...draft,
      widgets: [...draft.widgets, { ...w, id: crypto.randomUUID() }],
    });
  };
  if (!list)
    return (
      <div className="mx-auto flex max-w-6xl flex-col gap-4 p-6">
        {error ? (
          <>
            <p role="alert" className="text-[var(--destructive)]">
              {error}
            </p>
            <Button onClick={() => action(load)}>Retry</Button>
          </>
        ) : (
          <Spinner />
        )}
      </div>
    );
  return (
    <main
      className="mx-auto flex max-w-6xl flex-col gap-6 p-6 text-[var(--foreground)]"
      aria-busy={busy}
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-normal">Project dashboards</h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Choose the project default or one of your private dashboards.
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href={`/projects/${projectId}`}>Project overview</Link>
        </Button>
      </div>
      {error && !createMode && !confirm && pendingSwitch === null && (
        <p
          role="alert"
          className="rounded-md bg-[var(--destructive)]/10 p-3 text-sm text-[var(--destructive)]"
        >
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <Field className="min-w-64 flex-1">
          <FieldLabel htmlFor="dashboard-select">Dashboard</FieldLabel>
          <Select
            value={String(selected)}
            disabled={busy}
            onValueChange={(v) => {
              const id = Number(v);
              if (dirty) setPendingSwitch(id);
              else void action(() => switchTo(id));
            }}
          >
            <SelectTrigger id="dashboard-select">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {list.dashboards.map((d) => (
                  <SelectItem key={d.id} value={String(d.id)}>
                    {d.name} · {d.kind === 'personal' ? 'Private' : 'Shared'}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
        <Button
          disabled={
            busy ||
            !!draft ||
            list.dashboards.filter((d) => d.kind === 'personal').length >= 20
          }
          onClick={() => {
            setNewName('');
            setCreateMode('empty');
          }}
        >
          New dashboard
        </Button>
        <Button
          variant="outline"
          disabled={
            busy ||
            !!draft ||
            !current?.capabilities.canCopy ||
            list.dashboards.filter((d) => d.kind === 'personal').length >= 20
          }
          onClick={() => {
            setNewName(`${current?.name ?? ''} copy`.slice(0, 80));
            setCreateMode('copy');
          }}
        >
          Copy dashboard
        </Button>
        {!draft && current?.capabilities.canEdit && (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => setDraft(structuredClone(current))}
          >
            {current.kind === 'project_default'
              ? 'Edit shared default'
              : 'Edit dashboard'}
          </Button>
        )}
        {!draft && current?.capabilities.canDelete && (
          <Button
            variant="destructive"
            disabled={busy}
            onClick={() => setConfirm('delete')}
          >
            Delete dashboard
          </Button>
        )}
      </div>
      {shown?.schemaVersion !== 1 && (
        <p role="status">
          This dashboard uses an unsupported version. Its configuration is
          preserved.
        </p>
      )}
      {draft && (
        <div className="flex flex-col gap-4 rounded-lg border border-[var(--border)] p-4">
          {draft.kind === 'project_default' && (
            <p className="text-sm">
              You are editing the shared project default. Saved changes are
              visible to project members.
            </p>
          )}
          <Field>
            <FieldLabel htmlFor="dashboard-name">Dashboard name</FieldLabel>
            <Input
              id="dashboard-name"
              value={draft.name}
              maxLength={80}
              disabled={busy}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="cta"
              disabled={busy || !draft.name.trim()}
              onClick={() => action(save)}
            >
              Save
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                setDraft(null);
                setError('');
              }}
            >
              Cancel
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => setConfirm('reset')}
            >
              {draft.kind === 'personal'
                ? 'Reset to Project Default'
                : 'Restore starter layout'}
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() =>
                action(async () => {
                  const r = await dashboardsApi.list(projectId);
                  if (alive.current) {
                    setList(r.data);
                    setDraft(null);
                  }
                })
              }
            >
              Discard draft and reload
            </Button>
          </div>
          {catalogError ? (
            <p role="alert">
              Widget catalog could not be loaded: {catalogError}
            </p>
          ) : catalog.length ? (
            <div className="flex flex-wrap gap-2" aria-label="Widget picker">
              {catalog.map((c) => (
                <Button
                  key={c.metricKey}
                  variant="outline"
                  disabled={busy || draft.widgets.length >= 30}
                  onClick={() => add(c)}
                >
                  Add {c.label}
                </Button>
              ))}
            </div>
          ) : (
            <p className="text-sm text-[var(--muted-foreground)]">
              No widgets are available yet. You can save an empty dashboard and
              add widgets when they become available.
            </p>
          )}
        </div>
      )}
      {shown?.schemaVersion === 1 &&
        (shown.widgets.length ? (
          <WidgetGrid
            projectId={projectId}
            widgets={shown.widgets}
            editing={!!draft && !busy}
            catalog={catalog}
            results={results}
            loading={loadingData}
            onChange={(widgets) => draft && setDraft({ ...draft, widgets })}
            onRetry={() => setRetry((x) => x + 1)}
          />
        ) : (
          <EmptyState
            title="This dashboard is empty"
            description="Widgets will be available as the dashboard metrics are released. Your existing metrics remain in Project overview."
          />
        ))}
      <Modal
        open={!!createMode}
        title={
          createMode === 'copy' ? 'Copy dashboard' : 'New private dashboard'
        }
        onClose={() => !busy && setCreateMode(null)}
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void action(async () => {
              const r = await dashboardsApi.create(
                projectId,
                newName,
                createMode === 'copy' ? current?.id : undefined,
              );
              if (!alive.current) return;
              setList((old) =>
                old ? { ...old, dashboards: [...old.dashboards, r.data] } : old,
              );
              setCreateMode(null);
              setNotice(
                r.data.omittedWidgetCount
                  ? `${r.data.omittedWidgetCount} unavailable or restricted widgets were omitted from the copy.`
                  : '',
              );
              await switchTo(r.data.id);
            });
          }}
        >
          {error && (
            <p role="alert" className="text-sm text-[var(--destructive)]">
              {error}
            </p>
          )}
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="new-dashboard-name">Name</FieldLabel>
              <Input
                id="new-dashboard-name"
                autoFocus
                value={newName}
                maxLength={80}
                onChange={(e) => setNewName(e.target.value)}
              />
            </Field>
          </FieldGroup>
          <Button
            type="submit"
            variant="cta"
            disabled={busy || !newName.trim()}
          >
            Create
          </Button>
        </form>
      </Modal>
      <Modal
        open={!!confirm}
        title={
          confirm === 'delete'
            ? 'Delete private dashboard?'
            : current?.kind === 'project_default'
              ? 'Restore shared starter layout?'
              : 'Reset to Project Default?'
        }
        onClose={() => !busy && setConfirm(null)}
      >
        {error && (
          <p role="alert" className="text-sm text-[var(--destructive)]">
            {error}
          </p>
        )}
        <p className="text-sm">
          {confirm === 'delete'
            ? 'This deletes your personal dashboard and returns to Project Default.'
            : current?.kind === 'project_default'
              ? 'This replaces the shared default with the current starter layout, which is empty. Personal dashboards stay independent.'
              : 'This replaces your saved dashboard and draft with a copy of the current project default.'}
        </p>
        <div className="flex justify-end gap-2">
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => setConfirm(null)}
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={busy}
            onClick={() =>
              action(async () => {
                if (!current) return;
                if (confirm === 'delete') {
                  await dashboardsApi.remove(
                    projectId,
                    current.id,
                    current.revision,
                  );
                  if (alive.current) await load();
                } else {
                  const r = await dashboardsApi.reset(
                    projectId,
                    current.id,
                    current.revision,
                  );
                  if (alive.current) {
                    replace(r.data);
                    setDraft(null);
                    if (r.data.omittedWidgetCount)
                      setNotice(
                        `${r.data.omittedWidgetCount} unavailable or restricted widgets were omitted.`,
                      );
                  }
                }
                if (alive.current) setConfirm(null);
              })
            }
          >
            Confirm
          </Button>
        </div>
      </Modal>
      <Modal
        open={pendingSwitch !== null}
        title="Unsaved dashboard changes"
        onClose={() => !busy && setPendingSwitch(null)}
      >
        {error && (
          <p role="alert" className="text-sm text-[var(--destructive)]">
            {error}
          </p>
        )}
        <p>Save or discard your draft before switching dashboards.</p>
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={busy}
            onClick={() =>
              action(async () => {
                await save();
                await switchTo(pendingSwitch!);
              })
            }
          >
            Save and switch
          </Button>
          <Button
            variant="destructive"
            disabled={busy}
            onClick={() => action(() => switchTo(pendingSwitch!))}
          >
            Discard and switch
          </Button>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => setPendingSwitch(null)}
          >
            Stay
          </Button>
        </div>
      </Modal>
    </main>
  );
}

export default function DashboardWorkspace({
  projectId,
}: {
  projectId: number;
}) {
  const userId = useAppStore((s) => s.currentUser?.id);
  return (
    <DashboardSession
      key={`${projectId}:${userId ?? 'pending'}`}
      projectId={projectId}
    />
  );
}
