import { type LeasePanel } from './leasePanels';
import { nextLeaseTrail } from './leaseTrail';
import { useRef, useState } from 'react';
import type { StepDefinition } from '../../components/ui';
const checkoutSteps = [
  { id: 'readings', label: '水电抄表' },
  { id: 'settlement', label: '交接结算' },
  { id: 'review', label: '核对结算' },
];
const flows: Partial<Record<LeasePanel, StepDefinition[]>> = {
  checkout: checkoutSteps,
  transfer: [
    { id: 'room', label: '选择换入房间' },
    { id: 'handover', label: '换房交接' },
  ],
  amend: [
    { id: 'details', label: '填写信息' },
    { id: 'quote', label: '试算变更' },
  ],
};

/** 两个入口使用同一套合同和结算返回层级。 */
export function useLeasePanels(initial: LeasePanel[] = []) {
  const checkoutBack = useRef<(() => void) | null>(null);
  const [trail, setTrail] = useState<LeasePanel[]>(initial);
  const panel = trail.at(-1) ?? 'home';
  function setPanel(name: LeasePanel) {
    setTrail((current) => nextLeaseTrail(current, name));
  }
  const labels = flows[panel];
  function back() {
    if (checkoutBack.current) return checkoutBack.current();
    setTrail((current) => current.slice(0, -1));
  }
  return { panel, trail, labels, back, checkoutBack, setPanel, setTrail };
}
