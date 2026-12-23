import { useRef, useState } from 'react';
import type { StepDefinition } from '../../components/ui';
const checkoutSteps = [
  { id: 'readings', label: '水电抄表' },
  { id: 'settlement', label: '交接结算' },
  { id: 'review', label: '核对结算' },
];
const flows: Record<string, StepDefinition[]> = {
  退房结算: checkoutSteps,
  办理换房: [
    { id: 'room', label: '选择换入房间' },
    { id: 'handover', label: '换房交接' },
  ],
  变更合同: [
    { id: 'details', label: '填写信息' },
    { id: 'quote', label: '试算变更' },
  ],
};

/** 两个入口使用同一套合同和结算返回层级。 */
export function useLeasePanels(initial: string[] = []) {
  const checkoutBack = useRef<(() => void) | null>(null);
  const [trail, setTrail] = useState<string[]>(initial);
  const panel = trail.at(-1) ?? '租约详情';
  function setPanel(name: string) {
    setTrail((current) =>
      name === '租约详情'
        ? []
        : name === '办理记录' && current.at(-1) === '办理入住'
          ? [...current.slice(0, -1), name]
          : name === '合同信息' &&
              ['办理续租', '变更合同'].includes(current.at(-1) ?? '')
            ? ['合同信息']
            : current.includes(name)
              ? current.slice(0, current.indexOf(name) + 1)
              : [...current, name],
    );
  }
  const labels = flows[panel];
  function back() {
    if (checkoutBack.current) return checkoutBack.current();
    setTrail((current) => current.slice(0, -1));
  }
  return { panel, trail, labels, back, checkoutBack, setPanel, setTrail };
}
