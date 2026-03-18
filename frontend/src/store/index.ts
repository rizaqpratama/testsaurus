import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface AppState {
  activeProjectId: number | null;
  activeFolderId: number | null;
  sidebarCollapsed: boolean;
  activeModal: 'create-project' | 'edit-project' | 'create-folder' | 'edit-folder' | 'create-tag' | 'search' | null;
  modalPayload: unknown;
  projectsVersion: number;
  setActiveProject: (id: number | null) => void;
  setActiveFolder: (id: number | null) => void;
  toggleSidebar: () => void;
  openModal: (type: AppState['activeModal'], payload?: unknown) => void;
  closeModal: () => void;
  refreshProjects: () => void;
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

      setActiveProject: (id) => set({ activeProjectId: id, activeFolderId: null }),
      setActiveFolder: (id) => set({ activeFolderId: id }),
      toggleSidebar: () =>
        set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      openModal: (type, payload = null) =>
        set({ activeModal: type, modalPayload: payload }),
      closeModal: () => set({ activeModal: null, modalPayload: null }),
      refreshProjects: () => set((s) => ({ projectsVersion: s.projectsVersion + 1 })),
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
