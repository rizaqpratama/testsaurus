import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { usePanelLayout } from './usePanelLayout';

describe('usePanelLayout', () => {
  it('initializes closed in float list mode', () => {
    const { result } = renderHook(() => usePanelLayout());
    expect(result.current.open).toBe(false);
    expect(result.current.mode).toBe('float');
    expect(result.current.view).toBe('list');
  });

  it('opens panel', () => {
    const { result } = renderHook(() => usePanelLayout());
    act(() => result.current.openPanel());
    expect(result.current.open).toBe(true);
  });

  it('closes panel and resets mode to float', () => {
    const { result } = renderHook(() => usePanelLayout());
    act(() => {
      result.current.setMode('docked');
      result.current.openPanel();
    });
    act(() => result.current.closePanel());
    expect(result.current.open).toBe(false);
    expect(result.current.mode).toBe('float');
  });

  it('changes view', () => {
    const { result } = renderHook(() => usePanelLayout());
    act(() => result.current.setView('chat'));
    expect(result.current.view).toBe('chat');
  });

  it('changes mode', () => {
    const { result } = renderHook(() => usePanelLayout());
    act(() => result.current.setMode('maximized'));
    expect(result.current.mode).toBe('maximized');
  });
});
