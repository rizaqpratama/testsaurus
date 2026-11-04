import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { v4 as uuidv4 } from 'uuid';

export interface CurrentUser {
  id: number;
  auth0Sub: string;
  email: string;
  name: string;
  picture?: string;
  isSuperAdmin: boolean;
}

export interface AppTab {
  id: string;
  title: string;
  path: string;
  projectId: number;
  type: 'test-case' | 'folder' | 'page';
}

function isTestCaseTab(tab: Pick<AppTab, 'type' | 'path'>) {
  return tab.type === 'test-case' || /\/test-cases\/\d+$/.test(tab.path);
}

interface SplitViewState {
  open: boolean;
  testCaseId: number | null;
  width: number;
  projectId: number | null;
  refreshVersion: number;
}

interface AppState {
  activeProjectId: number | null;
  activeFolderId: number | null;
  sidebarCollapsed: boolean;
  activeModal: 'create-project' | 'edit-project' | 'create-folder' | 'edit-folder' | 'create-test-suite' | 'edit-test-suite' | 'search' | 'move-item' | 'duplicate-test-case' | 'generate-from-jira' | null;
  modalPayload: unknown;
  projectsVersion: number;
  foldersVersion: number;
  testSuitesVersion: number;
  currentUser: CurrentUser | null;
  userReady: boolean;
  currentProjectScopes: string[];
  /**
   * Whether the server can serve semantic search. `null` until probed.
   * Deliberately absent from `partialize` — a server capability must never be
   * restored stale from localStorage.
   */
  semanticSearchEnabled: boolean | null;
  /**
   * The ⌘K basic filter pills. Persisted, unlike the advanced filters, which
   * reset per dialog open — these carry defaults and are meant to be a standing
   * preference rather than a per-search choice.
   *
   * An empty array means "no filter" for that group, not "match nothing".
   */
  searchFilterPrefs: { status: string[]; priority: string[]; coverage: string[] };
  selectedTestSuiteIds: Record<number, number>;
  /**
   * Which folders the test-case sidebar tree has open, per project.
   *
   * Lives here rather than in the tree nodes so the shape survives the sidebar
   * unmounting — leaving the folder area and coming back used to collapse
   * everything. Deliberately absent from `partialize`: expansion is a working
   * state for the current session, not a preference worth restoring days later.
   */
  expandedFolderIds: Record<number, number[]>;
  tabs: AppTab[];
  activeTabId: string | null;
  splitView: SplitViewState;
  setActiveProject: (id: number | null) => void;
  setActiveFolder: (id: number | null) => void;
  toggleSidebar: () => void;
  openModal: (type: AppState['activeModal'], payload?: unknown) => void;
  closeModal: () => void;
  refreshProjects: () => void;
  refreshFolders: () => void;
  refreshTestSuites: () => void;
  setCurrentUser: (user: CurrentUser | null) => void;
  setCurrentProjectScopes: (scopes: string[]) => void;
  setSemanticSearchEnabled: (enabled: boolean) => void;
  setSearchFilterPrefs: (prefs: AppState['searchFilterPrefs']) => void;
  setSelectedTestSuiteId: (projectId: number, suiteId: number) => void;
  setFolderExpanded: (projectId: number, folderId: number, expanded: boolean) => void;
  /** Additive — used to reveal the ancestors of the folder being viewed. */
  expandFolders: (projectId: number, folderIds: number[]) => void;
  openTab: (tab: Omit<AppTab, 'id'>) => void;
  closeTab: (id: string) => void;
  closeTabsByType: (type: AppTab['type']) => void;
  closeAllTestCaseTabs: () => void;
  setActiveTab: (id: string) => void;
  openSplitView: (testCaseId: number, projectId?: number) => void;
  refreshSplitView: (testCaseIds: number[]) => void;
  closeSplitView: () => void;
  setSplitViewWidth: (width: number) => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      activeProjectId: null,
      activeFolderId: null,
      sidebarCollapsed: false,
      activeModal: null,
      modalPayload: null,
      projectsVersion: 0,
      foldersVersion: 0,
      testSuitesVersion: 0,
      currentUser: null,
      userReady: false,
      currentProjectScopes: [],
      semanticSearchEnabled: null,
      // Critical is included deliberately: it outranks high, and omitting it
      // would hide the most important cases the moment one becomes active.
      searchFilterPrefs: {
        status: ['active'],
        priority: ['critical', 'high', 'medium'],
        coverage: [],
      },
      selectedTestSuiteIds: {},
      expandedFolderIds: {},
      tabs: [],
      activeTabId: null,
      splitView: { open: false, testCaseId: null, width: 480, projectId: null, refreshVersion: 0 },

      setActiveProject: (id) => set({ activeProjectId: id, activeFolderId: null, currentProjectScopes: [] }),
      setActiveFolder: (id) => set({ activeFolderId: id }),
      toggleSidebar: () =>
        set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      openModal: (type, payload = null) =>
        set({ activeModal: type, modalPayload: payload }),
      closeModal: () => set({ activeModal: null, modalPayload: null }),
      refreshProjects: () => set((s) => ({ projectsVersion: s.projectsVersion + 1 })),
      refreshFolders: () => set((s) => ({ foldersVersion: s.foldersVersion + 1 })),
      refreshTestSuites: () => set((s) => ({ testSuitesVersion: s.testSuitesVersion + 1 })),
      setCurrentUser: (user) => set({ currentUser: user, userReady: true }),
      setCurrentProjectScopes: (scopes) => set({ currentProjectScopes: scopes }),
      setSemanticSearchEnabled: (enabled) => set({ semanticSearchEnabled: enabled }),
      setSearchFilterPrefs: (prefs) => set({ searchFilterPrefs: prefs }),
      setSelectedTestSuiteId: (projectId, suiteId) =>
        set((s) => ({
          selectedTestSuiteIds: { ...s.selectedTestSuiteIds, [projectId]: suiteId },
        })),
      setFolderExpanded: (projectId, folderId, expanded) =>
        set((s) => {
          const current = s.expandedFolderIds[projectId] ?? [];
          if (expanded === current.includes(folderId)) return s;
          const next = expanded
            ? [...current, folderId]
            : current.filter((id) => id !== folderId);
          return { expandedFolderIds: { ...s.expandedFolderIds, [projectId]: next } };
        }),
      expandFolders: (projectId, folderIds) =>
        set((s) => {
          const current = s.expandedFolderIds[projectId] ?? [];
          const missing = folderIds.filter((id) => !current.includes(id));
          // Returning the same state keeps this safe to call from an effect that
          // runs on every folder-tree change.
          if (missing.length === 0) return s;
          return {
            expandedFolderIds: { ...s.expandedFolderIds, [projectId]: [...current, ...missing] },
          };
        }),

      openTab: (tab) =>
        set((s) => {
          const existing = s.tabs.find((t) => t.path === tab.path);
          if (existing) {
            const tabs = s.tabs.map((t) =>
              t.id === existing.id
                ? {
                    ...t,
                    title: tab.title,
                    projectId: tab.projectId,
                    type: tab.type,
                  }
                : t,
            );
            return { tabs, activeTabId: existing.id };
          }
          const newTab: AppTab = { ...tab, id: uuidv4() };
          const updated = [newTab, ...s.tabs].slice(0, 10);
          return { tabs: updated, activeTabId: newTab.id };
        }),
      closeTab: (id) =>
        set((s) => {
          const tabs = s.tabs.filter((t) => t.id !== id);
          const activeTabId = s.activeTabId === id ? (tabs[0]?.id ?? null) : s.activeTabId;
          return { tabs, activeTabId };
        }),
      closeTabsByType: (type) =>
        set((s) => {
          const tabs = s.tabs.filter((t) => t.type !== type);
          const activeTabId =
            s.activeTabId && s.tabs.some((t) => t.id === s.activeTabId && t.type === type)
              ? (tabs[0]?.id ?? null)
              : s.activeTabId;
          return { tabs, activeTabId };
        }),
      closeAllTestCaseTabs: () =>
        set((s) => {
          const tabs = s.tabs.filter((t) => !isTestCaseTab(t));
          const activeTabId =
            s.activeTabId && s.tabs.some((t) => t.id === s.activeTabId && isTestCaseTab(t))
              ? (tabs[0]?.id ?? null)
              : s.activeTabId;
          return { tabs, activeTabId };
        }),
      setActiveTab: (id) => set({ activeTabId: id }),

      openSplitView: (testCaseId, projectId) =>
        set((s) => ({ splitView: { ...s.splitView, open: true, testCaseId, projectId: projectId ?? null } })),
      refreshSplitView: (testCaseIds) =>
        set((s) => s.splitView.open && s.splitView.testCaseId !== null && testCaseIds.includes(s.splitView.testCaseId)
          ? { splitView: { ...s.splitView, refreshVersion: s.splitView.refreshVersion + 1 } }
          : s),
      closeSplitView: () =>
        set((s) => ({ splitView: { ...s.splitView, open: false, testCaseId: null, projectId: null } })),
      setSplitViewWidth: (width) =>
        set((s) => ({ splitView: { ...s.splitView, width } })),
    }),
    {
      name: 'testsaurus-ui',
      partialize: (s) => ({
        activeProjectId: s.activeProjectId,
        sidebarCollapsed: s.sidebarCollapsed,
        selectedTestSuiteIds: s.selectedTestSuiteIds,
        searchFilterPrefs: s.searchFilterPrefs,
        tabs: s.tabs,
        activeTabId: s.activeTabId,
      }),
    },
  ),
);
