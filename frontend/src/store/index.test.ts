import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useAppStore } from './index';

// Suppress console.warn from zustand persist about storage
const originalWarn = console.warn;
const originalError = console.error;

beforeEach(() => {
  // Reset store to initial state before each test
  // We need to clear any persisted state too
  useAppStore.setState(useAppStore.getInitialState?.() ?? {});
  console.warn = vi.fn();
  console.error = vi.fn();
});

afterEach(() => {
  console.warn = originalWarn;
  console.error = originalError;
  vi.clearAllMocks();
});

describe('initial state', () => {
  it('has correct defaults', () => {
    const state = useAppStore.getState();
    expect(state.activeProjectId).toBeNull();
    expect(state.activeFolderId).toBeNull();
    expect(state.sidebarCollapsed).toBe(false);
    expect(state.activeModal).toBeNull();
    expect(state.modalPayload).toBeNull();
    expect(state.projectsVersion).toBe(0);
    expect(state.foldersVersion).toBe(0);
    expect(state.testSuitesVersion).toBe(0);
    expect(state.currentUser).toBeNull();
    expect(state.userReady).toBe(false);
    expect(state.currentProjectScopes).toEqual([]);
    expect(state.selectedTestSuiteIds).toEqual({});
    expect(state.tabs).toEqual([]);
    expect(state.activeTabId).toBeNull();
    expect(state.splitView).toEqual({ open: false, testCaseId: null, width: 480, projectId: null, refreshVersion: 0 });
  });
});

describe('project and folder state', () => {
  it('setActiveProject sets id and clears folder/scopes', () => {
    useAppStore.getState().setActiveFolder(5);
    useAppStore.getState().setCurrentProjectScopes(['read']);
    useAppStore.getState().setActiveProject(1);

    const state = useAppStore.getState();
    expect(state.activeProjectId).toBe(1);
    expect(state.activeFolderId).toBeNull();
    expect(state.currentProjectScopes).toEqual([]);
  });

  it('setActiveProject allows null', () => {
    useAppStore.getState().setActiveProject(1);
    useAppStore.getState().setActiveProject(null);
    expect(useAppStore.getState().activeProjectId).toBeNull();
  });

  it('setActiveFolder sets id', () => {
    useAppStore.getState().setActiveFolder(10);
    expect(useAppStore.getState().activeFolderId).toBe(10);
  });
});

describe('sidebar', () => {
  it('toggleSidebar flips collapsed state', () => {
    const store = useAppStore.getState();
    expect(store.sidebarCollapsed).toBe(false);
    store.toggleSidebar();
    expect(useAppStore.getState().sidebarCollapsed).toBe(true);
    useAppStore.getState().toggleSidebar();
    expect(useAppStore.getState().sidebarCollapsed).toBe(false);
  });
});

describe('modal', () => {
  it('openModal sets type and payload', () => {
    useAppStore.getState().openModal('create-project', { name: 'Test' });
    const state = useAppStore.getState();
    expect(state.activeModal).toBe('create-project');
    expect(state.modalPayload).toEqual({ name: 'Test' });
  });

  it('openModal defaults payload to null', () => {
    useAppStore.getState().openModal('search');
    expect(useAppStore.getState().modalPayload).toBeNull();
  });

  it('closeModal clears modal state', () => {
    useAppStore.getState().openModal('edit-project', { id: 1 });
    useAppStore.getState().closeModal();
    const state = useAppStore.getState();
    expect(state.activeModal).toBeNull();
    expect(state.modalPayload).toBeNull();
  });
});

describe('version refreshers', () => {
  it('refreshProjects increments projectsVersion', () => {
    useAppStore.getState().refreshProjects();
    expect(useAppStore.getState().projectsVersion).toBe(1);
    useAppStore.getState().refreshProjects();
    expect(useAppStore.getState().projectsVersion).toBe(2);
  });

  it('refreshFolders increments foldersVersion', () => {
    useAppStore.getState().refreshFolders();
    expect(useAppStore.getState().foldersVersion).toBe(1);
  });

  it('refreshTestSuites increments testSuitesVersion', () => {
    useAppStore.getState().refreshTestSuites();
    expect(useAppStore.getState().testSuitesVersion).toBe(1);
  });
});

describe('current user', () => {
  it('setCurrentUser sets user and marks ready', () => {
    const user = { id: 1, auth0Sub: 'auth0|123', email: 'a@b.com', name: 'Test', isSuperAdmin: false };
    useAppStore.getState().setCurrentUser(user);
    const state = useAppStore.getState();
    expect(state.currentUser).toEqual(user);
    expect(state.userReady).toBe(true);
  });

  it('setCurrentUser allows null', () => {
    useAppStore.getState().setCurrentUser(null);
    const state = useAppStore.getState();
    expect(state.currentUser).toBeNull();
    expect(state.userReady).toBe(true);
  });
});

describe('project scopes', () => {
  it('setCurrentProjectScopes replaces scopes', () => {
    useAppStore.getState().setCurrentProjectScopes(['read', 'write']);
    expect(useAppStore.getState().currentProjectScopes).toEqual(['read', 'write']);
  });
});

describe('selected test suite', () => {
  it('setSelectedTestSuiteId stores suite per project', () => {
    useAppStore.getState().setSelectedTestSuiteId(1, 10);
    useAppStore.getState().setSelectedTestSuiteId(2, 20);
    expect(useAppStore.getState().selectedTestSuiteIds).toEqual({ 1: 10, 2: 20 });
  });

  it('setSelectedTestSuiteId overwrites existing', () => {
    useAppStore.getState().setSelectedTestSuiteId(1, 10);
    useAppStore.getState().setSelectedTestSuiteId(1, 15);
    expect(useAppStore.getState().selectedTestSuiteIds[1]).toBe(15);
  });
});

describe('tabs', () => {
  it('openTab creates a new tab and activates it', () => {
    useAppStore.getState().openTab({ title: 'Tab 1', path: '/p/1/tc/1', projectId: 1, type: 'test-case' });
    const state = useAppStore.getState();
    expect(state.tabs).toHaveLength(1);
    expect(state.tabs[0].title).toBe('Tab 1');
    expect(state.activeTabId).toBe(state.tabs[0].id);
  });

  it('openTab activates existing tab with same path', () => {
    useAppStore.getState().openTab({ title: 'Tab 1', path: '/p/1/tc/1', projectId: 1, type: 'test-case' });
    const firstId = useAppStore.getState().tabs[0].id;
    useAppStore.getState().openTab({ title: 'Updated', path: '/p/1/tc/1', projectId: 1, type: 'test-case' });
    const state = useAppStore.getState();
    expect(state.tabs).toHaveLength(1);
    expect(state.tabs[0].title).toBe('Updated');
    expect(state.tabs[0].id).toBe(firstId);
    expect(state.activeTabId).toBe(firstId);
  });

  it('openTab limits tabs to 10', () => {
    for (let i = 0; i < 12; i++) {
      useAppStore.getState().openTab({ title: `Tab ${i}`, path: `/p/1/tc/${i}`, projectId: 1, type: 'test-case' });
    }
    expect(useAppStore.getState().tabs).toHaveLength(10);
  });

  it('openTab prepends newest tab', () => {
    useAppStore.getState().openTab({ title: 'First', path: '/first', projectId: 1, type: 'page' });
    useAppStore.getState().openTab({ title: 'Second', path: '/second', projectId: 1, type: 'page' });
    const tabs = useAppStore.getState().tabs;
    expect(tabs[0].title).toBe('Second');
    expect(tabs[1].title).toBe('First');
  });
});

describe('closeTab', () => {
  it('removes tab by id', () => {
    useAppStore.getState().openTab({ title: 'A', path: '/a', projectId: 1, type: 'page' });
    useAppStore.getState().openTab({ title: 'B', path: '/b', projectId: 1, type: 'page' });
    // Tabs are prepended: [B, A]
    const id = useAppStore.getState().tabs[0].id; // B
    useAppStore.getState().closeTab(id);
    expect(useAppStore.getState().tabs).toHaveLength(1);
    expect(useAppStore.getState().tabs[0].title).toBe('A');
  });

  it('shifts active tab when closing active tab', () => {
    useAppStore.getState().openTab({ title: 'A', path: '/a', projectId: 1, type: 'page' });
    useAppStore.getState().openTab({ title: 'B', path: '/b', projectId: 1, type: 'page' });
    useAppStore.getState().openTab({ title: 'C', path: '/c', projectId: 1, type: 'page' });
    // Tabs order: C (active), B, A
    const activeId = useAppStore.getState().activeTabId;
    useAppStore.getState().closeTab(activeId!);
    // Should shift to C (now first = B? Wait, C was first, then B, then A)
    // After removing C, tabs = [B, A], active should be B (first)
    const state = useAppStore.getState();
    expect(state.tabs).toHaveLength(2);
    expect(state.activeTabId).toBe(state.tabs[0].id);
    expect(state.tabs[0].title).toBe('B');
  });

  it('sets activeTabId to null when closing last tab', () => {
    useAppStore.getState().openTab({ title: 'A', path: '/a', projectId: 1, type: 'page' });
    const id = useAppStore.getState().tabs[0].id;
    useAppStore.getState().closeTab(id);
    expect(useAppStore.getState().activeTabId).toBeNull();
  });
});

describe('closeTabsByType', () => {
  it('removes tabs by type', () => {
    useAppStore.getState().openTab({ title: 'Page', path: '/page', projectId: 1, type: 'page' });
    useAppStore.getState().openTab({ title: 'TC', path: '/tc/1', projectId: 1, type: 'test-case' });
    useAppStore.getState().closeTabsByType('test-case');
    const state = useAppStore.getState();
    expect(state.tabs).toHaveLength(1);
    expect(state.tabs[0].type).toBe('page');
  });

  it('updates active tab if active was closed', () => {
    useAppStore.getState().openTab({ title: 'Page', path: '/page', projectId: 1, type: 'page' });
    useAppStore.getState().openTab({ title: 'TC', path: '/tc/1', projectId: 1, type: 'test-case' });
    // TC is active (prepended)
    useAppStore.getState().closeTabsByType('test-case');
    expect(useAppStore.getState().activeTabId).toBe(useAppStore.getState().tabs[0].id);
  });
});

describe('closeAllTestCaseTabs', () => {
  it('removes test-case tabs by type', () => {
    useAppStore.getState().openTab({ title: 'Page', path: '/page', projectId: 1, type: 'page' });
    useAppStore.getState().openTab({ title: 'TC', path: '/tc/1', projectId: 1, type: 'test-case' });
    useAppStore.getState().closeAllTestCaseTabs();
    expect(useAppStore.getState().tabs).toHaveLength(1);
    expect(useAppStore.getState().tabs[0].type).toBe('page');
  });

  it('removes tabs matching test-case path pattern', () => {
    useAppStore.getState().openTab({ title: 'Folder', path: '/folder/1', projectId: 1, type: 'folder' });
    useAppStore.getState().openTab({ title: 'TC', path: '/projects/1/test-cases/5', projectId: 1, type: 'page' });
    useAppStore.getState().closeAllTestCaseTabs();
    const state = useAppStore.getState();
    expect(state.tabs).toHaveLength(1);
    expect(state.tabs[0].title).toBe('Folder');
  });

  it('keeps non-test-case tabs', () => {
    useAppStore.getState().openTab({ title: 'Folder', path: '/folder/1', projectId: 1, type: 'folder' });
    useAppStore.getState().openTab({ title: 'Page', path: '/settings', projectId: 1, type: 'page' });
    useAppStore.getState().closeAllTestCaseTabs();
    expect(useAppStore.getState().tabs).toHaveLength(2);
  });
});

describe('setActiveTab', () => {
  it('sets active tab id', () => {
    useAppStore.getState().openTab({ title: 'A', path: '/a', projectId: 1, type: 'page' });
    useAppStore.getState().openTab({ title: 'B', path: '/b', projectId: 1, type: 'page' });
    const id = useAppStore.getState().tabs[1].id;
    useAppStore.getState().setActiveTab(id);
    expect(useAppStore.getState().activeTabId).toBe(id);
  });
});

describe('split view', () => {
  it('openSplitView sets open and testCaseId', () => {
    useAppStore.getState().openSplitView(42);
    expect(useAppStore.getState().splitView).toEqual({ open: true, testCaseId: 42, width: 480, projectId: null, refreshVersion: 0 });
  });

  it('closeSplitView clears state', () => {
    useAppStore.getState().openSplitView(42);
    useAppStore.getState().closeSplitView();
    expect(useAppStore.getState().splitView).toEqual({ open: false, testCaseId: null, width: 480, projectId: null, refreshVersion: 0 });
  });

  it('setSplitViewWidth updates width', () => {
    useAppStore.getState().openSplitView(1);
    useAppStore.getState().setSplitViewWidth(600);
    expect(useAppStore.getState().splitView.width).toBe(600);
    expect(useAppStore.getState().splitView.open).toBe(true);
  });

  it('opens a project-scoped review case and clears old scope for legacy tree callers', () => {
    useAppStore.getState().openSplitView(42, 7);
    expect(useAppStore.getState().splitView.projectId).toBe(7);
    useAppStore.getState().openSplitView(43);
    expect(useAppStore.getState().splitView.projectId).toBeNull();
    expect(useAppStore.getState().splitView.testCaseId).toBe(43);
  });

  it('refreshes only an open case included in the changed IDs', () => {
    useAppStore.getState().openSplitView(42, 7);
    useAppStore.getState().refreshSplitView([1, 2]);
    expect(useAppStore.getState().splitView.refreshVersion).toBe(0);
    useAppStore.getState().refreshSplitView([41, 42]);
    expect(useAppStore.getState().splitView.refreshVersion).toBe(1);
    expect(useAppStore.getState().splitView).toMatchObject({ open: true, testCaseId: 42, projectId: 7 });
    useAppStore.getState().closeSplitView();
    useAppStore.getState().refreshSplitView([42]);
    expect(useAppStore.getState().splitView.refreshVersion).toBe(1);
    expect(useAppStore.getState().splitView.projectId).toBeNull();
  });

  it('does not persist the split panel or its refresh state across sessions', () => {
    useAppStore.getState().openSplitView(42, 7);
    useAppStore.getState().refreshSplitView([42]);
    const persisted = useAppStore.persist.getOptions().partialize?.(useAppStore.getState());
    expect(persisted).not.toHaveProperty('splitView');
  });
});
