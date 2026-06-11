"use client";
// TEMPORARY — remove when Cucumber Studio migration is complete.

import { useState, useEffect, useCallback, useRef } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Folder as FolderIcon,
  Search,
  X,
} from "lucide-react";
import { cucumberImportApi } from "@/lib/api/cucumber-import";
import { foldersApi } from "@/lib/api/folders";
import { testSuitesApi } from "@/lib/api/test-suites";
import type {
  CucumberFolder,
  CucumberScenario,
  CucumberImportResult,
  CucumberMigrationState,
  CucumberImportMode,
  CucumberScenarioFolderPathMap,
  Folder,
  TestSuite,
} from "@/types";
import type { CucumberScenariosResponse } from "@/lib/api/cucumber-import";
import Button from "@/components/ui/Button";
import Spinner from "@/components/ui/Spinner";

type Step = "configure" | "browse" | "review" | "done";
type DestinationMode = "mirror-cucumber" | "new-folder";

interface FlatFolder {
  id: number;
  label: string;
  depth: number;
}

interface FolderTreeNode {
  folder: CucumberFolder;
  /** Full path from root to this node inclusive — used to set breadcrumbs on select. */
  pathFromRoot: CucumberFolder[];
  children: FolderTreeNode[] | null; // null = not yet fetched
  loading: boolean;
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

function updateNodeInTree(
  tree: FolderTreeNode[],
  nodeId: string,
  updater: (node: FolderTreeNode) => FolderTreeNode,
): FolderTreeNode[] {
  return tree.map((node) => {
    if (node.folder.id === nodeId) return updater(node);
    if (node.children) {
      return {
        ...node,
        children: updateNodeInTree(node.children, nodeId, updater),
      };
    }
    return node;
  });
}

function computeCommonAnchorPath(
  breadcrumbsByScenarioId: Map<string, string[]>,
): string[] {
  const paths = Array.from(breadcrumbsByScenarioId.values()).filter(
    (p) => p.length > 0,
  );
  if (paths.length === 0) return [];
  const first = paths[0];
  let len = first.length;
  for (const path of paths.slice(1)) {
    let i = 0;
    while (i < len && i < path.length && first[i] === path[i]) i++;
    len = i;
  }
  return first.slice(0, len);
}

function buildScenarioFolderPaths(
  selectedScenarios: Map<string, CucumberScenario>,
  breadcrumbsByScenarioId: Map<string, string[]>,
  anchorPath: string[] = [],
): CucumberScenarioFolderPathMap {
  const result: CucumberScenarioFolderPathMap = {};
  for (const [id, scenario] of selectedScenarios) {
    const path = breadcrumbsByScenarioId.get(id);
    if (path && path.length > 0) {
      let relativePath = path;
      if (anchorPath.length > 0) {
        const startsWithAnchor = anchorPath.every(
          (seg, i) => path[i] === seg,
        );
        relativePath = startsWithAnchor ? path.slice(anchorPath.length) : path;
      }
      if (relativePath.length > 0) {
        result[id] = relativePath;
      }
      // empty relative path → omit → backend places scenario in destinationBase
    } else if (scenario.folderName && anchorPath.length === 0) {
      result[id] = [scenario.folderName];
    }
  }
  return result;
}

function PriorityBadge({ priority }: { priority: string | null }) {
  const colors: Record<string, string> = {
    critical: "bg-[var(--semantic-error)]/10 text-[var(--semantic-error)]",
    high: "bg-[var(--primary)]/10 text-[var(--primary)]",
    medium: "bg-[var(--muted)]/10 text-[var(--muted)]",
    low: "bg-[var(--semantic-success)]/10 text-[var(--semantic-success)]",
  };
  if (!priority) return null;
  return (
    <span
      className={`text-[var(--caption)] font-medium px-2 py-0.5 rounded-full ${colors[priority] ?? "bg-[var(--canvas-soft)] text-[var(--muted)]"}`}
    >
      {priority}
    </span>
  );
}

function MigrationBadge({ migration }: { migration?: CucumberMigrationState }) {
  if (!migration || migration.status === "pending") return null;

  if (migration.status === "imported") {
    return (
      <span className="text-[var(--caption)] font-medium px-2 py-0.5 rounded-full bg-[var(--semantic-success)]/10 text-[var(--semantic-success)]">
        Imported
      </span>
    );
  }

  const label =
    migration.skipMode === "inherited" ? "Skipped by parent" : "Skipped";
  return (
    <span
      title={migration.skipReason ?? undefined}
      className="text-[var(--caption)] font-medium px-2 py-0.5 rounded-full bg-[var(--canvas-soft)] text-[var(--muted)]"
    >
      {label}
    </span>
  );
}

function isScenarioSelectable(scenario: CucumberScenario) {
  return (
    scenario.migration?.status !== "imported" &&
    scenario.migration?.status !== "skipped"
  );
}

function canToggleSkip(
  migration: CucumberMigrationState | undefined,
  entityType: "folder" | "scenario",
) {
  if (!migration || migration.status === "pending") return true;
  if (migration.status === "imported") return false;
  if (entityType === "folder") return migration.skipMode !== "inherited";
  if (migration.skipSource === "folder" && migration.skipMode === "inherited")
    return false;
  return true;
}

function FolderTreeItem({
  node,
  expandedFolderIds,
  selectedFolderId,
  onExpand,
  onSelect,
  onSkip,
  skipActionKey,
}: {
  node: FolderTreeNode;
  expandedFolderIds: Set<string>;
  selectedFolderId: string | undefined;
  onExpand: (node: FolderTreeNode) => void;
  onSelect: (node: FolderTreeNode) => void;
  onSkip: (folder: CucumberFolder) => void;
  skipActionKey: string | null;
}) {
  const expanded = expandedFolderIds.has(node.folder.id);
  const selected = selectedFolderId === node.folder.id;
  // Show expand toggle if children not yet loaded or has children
  const expandable = node.children === null || node.children.length > 0;

  return (
    <div>
      <div
        className={`flex items-center gap-1 px-2 py-1.5 rounded-md text-[var(--body-sm)] transition-colors ${
          selected
            ? "bg-[var(--primary)]/10"
            : "hover:bg-[var(--canvas-soft)]"
        }`}
      >
        {/* Expand toggle */}
        <button
          type="button"
          onClick={() => onExpand(node)}
          className="w-4 h-4 flex items-center justify-center text-[var(--muted)] shrink-0 hover:text-[var(--body)]"
        >
          {node.loading ? (
            <Spinner className="w-3 h-3" />
          ) : expandable ? (
            expanded ? (
              <ChevronDown className="w-3 h-3" />
            ) : (
              <ChevronRight className="w-3 h-3" />
            )
          ) : (
            <span className="w-3 h-3 block" />
          )}
        </button>

        {/* Folder icon + name — click selects this folder */}
        <button
          type="button"
          onClick={() => {
            onSelect(node);
            if (!expanded) onExpand(node);
          }}
          className="flex flex-1 items-center gap-1.5 min-w-0 text-left"
        >
          <FolderIcon
            className={`w-3.5 h-3.5 shrink-0 ${selected ? "text-[var(--primary)]" : "text-[var(--muted)]"}`}
          />
          <span
            className={`truncate ${selected ? "font-medium text-[var(--primary)]" : "text-[var(--ink)]"}`}
          >
            {node.folder.name}
          </span>
        </button>

        <MigrationBadge migration={node.folder.migration} />

        <button
          type="button"
          disabled={
            !canToggleSkip(node.folder.migration, "folder") ||
            skipActionKey === `folder:${node.folder.id}`
          }
          onClick={() => onSkip(node.folder)}
          className="text-[var(--caption)] text-[var(--muted)] hover:text-[var(--body)] disabled:opacity-40 shrink-0"
        >
          {node.folder.migration?.status === "skipped" &&
          node.folder.migration.skipMode !== "inherited"
            ? "Unskip"
            : "Skip"}
        </button>
      </div>

      {expanded && node.children && node.children.length > 0 && (
        <div className="ml-3 pl-2 border-l border-[var(--hairline-soft)]">
          {node.children.map((child) => (
            <FolderTreeItem
              key={child.folder.id}
              node={child}
              expandedFolderIds={expandedFolderIds}
              selectedFolderId={selectedFolderId}
              onExpand={onExpand}
              onSelect={onSelect}
              onSkip={onSkip}
              skipActionKey={skipActionKey}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default function CucumberImportPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const projectId = Number(params.projectId);

  const [step, setStep] = useState<Step>("configure");
  const [error, setError] = useState("");

  // Configure step
  const [cucumberProjectId, setCucumberProjectId] = useState("");
  const [startFolderId, setStartFolderId] = useState("");
  const [configuring, setConfiguring] = useState(false);
  const [importMode, setImportMode] =
    useState<CucumberImportMode>("selected-scenarios");

  // Browse step — folder tree
  const [folderTree, setFolderTree] = useState<FolderTreeNode[]>([]);
  const [expandedFolderIds, setExpandedFolderIds] = useState<Set<string>>(
    new Set(),
  );
  const [selectedFolderId, setSelectedFolderId] = useState<string | undefined>(
    undefined,
  );
  const [loadingFolders, setLoadingFolders] = useState(false);

  // Browse step — scenarios
  const [breadcrumbs, setBreadcrumbs] = useState<CucumberFolder[]>([]);
  const [scenarios, setScenarios] = useState<CucumberScenario[]>([]);
  const [scenariosMeta, setScenariosMeta] = useState<
    CucumberScenariosResponse["meta"] | null
  >(null);
  const [, setScenariosPage] = useState(1);
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [loadingScenarios, setLoadingScenarios] = useState(false);
  // Map of id → full scenario object so selection persists across pages
  const [selectedScenarios, setSelectedScenarios] = useState<
    Map<string, CucumberScenario>
  >(new Map());
  const [breadcrumbsByScenarioId, setBreadcrumbsByScenarioId] = useState<
    Map<string, string[]>
  >(new Map());
  const [skipActionKey, setSkipActionKey] = useState<string | null>(null);

  // Review step
  const [testSuiteId, setTestSuiteId] = useState<number | "">("");
  const [testSuites, setTestSuites] = useState<TestSuite[]>([]);
  const [destinationMode, setDestinationMode] =
    useState<DestinationMode>("mirror-cucumber");
  const [destinationFolderPath, setDestinationFolderPath] = useState("");
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState("");

  // Sync folder structure section
  const [syncCucumberProjectId, setSyncCucumberProjectId] = useState("");
  const [syncSourceFolderId, setSyncSourceFolderId] = useState("");
  const [syncTestSuiteId, setSyncTestSuiteId] = useState<number | "">("");
  const [syncDestinationParentFolderId, setSyncDestinationParentFolderId] =
    useState<number | "">("");
  const [syncDestinationNewFolderName, setSyncDestinationNewFolderName] =
    useState("");
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState("");
  const [syncResult, setSyncResult] = useState<{
    foldersCreated: number;
    foldersReused: number;
  } | null>(null);
  const [syncTestSuites, setSyncTestSuites] = useState<TestSuite[]>([]);
  const [syncTsaurusFolders, setSyncTsaurusFolders] = useState<FlatFolder[]>(
    [],
  );

  // Done step
  const [importResult, setImportResult] = useState<CucumberImportResult | null>(
    null,
  );
  const restoredFromUrl = useRef(false);
  const currentFolderIdForPagination =
    breadcrumbs.length > 0 ? breadcrumbs[breadcrumbs.length - 1].id : undefined;

  // Load test suites for review step
  useEffect(() => {
    if (step === "review") {
      if (testSuites.length === 0) {
        testSuitesApi
          .list(projectId)
          .then((res) => {
            setTestSuites(res.data);
          })
          .catch(() => {
            setError("Failed to load test suites");
          });
      }
    }
  }, [step, projectId, testSuites.length]);

  // Debounce search input (400 ms)
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchTerm), 400);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  // Reload scenarios whenever the debounced search term changes (only while browsing)
  useEffect(() => {
    if (step !== "browse") return;
    loadScenarios(currentFolderIdForPagination, 1, debouncedSearch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  useEffect(() => {
    const query = new URLSearchParams();
    query.set("step", step);
    if (cucumberProjectId.trim())
      query.set("cucumberProjectId", cucumberProjectId.trim());
    if (startFolderId.trim()) query.set("startFolderId", startFolderId.trim());
    if (currentFolderIdForPagination)
      query.set("folderId", currentFolderIdForPagination);
    if (searchTerm.trim()) query.set("search", searchTerm.trim());
    if (importMode) query.set("importMode", importMode);
    if (testSuiteId) query.set("testSuiteId", String(testSuiteId));
    if (destinationMode !== "mirror-cucumber")
      query.set("destinationMode", destinationMode);
    if (destinationFolderPath.trim())
      query.set("destinationFolderPath", destinationFolderPath.trim());

    const nextUrl = query.toString()
      ? `/projects/${projectId}/cucumber-import?${query.toString()}`
      : `/projects/${projectId}/cucumber-import`;

    router.replace(nextUrl, { scroll: false });
  }, [
    cucumberProjectId,
    currentFolderIdForPagination,
    destinationFolderPath,
    destinationMode,
    importMode,
    projectId,
    router,
    searchTerm,
    startFolderId,
    step,
    testSuiteId,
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
    setBreadcrumbsByScenarioId((prev) => {
      const next = new Map(prev);
      for (const scenario of scenarios) {
        if (!isScenarioSelectable(scenario)) {
          next.delete(scenario.id);
        }
      }
      return next;
    });
  }, [scenarios]);

  const loadScenarios = useCallback(
    async (folderId: string | undefined, page: number, search = "") => {
      setLoadingScenarios(true);
      try {
        const sRes = await cucumberImportApi.listScenarios(
          projectId,
          cucumberProjectId,
          {
            folderId,
            page,
            search: search || undefined,
          },
        );
        setScenarios(sRes.data);
        setScenariosMeta(sRes.meta);
        setScenariosPage(page);
      } catch (e: any) {
        setError(e?.message ?? "Failed to load scenarios");
      } finally {
        setLoadingScenarios(false);
      }
    },
    [cucumberProjectId, projectId],
  );

  const loadFoldersAndScenarios = useCallback(
    async (folderId?: string, search = "") => {
      setLoadingFolders(true);
      setLoadingScenarios(true);
      setError("");
      try {
        const [fRes, sRes] = await Promise.all([
          cucumberImportApi.listFolders(projectId, cucumberProjectId, folderId),
          cucumberImportApi.listScenarios(projectId, cucumberProjectId, {
            folderId,
            page: 1,
            search: search || undefined,
          }),
        ]);
        // Build root-level tree nodes
        setFolderTree(
          fRes.data.map((f) => ({
            folder: f,
            pathFromRoot: [f],
            children: null,
            loading: false,
          })),
        );
        setScenarios(sRes.data);
        setScenariosMeta(sRes.meta);
        setScenariosPage(1);
      } catch (e: any) {
        setError(e?.message ?? "Failed to load from Cucumber Studio");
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

    const stepParam = searchParams.get("step");
    const cucumberProjectIdParam = searchParams.get("cucumberProjectId");
    const startFolderIdParam = searchParams.get("startFolderId");
    const currentFolderIdParam = searchParams.get("folderId");
    const searchParam = searchParams.get("search");
    const importModeParam = searchParams.get("importMode");
    const testSuiteIdParam = searchParams.get("testSuiteId");
    const destinationModeParam = searchParams.get("destinationMode");
    const destinationFolderPathParam = searchParams.get("destinationFolderPath");

    if (cucumberProjectIdParam) setCucumberProjectId(cucumberProjectIdParam);
    if (startFolderIdParam) setStartFolderId(startFolderIdParam);
    if (searchParam) {
      setSearchTerm(searchParam);
      setDebouncedSearch(searchParam);
    }
    const VALID_MODES: CucumberImportMode[] = [
      "selected-scenarios",
      "whole-folder-tree",
    ];
    if (
      importModeParam &&
      VALID_MODES.includes(importModeParam as CucumberImportMode)
    ) {
      setImportMode(importModeParam as CucumberImportMode);
    }
    if (testSuiteIdParam) {
      const parsed = Number(testSuiteIdParam);
      if (!Number.isNaN(parsed) && parsed > 0) {
        setTestSuiteId(parsed);
      }
    }
    if (destinationModeParam === "new-folder") {
      setDestinationMode("new-folder");
    }
    if (destinationFolderPathParam)
      setDestinationFolderPath(destinationFolderPathParam);

    if (stepParam === "browse" || stepParam === "review") {
      if (!cucumberProjectIdParam) return;

      const folderId = currentFolderIdParam ?? startFolderIdParam ?? undefined;
      if (folderId) {
        setBreadcrumbs([
          { id: folderId, name: `Folder ${folderId}`, parentId: null },
        ]);
      }

      if (
        stepParam === "review" &&
        selectedScenarios.size === 0 &&
        importModeParam !== "whole-folder-tree"
      ) {
        setStep("browse");
      } else {
        setStep(stepParam);
      }
      loadFoldersAndScenarios(folderId, searchParam ?? "");
    }
  }, [loadFoldersAndScenarios, searchParams]);

  async function handleBrowse() {
    if (!cucumberProjectId.trim()) {
      setError("Cucumber Studio project ID is required");
      return;
    }
    setConfiguring(true);
    setError("");
    setSelectedScenarios(new Map());
    setBreadcrumbsByScenarioId(new Map());
    try {
      const folderId = startFolderId.trim() || undefined;
      const [fRes, sRes] = await Promise.all([
        cucumberImportApi.listFolders(
          projectId,
          cucumberProjectId.trim(),
          folderId,
        ),
        cucumberImportApi.listScenarios(projectId, cucumberProjectId.trim(), {
          folderId,
          page: 1,
        }),
      ]);
      setFolderTree(
        fRes.data.map((f) => ({
          folder: f,
          pathFromRoot: [f],
          children: null,
          loading: false,
        })),
      );
      setScenarios(sRes.data);
      setScenariosMeta(sRes.meta);
      setScenariosPage(1);
      setSelectedFolderId(undefined);
      setExpandedFolderIds(new Set());
      if (folderId) {
        setBreadcrumbs([
          { id: folderId, name: `Folder ${folderId}`, parentId: null },
        ]);
      } else {
        setBreadcrumbs([]);
      }
      setStep("browse");
    } catch (e: any) {
      setError(e?.message ?? "Failed to connect to Cucumber Studio");
    } finally {
      setConfiguring(false);
    }
  }

  async function handleTreeNodeExpand(node: FolderTreeNode) {
    const alreadyExpanded = expandedFolderIds.has(node.folder.id);

    if (alreadyExpanded) {
      setExpandedFolderIds((prev) => {
        const next = new Set(prev);
        next.delete(node.folder.id);
        return next;
      });
      return;
    }

    // Expand — load children if not yet fetched
    if (node.children === null) {
      setFolderTree((prev) =>
        updateNodeInTree(prev, node.folder.id, (n) => ({
          ...n,
          loading: true,
        })),
      );
      try {
        const fRes = await cucumberImportApi.listFolders(
          projectId,
          cucumberProjectId,
          node.folder.id,
        );
        const children: FolderTreeNode[] = fRes.data.map((f) => ({
          folder: f,
          pathFromRoot: [...node.pathFromRoot, f],
          children: null,
          loading: false,
        }));
        setFolderTree((prev) =>
          updateNodeInTree(prev, node.folder.id, (n) => ({
            ...n,
            children,
            loading: false,
          })),
        );
      } catch {
        setFolderTree((prev) =>
          updateNodeInTree(prev, node.folder.id, (n) => ({
            ...n,
            loading: false,
          })),
        );
      }
    }

    setExpandedFolderIds((prev) => {
      const next = new Set(prev);
      next.add(node.folder.id);
      return next;
    });
  }

  function handleTreeNodeSelect(node: FolderTreeNode) {
    setSelectedFolderId(node.folder.id);
    setBreadcrumbs(node.pathFromRoot);
    loadScenarios(node.folder.id, 1, debouncedSearch);
  }

  function handleTreeRootSelect() {
    setSelectedFolderId(undefined);
    setBreadcrumbs([]);
    loadScenarios(undefined, 1, debouncedSearch);
  }

  function toggleScenario(scenario: CucumberScenario) {
    if (!isScenarioSelectable(scenario)) return;
    setSelectedScenarios((prev) => {
      const next = new Map(prev);
      if (next.has(scenario.id)) {
        next.delete(scenario.id);
      } else {
        next.set(scenario.id, scenario);
      }
      return next;
    });
    setBreadcrumbsByScenarioId((prev) => {
      const next = new Map(prev);
      if (next.has(scenario.id)) {
        next.delete(scenario.id);
      } else {
        next.set(
          scenario.id,
          breadcrumbs.map((b) => b.name),
        );
      }
      return next;
    });
  }

  function toggleAllOnPage() {
    const allOnPage = scenarios.filter(isScenarioSelectable);
    if (allOnPage.length === 0) return;
    const allSelected = allOnPage.every((s) => selectedScenarios.has(s.id));
    const path = breadcrumbs.map((b) => b.name);
    setSelectedScenarios((prev) => {
      const next = new Map(prev);
      if (allSelected) {
        allOnPage.forEach((s) => next.delete(s.id));
      } else {
        allOnPage.forEach((s) => next.set(s.id, s));
      }
      return next;
    });
    setBreadcrumbsByScenarioId((prev) => {
      const next = new Map(prev);
      if (allSelected) {
        allOnPage.forEach((s) => next.delete(s.id));
      } else {
        allOnPage.forEach((s) => next.set(s.id, path));
      }
      return next;
    });
  }

  async function handleSkipToggle(
    entityType: "folder" | "scenario",
    item: CucumberFolder | CucumberScenario,
  ) {
    if (!cucumberProjectId.trim()) return;

    const key = `${entityType}:${item.id}`;
    setSkipActionKey(key);
    setError("");

    try {
      const migration = item.migration;
      const isDirectSkip =
        migration?.status === "skipped" && migration.skipMode !== "inherited";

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
        if (entityType === "scenario") {
          setSelectedScenarios((prev) => {
            const next = new Map(prev);
            next.delete(item.id);
            return next;
          });
          setBreadcrumbsByScenarioId((prev) => {
            const next = new Map(prev);
            next.delete(item.id);
            return next;
          });
        }
      }

      await loadFoldersAndScenarios(
        currentFolderIdForPagination,
        debouncedSearch,
      );
    } catch (e: any) {
      setError(e?.message ?? "Failed to update skip state");
    } finally {
      setSkipActionKey(null);
    }
  }

  async function handleImport() {
    if (!testSuiteId) {
      setImportError("Please select a test suite");
      return;
    }
    if (
      destinationMode === "new-folder" &&
      !destinationFolderPath.trim()
    ) {
      setImportError("Please enter a folder path");
      return;
    }
    setImporting(true);
    setImportError("");
    try {
      const payload = {
        cucumberProjectId: cucumberProjectId.trim(),
        importMode,
        testSuiteId: Number(testSuiteId),
        destinationParentFolderId: null,
        destinationNewFolderName:
          destinationMode === "new-folder"
            ? destinationFolderPath.trim() || null
            : null,
        sourceFolderId:
          importMode === "whole-folder-tree"
            ? currentFolderIdForPagination
            : undefined,
        scenarios: Array.from(selectedScenarios.values()),
        scenarioFolderPaths: buildScenarioFolderPaths(
          selectedScenarios,
          breadcrumbsByScenarioId,
          destinationMode === "new-folder"
            ? computeCommonAnchorPath(breadcrumbsByScenarioId)
            : [],
        ),
      };
      const res = await cucumberImportApi.importScenarios(projectId, payload);
      setImportResult(res.data);
      setStep("done");
      router.refresh();
    } catch (e: any) {
      setImportError(e?.message ?? "Import failed");
    } finally {
      setImporting(false);
    }
  }

  async function handleSync() {
    if (!syncCucumberProjectId.trim()) {
      setSyncError("Cucumber Studio project ID is required");
      return;
    }
    if (!syncTestSuiteId) {
      setSyncError("Please select a test suite");
      return;
    }
    setSyncing(true);
    setSyncError("");
    setSyncResult(null);
    try {
      const res = await cucumberImportApi.syncFolders(projectId, {
        cucumberProjectId: syncCucumberProjectId.trim(),
        testSuiteId: Number(syncTestSuiteId),
        sourceFolderId: syncSourceFolderId.trim() || undefined,
        destinationParentFolderId: syncDestinationParentFolderId || null,
        destinationNewFolderName: syncDestinationNewFolderName.trim() || null,
      });
      setSyncResult({
        foldersCreated: res.data.foldersCreated,
        foldersReused: res.data.foldersReused,
      });
      router.refresh();
    } catch (e: any) {
      setSyncError(e?.message ?? "Sync failed");
    } finally {
      setSyncing(false);
    }
  }

  function resetToStart() {
    setStep("configure");
    setCucumberProjectId("");
    setStartFolderId("");
    setBreadcrumbs([]);
    setFolderTree([]);
    setExpandedFolderIds(new Set());
    setSelectedFolderId(undefined);
    setScenarios([]);
    setScenariosMeta(null);
    setScenariosPage(1);
    setSearchTerm("");
    setDebouncedSearch("");
    setSelectedScenarios(new Map());
    setBreadcrumbsByScenarioId(new Map());
    setImportResult(null);
    setError("");
    setImportError("");
    setSkipActionKey(null);
    setImportMode("selected-scenarios");
    setTestSuiteId("");
    setTestSuites([]);
    setDestinationMode("mirror-cucumber");
    setDestinationFolderPath("");
    setExpandedIds(new Set());
  }

  // Parse destination folder path for preview
  const destinationPathSegments = destinationFolderPath
    .split("/")
    .map((s) => s.trim())
    .filter(Boolean);

  return (
    <div className="p-6 max-w-6xl mx-auto flex flex-col gap-4">
      {/* Temporary feature banner */}
      <div className="rounded-lg border border-[var(--hairline)] bg-[var(--canvas-soft)] px-4 py-3 text-[var(--body-sm)] text-[var(--muted)]">
        <strong>Temporary feature</strong> — this import tool will be removed
        once the migration is complete.
      </div>

      <div className="flex items-center justify-between">
        <h1 className="text-[var(--title-md)] font-semibold text-[var(--ink)] flex items-center gap-2">
          <svg
            width="22"
            height="22"
            viewBox="0 0 100 100"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            {/* outer body */}
            <circle
              cx="50"
              cy="50"
              r="46"
              fill="#b5d98a"
              stroke="#4a7c2f"
              strokeWidth="7"
            />
            {/* inner flesh segments */}
            <path
              d="M50 50 L50 14"
              stroke="#4a7c2f"
              strokeWidth="5"
              strokeLinecap="round"
            />
            <path
              d="M50 50 L18 68"
              stroke="#4a7c2f"
              strokeWidth="5"
              strokeLinecap="round"
            />
            <path
              d="M50 50 L82 68"
              stroke="#4a7c2f"
              strokeWidth="5"
              strokeLinecap="round"
            />
            {/* segment fills */}
            <path
              d="M50 50 L50 14 A36 36 0 0 1 82 68 Z"
              fill="#78b833"
              opacity="0.6"
            />
            <path
              d="M50 50 L82 68 A36 36 0 0 1 18 68 Z"
              fill="#78b833"
              opacity="0.6"
            />
            <path
              d="M50 50 L18 68 A36 36 0 0 1 50 14 Z"
              fill="#78b833"
              opacity="0.6"
            />
            {/* seeds */}
            <ellipse
              cx="50"
              cy="30"
              rx="4"
              ry="6"
              fill="white"
              transform="rotate(0 50 30)"
            />
            <ellipse
              cx="30"
              cy="64"
              rx="4"
              ry="6"
              fill="white"
              transform="rotate(60 30 64)"
            />
            <ellipse
              cx="70"
              cy="64"
              rx="4"
              ry="6"
              fill="white"
              transform="rotate(-60 70 64)"
            />
          </svg>
          Import from Cucumber Studio
        </h1>
        {step !== "configure" && (
          <Button variant="ghost" size="sm" onClick={resetToStart}>
            Start over
          </Button>
        )}
      </div>

      {/* Step indicator */}
      <div className="flex items-center gap-2 text-[var(--body-sm)] text-[var(--muted)]">
        {(["configure", "browse", "review", "done"] as Step[]).map((s, i) => (
          <span
            key={s}
            className={`capitalize ${step === s ? "font-semibold text-[var(--primary)]" : ""}`}
          >
            {i + 1}. {s}
            {i < 3 && <span className="ml-2 text-[var(--hairline)]">›</span>}
          </span>
        ))}
      </div>

      {/* ── Sync Folder Structure ── */}
      {step === "configure" && (
        <div className="bg-[var(--surface-card)] rounded-xl border border-[var(--hairline)] p-6 flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="text-[var(--title-sm)] font-semibold text-[var(--ink)]">
              Sync Folder Structure
            </h2>
            <p className="text-[var(--body-sm)] text-[var(--muted-soft)]">
              Mirror the Cucumber Studio folder hierarchy into a Testsaurus
              folder — no test cases are imported.
            </p>
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="syncCucumberProjectId"
              className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]"
            >
              Cucumber Studio Project ID{" "}
              <span className="text-[var(--semantic-error)]">*</span>
            </label>
            <input
              id="syncCucumberProjectId"
              type="text"
              value={syncCucumberProjectId}
              onChange={(e) => setSyncCucumberProjectId(e.target.value)}
              placeholder="e.g. 33813"
              className="w-full max-w-xs rounded-lg border border-[var(--hairline)] bg-[var(--surface-card)] px-3 py-2 text-[var(--body-sm)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="syncSourceFolderId"
              className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]"
            >
              Source Folder ID{" "}
              <span className="text-[var(--muted-soft)] font-normal">
                (optional — leave blank to sync from root)
              </span>
            </label>
            <input
              id="syncSourceFolderId"
              type="text"
              value={syncSourceFolderId}
              onChange={(e) => setSyncSourceFolderId(e.target.value)}
              placeholder="e.g. 462047"
              className="w-full max-w-xs rounded-lg border border-[var(--hairline)] bg-[var(--surface-card)] px-3 py-2 text-[var(--body-sm)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="syncTestSuiteId"
              className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]"
            >
              Test suite <span className="text-[var(--semantic-error)]">*</span>
            </label>
            <select
              id="syncTestSuiteId"
              value={syncTestSuiteId}
              onFocus={() => {
                if (syncTestSuites.length === 0) {
                  testSuitesApi
                    .list(projectId)
                    .then((res) => setSyncTestSuites(res.data))
                    .catch(() => {});
                }
              }}
              onChange={(e) =>
                setSyncTestSuiteId(
                  e.target.value ? Number(e.target.value) : "",
                )
              }
              className="w-full max-w-xs rounded-lg border border-[var(--hairline)] bg-[var(--surface-card)] px-3 py-2 text-[var(--body-sm)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
            >
              <option value="">Select a test suite</option>
              {syncTestSuites.map((suite) => (
                <option key={suite.id} value={suite.id}>
                  {suite.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="syncDestinationParentFolderId"
              className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]"
            >
              Destination parent folder{" "}
              <span className="text-[var(--muted-soft)] font-normal">
                (optional)
              </span>
            </label>
            <select
              id="syncDestinationParentFolderId"
              value={syncDestinationParentFolderId}
              onFocus={() => {
                if (syncTsaurusFolders.length === 0) {
                  foldersApi
                    .getTree(projectId)
                    .then((res) =>
                      setSyncTsaurusFolders(flattenFolders(res.data)),
                    )
                    .catch(() => {});
                }
              }}
              onChange={(e) =>
                setSyncDestinationParentFolderId(
                  e.target.value ? Number(e.target.value) : "",
                )
              }
              className="w-full max-w-xs rounded-lg border border-[var(--hairline)] bg-[var(--surface-card)] px-3 py-2 text-[var(--body-sm)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
            >
              <option value="">Root</option>
              {syncTsaurusFolders.map((f) => (
                <option key={f.id} value={f.id}>
                  {" ".repeat(f.depth * 2)}
                  {f.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="syncDestinationNewFolderName"
              className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]"
            >
              New folder name{" "}
              <span className="text-[var(--muted-soft)] font-normal">
                (optional)
              </span>
            </label>
            <input
              id="syncDestinationNewFolderName"
              type="text"
              value={syncDestinationNewFolderName}
              onChange={(e) => setSyncDestinationNewFolderName(e.target.value)}
              placeholder="e.g. Cucumber Folders"
              className="w-full max-w-xs rounded-lg border border-[var(--hairline)] bg-[var(--surface-card)] px-3 py-2 text-[var(--body-sm)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
            />
          </div>

          {syncError && (
            <p className="text-[var(--body-sm)] text-[var(--semantic-error)]">
              {syncError}
            </p>
          )}

          {syncResult && (
            <p className="text-[var(--body-sm)] text-[var(--semantic-success)]">
              Done — {syncResult.foldersCreated} folder
              {syncResult.foldersCreated !== 1 ? "s" : ""} created,{" "}
              {syncResult.foldersReused} reused
            </p>
          )}

          <div>
            <Button variant="cta" onClick={handleSync} disabled={syncing}>
              {syncing ? (
                <>
                  <Spinner className="w-4 h-4 mr-2" /> Syncing…
                </>
              ) : (
                "Sync Folders"
              )}
            </Button>
          </div>
        </div>
      )}

      {/* ── Step 1: Configure ── */}
      {step === "configure" && (
        <div className="bg-[var(--surface-card)] rounded-xl border border-[var(--hairline)] p-6 flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="cucumberProjectId"
              className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]"
            >
              Cucumber Studio Project ID{" "}
              <span className="text-[var(--semantic-error)]">*</span>
            </label>
            <input
              id="cucumberProjectId"
              type="text"
              value={cucumberProjectId}
              onChange={(e) => setCucumberProjectId(e.target.value)}
              placeholder="e.g. 33813"
              className="w-full max-w-xs rounded-lg border border-[var(--hairline)] bg-[var(--surface-card)] px-3 py-2 text-[var(--body-sm)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label
              htmlFor="startFolderId"
              className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]"
            >
              Start from Folder ID{" "}
              <span className="text-[var(--muted-soft)] font-normal">
                (optional — leave blank to start from root)
              </span>
            </label>
            <input
              id="startFolderId"
              type="text"
              value={startFolderId}
              onChange={(e) => setStartFolderId(e.target.value)}
              placeholder="e.g. 462047"
              className="w-full max-w-xs rounded-lg border border-[var(--hairline)] bg-[var(--surface-card)] px-3 py-2 text-[var(--body-sm)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
            />
          </div>

          {error && (
            <p className="text-[var(--body-sm)] text-[var(--semantic-error)]">
              {error}
            </p>
          )}
          <div>
            <Button variant="cta" onClick={handleBrowse} disabled={configuring}>
              {configuring ? (
                <>
                  <Spinner className="w-4 h-4 mr-2" /> Loading…
                </>
              ) : (
                "Browse"
              )}
            </Button>
          </div>
        </div>
      )}

      {/* ── Step 2: Browse ── */}
      {step === "browse" && (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Folder tree panel */}
            <div className="bg-[var(--surface-card)] rounded-xl border border-[var(--hairline)] p-3 flex flex-col gap-1">
              <p className="text-[var(--caption)] font-semibold text-[var(--muted)] px-2 pb-1">
                Folders
              </p>

              {/* Root entry */}
              <div
                className={`flex items-center gap-1.5 px-2 py-1.5 rounded-md text-[var(--body-sm)] cursor-pointer transition-colors ${
                  selectedFolderId === undefined
                    ? "bg-[var(--primary)]/10"
                    : "hover:bg-[var(--canvas-soft)]"
                }`}
                onClick={handleTreeRootSelect}
              >
                <FolderIcon
                  className={`w-3.5 h-3.5 shrink-0 ${selectedFolderId === undefined ? "text-[var(--primary)]" : "text-[var(--muted)]"}`}
                />
                <span
                  className={`text-[var(--body-sm)] ${selectedFolderId === undefined ? "font-medium text-[var(--primary)]" : "text-[var(--ink)]"}`}
                >
                  Root
                </span>
              </div>

              {loadingFolders ? (
                <div className="flex justify-center py-4">
                  <Spinner />
                </div>
              ) : folderTree.length === 0 ? (
                <p className="text-[var(--body-sm)] text-[var(--muted-soft)] italic px-2 py-1">
                  No folders
                </p>
              ) : (
                <div className="overflow-y-auto max-h-96">
                  {folderTree.map((node) => (
                    <FolderTreeItem
                      key={node.folder.id}
                      node={node}
                      expandedFolderIds={expandedFolderIds}
                      selectedFolderId={selectedFolderId}
                      onExpand={handleTreeNodeExpand}
                      onSelect={handleTreeNodeSelect}
                      onSkip={(folder) => handleSkipToggle("folder", folder)}
                      skipActionKey={skipActionKey}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Scenarios panel */}
            <div className="md:col-span-2 bg-[var(--surface-card)] rounded-xl border border-[var(--hairline)] flex flex-col">
              <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--hairline-soft)]">
                <p className="text-[var(--caption)] font-semibold text-[var(--muted)]">
                  Scenarios{scenariosMeta ? ` (${scenariosMeta.total})` : ""}
                  {breadcrumbs.length > 0 && (
                    <span className="ml-2 font-normal text-[var(--muted-soft)]">
                      in {breadcrumbs.map((b) => b.name).join(" / ")}
                    </span>
                  )}
                </p>
                {importMode === "selected-scenarios" &&
                  scenarios.some(isScenarioSelectable) && (
                    <Button
                      onClick={toggleAllOnPage}
                      variant="link"
                      size="xs"
                      className="h-auto p-0 text-[var(--primary)]"
                    >
                      {scenarios
                        .filter(isScenarioSelectable)
                        .every((s) => selectedScenarios.has(s.id))
                        ? "Deselect page"
                        : "Select page"}
                    </Button>
                  )}
              </div>

              {/* Search bar */}
              <div className="px-3 py-2 border-b border-[var(--hairline-soft)]">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--muted)]" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Search by name, tag, or folder…"
                    className="w-full pl-7 pr-7 py-1.5 text-[var(--caption)] rounded-md border border-[var(--hairline)] bg-[var(--surface-card)] text-[var(--body)] placeholder-[var(--muted-soft)] focus:outline-none focus:ring-1 focus:ring-[var(--primary)]"
                  />
                  {searchTerm && (
                    <Button
                      onClick={() => setSearchTerm("")}
                      variant="ghost"
                      size="icon-xs"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-[var(--ink)]"
                    >
                      <X className="size-3.5" />
                    </Button>
                  )}
                </div>
                {debouncedSearch && (
                  <p className="mt-1 text-[var(--caption)] text-[var(--muted-soft)]">
                    Searching
                    {currentFolderIdForPagination
                      ? " in this folder and subfolders"
                      : " across entire project"}
                  </p>
                )}
              </div>

              <div className="flex-1 overflow-y-auto max-h-96 divide-y divide-[var(--hairline-soft)]">
                {loadingScenarios ? (
                  <div className="flex justify-center py-8">
                    <Spinner />
                  </div>
                ) : scenarios.length === 0 ? (
                  <p className="text-[var(--body-sm)] text-[var(--muted-soft)] italic px-4 py-6">
                    No scenarios in this folder
                  </p>
                ) : (
                  scenarios.map((s) => (
                    <label
                      key={s.id}
                      className={`flex items-start gap-3 px-4 py-3 transition-colors ${isScenarioSelectable(s) && importMode === "selected-scenarios" ? "cursor-pointer hover:bg-[var(--canvas-soft)]" : "opacity-80"}`}
                    >
                      {importMode === "selected-scenarios" && (
                        <input
                          type="checkbox"
                          checked={selectedScenarios.has(s.id)}
                          onChange={() => toggleScenario(s)}
                          disabled={!isScenarioSelectable(s)}
                          className="mt-0.5 h-4 w-4 rounded border-[var(--hairline)] text-[var(--primary)] focus:ring-[var(--primary)]"
                        />
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-[var(--body-sm)] font-medium text-[var(--ink)] truncate">
                          {s.name}
                        </p>
                        {s.folderName && (
                          <p className="text-[var(--caption)] text-[var(--muted-soft)] truncate">
                            {s.folderName}
                          </p>
                        )}
                        {s.tags.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {s.tags.map((t) => (
                              <span
                                key={t.id}
                                className="text-[var(--caption)] text-[var(--muted)] bg-[var(--canvas-soft)] px-1.5 py-0.5 rounded"
                              >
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
                          disabled={
                            !canToggleSkip(s.migration, "scenario") ||
                            skipActionKey === `scenario:${s.id}`
                          }
                          onClick={(e) => {
                            e.preventDefault();
                            handleSkipToggle("scenario", s);
                          }}
                          className="text-[var(--caption)] text-[var(--muted)] hover:text-[var(--body)] disabled:opacity-40"
                        >
                          {s.migration?.status === "skipped" &&
                          s.migration.skipMode !== "inherited"
                            ? "Unskip"
                            : "Skip"}
                        </button>
                      </div>
                    </label>
                  ))
                )}
              </div>

              {/* Pagination */}
              {scenariosMeta && scenariosMeta.pages > 1 && (
                <div className="flex items-center justify-between px-4 py-2 border-t border-[var(--hairline-soft)] bg-[var(--canvas-soft)]">
                  <span className="text-[var(--caption)] text-[var(--muted-soft)]">
                    Page {scenariosMeta.page} of {scenariosMeta.pages}
                  </span>
                  <div className="flex items-center gap-1">
                    <Button
                      disabled={scenariosMeta.page <= 1 || loadingScenarios}
                      onClick={() =>
                        loadScenarios(
                          currentFolderIdForPagination,
                          scenariosMeta.page - 1,
                          debouncedSearch,
                        )
                      }
                      variant="outline"
                      size="xs"
                    >
                      <ChevronLeft className="size-3" />
                      Prev
                    </Button>
                    <Button
                      disabled={
                        scenariosMeta.page >= scenariosMeta.pages ||
                        loadingScenarios
                      }
                      onClick={() =>
                        loadScenarios(
                          currentFolderIdForPagination,
                          scenariosMeta.page + 1,
                          debouncedSearch,
                        )
                      }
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

          {error && (
            <p className="text-[var(--body-sm)] text-[var(--semantic-error)]">
              {error}
            </p>
          )}

          <div className="flex items-center gap-3">
            {importMode === "selected-scenarios" ? (
              <>
                <Button
                  onClick={() => setStep("review")}
                  disabled={selectedScenarios.size === 0}
                >
                  Review selected ({selectedScenarios.size})
                </Button>
                <span className="text-[var(--body-sm)] text-[var(--muted-soft)]">
                  {selectedScenarios.size} scenario
                  {selectedScenarios.size !== 1 ? "s" : ""} selected across all
                  pages
                </span>
              </>
            ) : (
              <>
                <Button onClick={() => setStep("review")}>Review import</Button>
                <span className="text-[var(--body-sm)] text-[var(--muted-soft)]">
                  All scenarios in the current folder subtree will be imported
                </span>
              </>
            )}
          </div>
        </div>
      )}

      {/* ── Step 3: Review ── */}
      {step === "review" && (
        <div className="flex flex-col gap-4">
          {/* Selected scenarios list - only for selected-scenarios mode */}
          {importMode === "selected-scenarios" && (
            <div className="bg-[var(--surface-card)] rounded-xl border border-[var(--hairline)] flex flex-col">
              <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--hairline-soft)]">
                <p className="text-[var(--body-sm)] font-semibold text-[var(--body)]">
                  {selectedScenarios.size} scenario
                  {selectedScenarios.size !== 1 ? "s" : ""} selected for import
                </p>
                <Button
                  onClick={() => {
                    setSelectedScenarios(new Map());
                    setBreadcrumbsByScenarioId(new Map());
                  }}
                  variant="link"
                  size="xs"
                  className="h-auto p-0 text-[var(--primary)]"
                >
                  Deselect all
                </Button>
              </div>
              <div className="overflow-y-auto max-h-[600px] divide-y divide-[var(--hairline-soft)]">
                {Array.from(selectedScenarios.values()).map((s) => {
                  const id = s.id;
                  const expanded = expandedIds.has(id);
                  const importedMetadata = [
                    { key: "cucumberStudioId", value: s.id },
                    {
                      key: "cucumberStudioProjectId",
                      value: cucumberProjectId,
                    },
                    ...(s.folderName
                      ? [{ key: "cucumberStudioFolder", value: s.folderName }]
                      : []),
                    ...s.tags.map((t) => ({
                      key: `cucumber_tag_${t.key}`,
                      value: t.value,
                    })),
                  ];
                  return (
                    <div key={id}>
                      {/* Row header */}
                      <div className="flex items-start gap-3 px-4 py-3">
                        <input
                          type="checkbox"
                          checked
                          onChange={() => toggleScenario(s)}
                          className="mt-1 h-4 w-4 rounded border-[var(--hairline)] text-[var(--primary)] focus:ring-[var(--primary)] shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <p className="text-[var(--body-sm)] font-medium text-[var(--ink)]">
                            {s.name}
                          </p>
                          {s.folderName && (
                            <p className="text-[var(--caption)] text-[var(--muted-soft)]">
                              {s.folderName}
                            </p>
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
                            className="h-auto whitespace-nowrap p-0 text-[var(--primary)]"
                          >
                            {expanded ? "Hide detail" : "View detail"}
                          </Button>
                        </div>
                      </div>

                      {/* Expanded detail */}
                      {expanded && (
                        <div className="mx-4 mb-3 rounded-lg border border-[var(--hairline)] bg-[var(--canvas-soft)] text-[var(--body-sm)] divide-y divide-[var(--hairline)]">
                          {/* Steps / Gherkin */}
                          <div className="p-3 flex flex-col gap-1">
                            <p className="text-[var(--caption)] font-semibold text-[var(--muted)] mb-1">
                              Steps
                            </p>
                            {s.content ? (
                              <pre className="text-[var(--caption)] font-mono text-[var(--body)] whitespace-pre-wrap leading-5">
                                {s.content}
                              </pre>
                            ) : (
                              <p className="text-[var(--caption)] text-[var(--muted-soft)] italic">
                                No steps
                              </p>
                            )}
                          </div>

                          {/* Tags from Cucumber Studio */}
                          <div className="p-3 flex flex-col gap-1">
                            <p className="text-[var(--caption)] font-semibold text-[var(--muted)] mb-1">
                              Cucumber Tags
                            </p>
                            {s.tags.length > 0 ? (
                              <div className="flex flex-wrap gap-1.5">
                                {s.tags.map((t) => (
                                  <span
                                    key={t.id}
                                    className="inline-flex items-center gap-1 text-[var(--caption)] bg-[var(--surface-card)] border border-[var(--hairline)] text-[var(--muted)] px-2 py-0.5 rounded-full"
                                  >
                                    <span className="text-[var(--muted-soft)]">
                                      {t.key}:
                                    </span>
                                    <span className="font-medium">
                                      {t.value}
                                    </span>
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <p className="text-[var(--caption)] text-[var(--muted-soft)] italic">
                                No tags
                              </p>
                            )}
                          </div>

                          {/* Metadata that will be stored on import */}
                          <div className="p-3 flex flex-col gap-1">
                            <p className="text-[var(--caption)] font-semibold text-[var(--muted)] mb-1">
                              Metadata on import
                            </p>
                            <div className="grid grid-cols-1 gap-0.5">
                              {importedMetadata.map((m) => (
                                <div
                                  key={m.key}
                                  className="flex items-baseline gap-2 text-[var(--caption)]"
                                >
                                  <span className="font-mono text-[var(--muted-soft)] shrink-0">
                                    {m.key}
                                  </span>
                                  <span className="text-[var(--muted)]">=</span>
                                  <span className="text-[var(--body)] truncate">
                                    {m.value}
                                  </span>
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
          )}

          {/* Whole-folder-tree source info */}
          {importMode === "whole-folder-tree" && (
            <div className="bg-[var(--surface-card)] rounded-xl border border-[var(--hairline)] p-4 flex flex-col gap-2">
              <p className="text-[var(--body-sm)] font-semibold text-[var(--body)]">
                Source folder
              </p>
              <p className="text-[var(--body-sm)] text-[var(--muted)]">
                {breadcrumbs.length > 0
                  ? breadcrumbs.map((b) => b.name).join(" / ")
                  : "Root"}
              </p>
              <p className="text-[var(--caption)] text-[var(--muted-soft)]">
                All scenarios in this folder subtree will be imported
              </p>
            </div>
          )}

          {/* Test suite selector */}
          <div className="bg-[var(--surface-card)] rounded-xl border border-[var(--hairline)] p-4 flex flex-col gap-3">
            <label
              htmlFor="testSuiteId"
              className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]"
            >
              Test suite <span className="text-[var(--semantic-error)]">*</span>
            </label>
            {testSuites.length === 0 ? (
              <div className="flex items-center gap-2 text-[var(--body-sm)] text-[var(--muted-soft)]">
                <Spinner className="w-4 h-4" /> Loading suites…
              </div>
            ) : (
              <select
                id="testSuiteId"
                value={testSuiteId}
                onChange={(e) =>
                  setTestSuiteId(e.target.value ? Number(e.target.value) : "")
                }
                className="w-full max-w-xs rounded-lg border border-[var(--hairline)] bg-[var(--surface-card)] px-3 py-2 text-[var(--body-sm)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
              >
                <option value="">Select a test suite</option>
                {testSuites.map((suite) => (
                  <option key={suite.id} value={suite.id}>
                    {suite.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Import destination */}
          <div className="bg-[var(--surface-card)] rounded-xl border border-[var(--hairline)] p-4 flex flex-col gap-3">
            <p className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
              Import destination
            </p>

            {/* Radio option A — mirror Cucumber Studio */}
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="radio"
                name="destinationMode"
                value="mirror-cucumber"
                checked={destinationMode === "mirror-cucumber"}
                onChange={() => setDestinationMode("mirror-cucumber")}
                className="mt-0.5 h-4 w-4 text-[var(--primary)] border-[var(--hairline)] focus:ring-[var(--primary)]"
              />
              <div className="flex flex-col gap-0.5">
                <span className="text-[var(--body-sm)] font-medium text-[var(--ink)]">
                  Mirror Cucumber Studio structure
                </span>
                <span className="text-[var(--caption)] text-[var(--muted-soft)]">
                  Recreates the same folder hierarchy as Cucumber Studio
                </span>
              </div>
            </label>

            {/* Radio option B — new folder path */}
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="radio"
                name="destinationMode"
                value="new-folder"
                checked={destinationMode === "new-folder"}
                onChange={() => setDestinationMode("new-folder")}
                className="mt-0.5 h-4 w-4 text-[var(--primary)] border-[var(--hairline)] focus:ring-[var(--primary)]"
              />
              <div className="flex flex-col gap-0.5">
                <span className="text-[var(--body-sm)] font-medium text-[var(--ink)]">
                  New folder
                </span>
                <span className="text-[var(--caption)] text-[var(--muted-soft)]">
                  Create a folder path and nest the imported structure inside it
                </span>
              </div>
            </label>

            {/* Path input — shown when new-folder is selected */}
            {destinationMode === "new-folder" && (
              <div className="ml-7 flex flex-col gap-2">
                <input
                  type="text"
                  value={destinationFolderPath}
                  onChange={(e) => setDestinationFolderPath(e.target.value)}
                  placeholder="e.g. hub/global inbound/normal"
                  className="w-full max-w-sm rounded-lg border border-[var(--hairline)] bg-[var(--surface-card)] px-3 py-2 text-[var(--body-sm)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
                />
                {destinationPathSegments.length > 0 && (
                  <div className="flex items-center gap-1 flex-wrap text-[var(--caption)] text-[var(--muted)]">
                    <FolderIcon className="w-3 h-3 shrink-0" />
                    <span>Root</span>
                    {destinationPathSegments.map((seg, i) => (
                      <span key={i} className="flex items-center gap-1">
                        <ChevronRight className="w-3 h-3 shrink-0" />
                        <span
                          className={
                            i === destinationPathSegments.length - 1
                              ? "font-medium text-[var(--ink)]"
                              : ""
                          }
                        >
                          {seg}
                        </span>
                      </span>
                    ))}
                    <span className="text-[var(--muted-soft)]">
                      (will be created if it doesn&apos;t exist)
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {importError && (
            <p className="text-[var(--body-sm)] text-[var(--semantic-error)]">
              {importError}
            </p>
          )}

          <div className="flex items-center gap-3">
            <Button
              variant="cta"
              onClick={handleImport}
              disabled={
                importing ||
                !testSuiteId ||
                (importMode === "selected-scenarios" &&
                  selectedScenarios.size === 0)
              }
            >
              {importing ? (
                <>
                  <Spinner className="w-4 h-4 mr-2" /> Importing…
                </>
              ) : (
                `Import ${importMode === "selected-scenarios" ? selectedScenarios.size + " test case" + (selectedScenarios.size !== 1 ? "s" : "") : "folder tree"}`
              )}
            </Button>
            <Button variant="secondary" onClick={() => setStep("browse")}>
              Back to browse
            </Button>
          </div>
        </div>
      )}

      {/* ── Step 4: Done ── */}
      {step === "done" && importResult && (
        <div className="bg-[var(--surface-card)] rounded-xl border border-[var(--hairline)] p-6 flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--semantic-success)]/10">
              <CheckCircle2 className="size-5 text-[var(--semantic-success)]" />
            </div>
            <div>
              <p className="font-semibold text-[var(--ink)]">Import complete</p>
              <p className="text-[var(--body-sm)] text-[var(--muted)]">
                {importResult.testCasesImported ?? importResult.imported} test
                cases imported
                {importResult.foldersCreated !== undefined &&
                  `, ${importResult.foldersCreated} folders created`}
                {importResult.foldersReused !== undefined &&
                  `, ${importResult.foldersReused} folders reused`}
                {importResult.skipped > 0 &&
                  `, ${importResult.skipped} skipped`}
                {(importResult.failures?.length ?? 0) > 0 &&
                  `, ${importResult.failures?.length} failed`}
              </p>
            </div>
          </div>

          {(importResult.failures?.length ?? 0) > 0 && (
            <div className="rounded-lg border border-[var(--semantic-error)]/20 bg-[var(--semantic-error)]/10 p-3">
              <p className="text-[var(--body-sm)] font-medium text-[var(--semantic-error)] mb-2">
                Failures
              </p>
              <ul className="text-[var(--body-sm)] text-[var(--semantic-error)] space-y-1">
                {importResult.failures?.map((e, i) => (
                  <li key={e.scenarioId || `failure-${i}`}>
                    <span className="font-mono text-[var(--caption)]">
                      {e.scenarioId || e.destinationSegment}
                    </span>
                    : {e.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex items-center gap-3">
            <Link href={`/projects/${projectId}/test-cases`}>
              <Button variant="cta">Go to test cases</Button>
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
