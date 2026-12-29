import { type LeasePanel } from './leasePanels';
import { nextLeaseTrail } from './leaseTrail';
import { useLeaseTask } from './useLeaseTask';
import { useState } from 'react';
import type { StepDefinition } from '../../components/ui';
const checkoutSteps = [
  { id: 'readings', label: '水电抄表' },
  { id: 'settlement', label: '交接结算' },
  { id: 'review', label: '核对结算' },
];
const flows: Partial<Record<LeasePanel, StepDefinition[]>> = {
  checkout: checkoutSteps,
  transfer: [
    { id: 'room', label: '选择房间' },
    { id: 'schedule', label: '确认预约' },
  ],
  handover: [
    { id: 'handover', label: '交接信息' },
    { id: 'review', label: '核对结算' },
  ],
  amend: [
    { id: 'details', label: '填写信息' },
    { id: 'quote', label: '试算变更' },
  ],
};

/** 两个入口使用同一套合同和结算返回层级。 */
export function useLeasePanels(initial: LeasePanel[] = []) {
  const [trail, setTrail] = useState<LeasePanel[]>(initial);
  const panel = trail.at(-1) ?? 'home';
  const task = useLeaseTask(panel);
  function setPanel(name: LeasePanel) {
    setTrail((current) => nextLeaseTrail(current, name));
  }
  const labels = flows[panel];
  function back() {
    if (task.previous.current) return task.previous.current();
    task.leave(() => setTrail((current) => current.slice(0, -1)));
  }
  return { panel, trail, labels, back, task, setPanel, setTrail };
}
