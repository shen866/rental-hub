import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Confirm } from './Overlay';

type Prompt = { message: string; finish: (ok: boolean) => void };
const Context = createContext<(prompt: Prompt | null) => void>(null);

/** 将确认层放在业务表单外，防止点击确认时再次提交外层表单。 */
export function ConfirmationProvider({ children }: { children: ReactNode }) {
  const [current, set] = useState<Prompt | null>(null);
  return (
    <Context.Provider value={set}>
      {children}
      {current && (
        <Confirm
          title="确认操作"
          subject={current.message}
          action="确认执行"
          onClose={() => current.finish(false)}
          onConfirm={() => current.finish(true)}
        >
          {null}
        </Confirm>
      )}
    </Context.Provider>
  );
}
/** 经营范围或路由变化导致发起者卸载时，取消尚未确认的写入。 */
export function useConfirmation() {
  const show = useContext(Context);
  const pending = useRef<Prompt | null>(null);
  useEffect(() => () => pending.current?.finish(false), []);
  return (message: string) =>
    new Promise<boolean>((resolve) => {
      if (pending.current || !show) {
        resolve(false);
        return;
      }
      const prompt = {
        message,
        finish(ok: boolean) {
          pending.current = null;
          show(null);
          resolve(ok);
        },
      };
      pending.current = prompt;
      show(prompt);
    });
}
