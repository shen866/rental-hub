import { useLayoutEffect, useRef } from 'react';
import { useConfirmation } from '../../components/ui';
import { useDrawerStep } from '../../components/business';
import type { LeasePanel } from './leasePanels';

/** 草稿跟随当前任务。上一步留在任务内，关闭和离开首步才会丢弃输入。 */
export function useLeaseTask(panel: LeasePanel) {
  const ask = useConfirmation();
  const dirty = useRef(false);
  const previous = useRef<(() => void) | null>(null);
  const heading = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    dirty.current = false;
  }, [panel]);
  function edit() {
    dirty.current = true;
  }
  function discard(exit: () => void, title: string) {
    if (!dirty.current) return exit();
    const saved = panel === 'handover' ? '已保存的换房预约仍然有效。' : '';
    void ask('将丢弃未提交的输入。' + saved, {
      title,
      action: '放弃草稿',
      danger: true,
    }).then((ok) => {
      if (ok) {
        dirty.current = false;
        exit();
      }
    });
  }
  function leave(exit: () => void) {
    discard(exit, '放弃本次草稿？');
  }
  return { edit, leave, discard, previous, heading };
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
