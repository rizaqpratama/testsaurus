export type RepairCase = {
  id: number;
  ref: string;
  title: string;
  error: string;
};

export type LocalSimulationStage = 'idle' | 'queued' | 'preparing' | 'investigating' | 'complete';
