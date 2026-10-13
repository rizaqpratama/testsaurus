import { useCallback, useEffect, useState } from 'react';
import type { RepairCase, LocalSimulationStage } from './AutomatedRepairLab.types';

export function useAutomatedRepairSimulation(cases: RepairCase[], selectedIds: number[], resetKey: number | undefined) {
  const [stage, setStage] = useState<LocalSimulationStage>('idle');
  const [caseRefs, setCaseRefs] = useState<string[]>([]);
  const inProgress = ['queued', 'preparing', 'investigating'].includes(stage);

  useEffect(() => {
    setStage('idle');
    setCaseRefs([]);
  }, [resetKey]);

  useEffect(() => {
    const nextStage: Partial<Record<LocalSimulationStage, LocalSimulationStage>> = {
      queued: 'preparing',
      preparing: 'investigating',
      investigating: 'complete',
    };
    const next = nextStage[stage];
    if (!next) return;
    const timer = window.setTimeout(() => setStage(next), 650);
    return () => window.clearTimeout(timer);
  }, [stage]);

  const run = useCallback(() => {
    if (selectedIds.length === 0 || inProgress) return;
    setCaseRefs(cases.filter((item) => selectedIds.includes(item.id)).map((item) => item.ref));
    setStage('queued');
  }, [cases, inProgress, selectedIds]);

  return { stage, caseRefs, inProgress, run };
}
