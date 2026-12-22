import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ConfirmationDialog } from '../ConfirmationDialog';
import { ModalLayers, createModalLayers } from '../Modal/modalLayers';
import { Toast } from './Toast';

type Kind = 'success' | 'info' | 'error';
type Notice = { message: string; kind: Kind; id: number };
const Feedback = createContext<(message: string, kind?: Kind) => void>(null);
export type ConfirmationOptions = {
  title?: string;
  action?: string;
  danger?: boolean;
  dismissible?: boolean;
};
type Prompt = ConfirmationOptions & {
  id: string;
  message: string;
  finish: (ok: boolean) => void;
};
const Context = createContext<React.Dispatch<
  React.SetStateAction<Prompt[]>
> | null>(null);

/**
 * 全局反馈。挂载在路由内容外，为页面提供确认操作和短提示。
 * useConfirmation() 返回异步确认函数，useFeedback() 显示提示，useSuccess() 只传成功文案。
 *
 * @example
 * ```tsx
 * <FeedbackProvider>{children}</FeedbackProvider>
 * ```
 */
export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [layers] = useState(createModalLayers);
  const [queue, set] = useState<Prompt[]>([]);
  const current = queue[0];
  const [messages, update] = useState<Notice[]>([]);
  const [paused, setPaused] = useState<number>();
  const sequence = useRef(0);
  const notice = messages[0];
  const show = useCallback((message: string, kind: Kind = 'success') => {
    const entry = { message, kind, id: ++sequence.current };
    update((list) => {
      if (list.some((item) => item.message === message && item.kind === kind))
        return list;
      // 当前提示不被打断，待显示的错误优先，级别相同按到达顺序显示。
      const index =
        kind === 'error'
          ? list.findIndex((item, i) => i > 0 && item.kind !== 'error')
          : -1;
      return index < 0 ? [...list, entry] : list.toSpliced(index, 0, entry);
    });
  }, []);
  const dismiss = useCallback(
    () => update((list) => list.filter((item) => item !== notice)),
    [notice],
  );
  useEffect(() => {
    if (!notice || paused === notice.id) return;
    const timer = setTimeout(
      dismiss,
      Math.max(4000, notice.message.length * 100),
    );
    return () => clearTimeout(timer);
  }, [notice, paused, dismiss]);
  return (
    <ModalLayers.Provider value={layers}>
      <Context.Provider value={set}>
        <Feedback.Provider value={show}>
          {children}
          {notice && (
            <Toast
              key={notice.id}
              kind={notice.kind}
              message={notice.message}
              onDismiss={dismiss}
              onPause={(active) => setPaused(active ? notice.id : undefined)}
            />
          )}
        </Feedback.Provider>
        {current && (
          <ConfirmationDialog
            key={current.id}
            label={current.title ?? '确认操作'}
            danger={current.danger}
            dismissible={current.dismissible}
            subject={current.message}
            action={current.action ?? '确认执行'}
            onClose={() => current.finish(false)}
            onConfirm={() => current.finish(true)}
          />
        )}
      </Context.Provider>
    </ModalLayers.Provider>
  );
}
export function useFeedback() {
  const feedback = useContext(Feedback);
  if (!feedback) throw Error('useFeedback 需要 FeedbackProvider');
  return feedback;
}
export function useSuccess(): (message: string) => void {
  return useFeedback();
}
/** 公寓组合或路由变化导致发起者卸载时，取消尚未确认的写入。 */
export function useConfirmation() {
  const show = useContext(Context);
  const owner = useId();
  const sequence = useRef(0);
  const pending = useRef(new Set<Prompt>());
  useEffect(() => {
    const prompts = pending.current;
    return () => prompts.forEach((p) => p.finish(false));
  }, []);
  return (message: string, options: ConfirmationOptions = {}) =>
    new Promise<boolean>((resolve) => {
      if (!show) throw Error('需要 FeedbackProvider');
      const prompt: Prompt = {
        ...options,
        id: owner + '-' + ++sequence.current,
        message,
        finish(ok) {
          if (!pending.current.delete(prompt)) return;
          show((list) => list.filter((item) => item !== prompt));
          resolve(ok);
        },
      };
      pending.current.add(prompt);
      show((list) => [...list, prompt]);
    });
}
