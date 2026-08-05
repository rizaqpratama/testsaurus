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
}

interface AppState {
  activeProjectId: number | null;
  activeFolderId: number | null;
  sidebarCollapsed: boolean;
  activeModal: 'create-project' | 'edit-project' | 'create-folder' | 'edit-folder' | 'create-test-suite' | 'edit-test-suite' | 'search' | 'move-item' | 'generate-from-jira' | null;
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
  selectedTestSuiteIds: Record<number, number>;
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
  setSelectedTestSuiteId: (projectId: number, suiteId: number) => void;
  openTab: (tab: Omit<AppTab, 'id'>) => void;
  closeTab: (id: string) => void;
  closeTabsByType: (type: AppTab['type']) => void;
  closeAllTestCaseTabs: () => void;
  setActiveTab: (id: string) => void;
  openSplitView: (testCaseId: number) => void;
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
      selectedTestSuiteIds: {},
      tabs: [],
      activeTabId: null,
      splitView: { open: false, testCaseId: null, width: 480 },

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
      setSelectedTestSuiteId: (projectId, suiteId) =>
        set((s) => ({
          selectedTestSuiteIds: { ...s.selectedTestSuiteIds, [projectId]: suiteId },
        })),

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

      openSplitView: (testCaseId) =>
        set((s) => ({ splitView: { ...s.splitView, open: true, testCaseId } })),
      closeSplitView: () =>
        set((s) => ({ splitView: { ...s.splitView, open: false, testCaseId: null } })),
      setSplitViewWidth: (width) =>
        set((s) => ({ splitView: { ...s.splitView, width } })),
    }),
    {
      name: 'testsaurus-ui',
      partialize: (s) => ({
        activeProjectId: s.activeProjectId,
        sidebarCollapsed: s.sidebarCollapsed,
        selectedTestSuiteIds: s.selectedTestSuiteIds,
        tabs: s.tabs,
        activeTabId: s.activeTabId,
      }),
    },
  ),
);
