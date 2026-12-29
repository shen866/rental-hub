import { useLayoutEffect, useRef } from 'react';
import { useTaskDraft } from '../../components/business/useTaskDraft';
import { useDrawerStep } from '../../components/business';
import type { LeasePanel } from './leasePanels';

/** 草稿跟随当前任务。上一步留在任务内，关闭和离开首步才会丢弃输入。 */
export function useLeaseTask(panel: LeasePanel) {
  const saved = panel === 'handover' ? '已保存的换房预约仍然有效。' : '';
  const draft = useTaskDraft(panel, '将丢弃未提交的输入。' + saved);
  const heading = useRef<HTMLElement>(null);
  return { ...draft, heading };
}
export type LeaseTask = ReturnType<typeof useLeaseTask>;

export function useLeaseTaskStep(
  { heading, previous }: LeaseTask,
  step: number,
  back?: () => void,
) {
  useDrawerStep(step);
  useLayoutEffect(() => {
    previous.current = back ?? null;
    return () => {
      previous.current = null;
    };
  }, [back, previous]);
  useLayoutEffect(() => {
    heading.current?.scrollIntoView({ block: 'start' });
  }, [heading, step]);
}
