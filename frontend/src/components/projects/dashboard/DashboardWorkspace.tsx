'use client';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { projectsApi } from '@/lib/api/projects';
import { BEFORE_APP_NAVIGATION } from '@/lib/navigation-guard';
import DashboardHeaderControls from './DashboardHeaderControls';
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
import WidgetGrid from './WidgetGrid';
import DashboardEditToolbar from './DashboardEditToolbar';
import DashboardWidgetPicker from './DashboardWidgetPicker';
import FilterPieCreateDialog, { type FilterPieConfiguration } from './metrics/FilterPieCreateDialog';
import { FILTER_PIE_METRIC } from './metrics/filter-pie';
import { useDashboardDraft } from './useDashboardDraft';
const message = (e: unknown) =>
  e instanceof Error ? e.message : 'Unable to complete dashboard action.';
function DashboardSession({ projectId }: { projectId: number }) {
  const userId = useAppStore((s) => s.currentUser?.id);
  const [projectName, setProjectName] = useState<string | null>(null);
  const [list, setList] = useState<DashboardList | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [catalog, setCatalog] = useState<WidgetCatalogEntry[]>([]);
  const [catalogError, setCatalogError] = useState('');
  const { draft, setDraft, undo, redo, canUndo, canRedo, finishNameEdit } = useDashboardDraft();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pendingPie, setPendingPie] = useState<WidgetCatalogEntry | null>(null);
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
  const [newWidgetId, setNewWidgetId] = useState<string | null>(null);
  const alive = useRef(true);
  const current = list?.dashboards.find((d) => d.id === selected) ?? null;
  const shown = draft ?? current;
  const dirty = !!draft && JSON.stringify(draft) !== JSON.stringify(current);
  const canEdit = current?.schemaVersion === 1 && current.capabilities.canEdit;
  const startEditing = () => {
    if (!current || !canEdit || busy || draft) return;
    setDraft(structuredClone(current));
    setPickerOpen(false);
  };
  useEffect(() => {
    if (!draft) { setPickerOpen(false); return; }
    const shortcut = (event: KeyboardEvent) => {
      if (busy || (!event.metaKey && !event.ctrlKey) || event.key.toLowerCase() !== 'z') return;
      const target = event.target;
      if (target instanceof HTMLElement && target.closest('input, textarea, select, [contenteditable="true"], [role="textbox"], [role="dialog"]')) return;
      event.preventDefault();
      if (event.shiftKey) redo(); else undo();
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [draft, busy, undo, redo]);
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
    projectsApi
      .list()
      .then((r) => {
        if (active)
          setProjectName(r.data.find((p) => p.id === projectId)?.name ?? null);
      })
      .catch(() => {
        if (active) setProjectName(null);
      });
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
    const guardNavigation = (e: Event) => {
      if (!window.confirm('Discard unsaved dashboard changes and leave?')) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    window.addEventListener(BEFORE_APP_NAVIGATION, guardNavigation);
    document.addEventListener('click', guardLinks, true);
    return () => {
      window.removeEventListener('beforeunload', warn);
      window.removeEventListener(BEFORE_APP_NAVIGATION, guardNavigation);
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
  const add = (entry: WidgetCatalogEntry, configuration?: FilterPieConfiguration) => {
    const base = draft ?? current;
    if (!base || !canEdit || busy || base.widgets.length >= 30) return;
    const w = { ...structuredClone(entry.defaultWidget), ...configuration };
    for (const bp of ['desktop', 'tablet', 'mobile'] as const)
      w.layouts[bp].y = Math.max(
        0,
        ...base.widgets.map((x) => x.layouts[bp].y + x.layouts[bp].h),
      );
    const id = crypto.randomUUID();
    if (!draft) setDraft(structuredClone(base));
    setDraft({
      ...base,
      widgets: [...base.widgets, { ...w, id }],
    });
    setNewWidgetId(configuration ? null : id);
    setPendingPie(null);
  };
  const headerControls = list
    ? {
        list,
        selected,
        current,
        busy,
        editing: !!draft,
        onSelect: (id: number) => {
          if (id === selected) return;
          if (dirty) setPendingSwitch(id);
          else void action(() => switchTo(id));
        },
        onNew: () => {
          setNewName('');
          setCreateMode('empty');
        },
        onCopy: () => {
          setNewName(`${current?.name ?? ''} copy`.slice(0, 80));
          setCreateMode('copy');
        },
        onEdit: () => startEditing(),
        onDelete: () => setConfirm('delete'),
      }
    : null;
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
      <header className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-2xl font-normal">
            {projectName ? `${projectName} Dashboards` : 'Dashboards'}
          </h1>
          {shown && (
            <p className="text-sm text-[var(--muted-foreground)]">
              {shown.name} ·{' '}
              {shown.kind === 'personal'
                ? 'Private dashboard'
                : 'Shared project default'}
              {draft ? ' · Editing' : ''}
            </p>
          )}
        </div>
        {headerControls && <DashboardHeaderControls {...headerControls} />}
      </header>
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
      {shown?.schemaVersion !== 1 && (
        <p role="status">
          This dashboard uses an unsupported version. Its configuration is
          preserved.
        </p>
      )}
      {draft && <>
        <DashboardEditToolbar
          name={draft.name}
          shared={draft.kind === 'project_default'}
          dirty={dirty}
          busy={busy}
          canUndo={canUndo}
          canRedo={canRedo}
          onNameChange={(name) => setDraft({ ...draft, name })}
          onNameBlur={finishNameEdit}
          onAdd={() => setPickerOpen(true)}
          onUndo={undo}
          onRedo={redo}
          onSave={() => void action(save)}
          onCancel={() => { setDraft(null); setError(''); }}
          onReset={() => setConfirm('reset')}
          onReload={() => void action(async () => {
            const response = await dashboardsApi.list(projectId);
            if (alive.current) { setList(response.data); setDraft(null); }
          })}
        />
        {draft.kind === 'project_default' && <p className="text-xs text-[var(--muted-foreground)]">Saved changes are visible to project members.</p>}
        {!catalogError && !catalog.length && <p className="text-sm text-[var(--muted-foreground)]">No widgets are available with your current project permissions. You can still save an empty dashboard.</p>}
      </>}
      {canEdit && <DashboardWidgetPicker open={pickerOpen && !busy} onOpenChange={setPickerOpen} catalog={catalog} error={catalogError} count={shown?.widgets.length ?? 0}
        onAdd={entry => { if (entry.metricKey === FILTER_PIE_METRIC) setPendingPie(entry); else add(entry); }} />}
      {pendingPie && canEdit && <FilterPieCreateDialog projectId={projectId} count={shown?.widgets.length ?? 0}
        onClose={() => setPendingPie(null)} onAdd={configuration => add(pendingPie, configuration)} />}
      {shown?.schemaVersion === 1 &&
        (shown.widgets.length ? (
          <WidgetGrid
            projectId={projectId}
            widgets={shown.widgets}
            editing={!!draft && !busy}
            catalog={catalog}
            results={results}
            loading={loadingData}
            newWidgetId={newWidgetId}
            onChange={(widgets) => draft && setDraft({ ...draft, widgets })}
            onRetry={() => setRetry((x) => x + 1)}
          />
        ) : (
          <EmptyState
            title="This dashboard is empty"
            description={canEdit
              ? 'Choose Edit dashboard to add widgets and arrange your metrics. Changes are saved when you select Save.'
              : 'No widgets have been added to this dashboard. Existing metrics remain in Project overview.'}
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
              ? 'This replaces the shared default with the current starter widgets. Personal dashboards stay independent.'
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
