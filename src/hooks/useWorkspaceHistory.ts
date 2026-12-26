import { useCallback, useEffect, useState } from 'react';
import { RunConfig } from '../types/lca';

const LAST_CONFIG_KEY = 'chronolca_last_config_v1';
const SAVED_SCENARIOS_KEY = 'chronolca_saved_scenarios_v1';
const MAX_HISTORY = 30;

export interface SavedScenarioSnapshot {
  id: string;
  name: string;
  savedAt: string;
  config: RunConfig;
}

export function loadPersistedConfig(): RunConfig | null {
  try {
    const raw = localStorage.getItem(LAST_CONFIG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RunConfig;
    if (parsed && parsed.case_study_id && parsed.consequential) {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

export function useWorkspaceHistory(initialConfig: RunConfig) {
  const [history, setHistory] = useState<{ past: RunConfig[]; present: RunConfig; future: RunConfig[] }>({
    past: [],
    present: initialConfig,
    future: [],
  });

  const [savedScenarios, setSavedScenarios] = useState<SavedScenarioSnapshot[]>(() => {
    try {
      const raw = localStorage.getItem(SAVED_SCENARIOS_KEY);
      return raw ? (JSON.parse(raw) as SavedScenarioSnapshot[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(LAST_CONFIG_KEY, JSON.stringify(history.present));
    } catch {
      // Ignore storage quota errors
    }
  }, [history.present]);

  useEffect(() => {
    try {
      localStorage.setItem(SAVED_SCENARIOS_KEY, JSON.stringify(savedScenarios));
    } catch {
      // Ignore storage quota errors
    }
  }, [savedScenarios]);

  const setConfig = useCallback((next: RunConfig | ((prev: RunConfig) => RunConfig)) => {
    setHistory((curr) => {
      const resolved = typeof next === 'function' ? next(curr.present) : next;
      if (JSON.stringify(resolved) === JSON.stringify(curr.present)) return curr;
      const nextPast = [...curr.past, curr.present].slice(-MAX_HISTORY);
      return {
        past: nextPast,
        present: resolved,
        future: [],
      };
    });
  }, []);

  const undo = useCallback(() => {
    setHistory((curr) => {
      if (curr.past.length === 0) return curr;
      const prev = curr.past[curr.past.length - 1];
      return {
        past: curr.past.slice(0, -1),
        present: prev,
        future: [curr.present, ...curr.future].slice(0, MAX_HISTORY),
      };
    });
  }, []);

  const redo = useCallback(() => {
    setHistory((curr) => {
      if (curr.future.length === 0) return curr;
      const next = curr.future[0];
      return {
        past: [...curr.past, curr.present].slice(-MAX_HISTORY),
        present: next,
        future: curr.future.slice(1),
      };
    });
  }, []);

  const saveNamedScenario = useCallback((name: string, config: RunConfig) => {
    const trimmed = name.trim() || `Scenario ${new Date().toLocaleTimeString()}`;
    const snap: SavedScenarioSnapshot = {
      id: `sc_${Date.now()}`,
      name: trimmed,
      savedAt: new Date().toISOString(),
      config,
    };
    setSavedScenarios((prev) => [snap, ...prev].slice(0, 15));
  }, []);

  const deleteSavedScenario = useCallback((id: string) => {
    setSavedScenarios((prev) => prev.filter((s) => s.id !== id));
  }, []);

  return {
    config: history.present,
    setConfig,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    undo,
    redo,
    savedScenarios,
    saveNamedScenario,
    deleteSavedScenario,
  };
}
