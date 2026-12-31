import { useLayoutEffect, useRef } from 'react';
import { useConfirmation } from '@rental-hub/ui';

/** 输入由表单保管。任务切换时清除修改标记，任务内返回优先交给核对步骤。 */
export function useTaskDraft(key?: string, message = '将丢弃未提交的输入。') {
  const ask = useConfirmation();
  const dirty = useRef(false);
  const previous = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    dirty.current = false;
  }, [key]);
  function edit() {
    dirty.current = true;
  }
  function discard(
    exit: () => void,
    title: string,
    detail = message,
    action = '放弃草稿',
  ) {
    if (!dirty.current) return exit();
    void ask(detail, { title, action, danger: true }).then((ok) => {
      if (!ok) return;
      dirty.current = false;
      exit();
    });
  }
  function leave(exit: () => void) {
    discard(exit, '放弃本次草稿？');
  }
  return { edit, leave, discard, previous };
}
