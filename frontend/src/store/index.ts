import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface CurrentUser {
  id: number;
  auth0Sub: string;
  email: string;
  name: string;
  picture?: string;
  isSuperAdmin: boolean;
}

interface AppState {
  activeProjectId: number | null;
  activeFolderId: number | null;
  sidebarCollapsed: boolean;
  activeModal: 'create-project' | 'edit-project' | 'create-folder' | 'edit-folder' | 'search' | 'move-item' | 'generate-from-jira' | null;
  modalPayload: unknown;
  projectsVersion: number;
  currentUser: CurrentUser | null;
  userReady: boolean;
  currentProjectScopes: string[];
  setActiveProject: (id: number | null) => void;
  setActiveFolder: (id: number | null) => void;
  toggleSidebar: () => void;
  openModal: (type: AppState['activeModal'], payload?: unknown) => void;
  closeModal: () => void;
  refreshProjects: () => void;
  setCurrentUser: (user: CurrentUser | null) => void;
  setCurrentProjectScopes: (scopes: string[]) => void;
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
      currentUser: null,
      userReady: false,
      currentProjectScopes: [],

      setActiveProject: (id) => set({ activeProjectId: id, activeFolderId: null, currentProjectScopes: [] }),
      setActiveFolder: (id) => set({ activeFolderId: id }),
      toggleSidebar: () =>
        set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      openModal: (type, payload = null) =>
        set({ activeModal: type, modalPayload: payload }),
      closeModal: () => set({ activeModal: null, modalPayload: null }),
      refreshProjects: () => set((s) => ({ projectsVersion: s.projectsVersion + 1 })),
      setCurrentUser: (user) => set({ currentUser: user, userReady: true }),
      setCurrentProjectScopes: (scopes) => set({ currentProjectScopes: scopes }),
    }),
    {
      name: 'testsaurus-ui',
      partialize: (s) => ({
        activeProjectId: s.activeProjectId,
        sidebarCollapsed: s.sidebarCollapsed,
      }),
    },
  ),
);
