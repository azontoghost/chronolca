import { useEffect, useRef, useState } from 'react';
import { runCCSTDLCA } from '../engine/lcaEngine';
import { RunConfig, SimulationResults } from '../types/lca';

/**
 * Runs CC-STD-LCA simulations off the main UI thread via a dedicated Web Worker.
 * Initializes synchronously on first render so there is zero blank flash, then
 * dispatches subsequent slider/parameter updates asynchronously while ignoring
 * stale out-of-order responses.
 */
export function useChronoWorker(config: RunConfig): {
  results: SimulationResults;
  isComputing: boolean;
} {
  const [results, setResults] = useState<SimulationResults>(() => runCCSTDLCA(config));
  const [isComputing, setIsComputing] = useState(false);
  const workerRef = useRef<Worker | null>(null);
  const requestIdRef = useRef(0);
  const isFirstRunRef = useRef(true);

  useEffect(() => {
    if (typeof Worker === 'undefined') return;
    const worker = new Worker(new URL('../workers/simulation.worker.ts', import.meta.url), {
      type: 'module',
    });
    workerRef.current = worker;

    worker.onmessage = (event: MessageEvent<{ requestId: number; results: SimulationResults }>) => {
      if (event.data.requestId === requestIdRef.current) {
        setResults(event.data.results);
        setIsComputing(false);
      }
    };

    worker.onerror = () => {
      setIsComputing(false);
    };

    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (isFirstRunRef.current) {
      isFirstRunRef.current = false;
      return;
    }

    if (!workerRef.current) {
      setResults(runCCSTDLCA(config));
      return;
    }

    const nextId = ++requestIdRef.current;
    setIsComputing(true);
    workerRef.current.postMessage({ requestId: nextId, config });
  }, [config]);

  return { results, isComputing };
}
