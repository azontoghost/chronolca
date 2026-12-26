import { runCCSTDLCA } from '../engine/lcaEngine';
import { RunConfig, SimulationResults } from '../types/lca';

interface WorkerRequest {
  requestId: number;
  config: RunConfig;
}

interface WorkerResponse {
  requestId: number;
  results: SimulationResults;
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { requestId, config } = event.data;
  const results = runCCSTDLCA(config);
  const payload: WorkerResponse = { requestId, results };
  self.postMessage(payload);
};
