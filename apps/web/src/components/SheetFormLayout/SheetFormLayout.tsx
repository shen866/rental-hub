import { Button, type ButtonProps } from 'antd-mobile';
import { CloseOutline } from 'antd-mobile-icons';
import {
  cloneElement,
  createContext,
  useState,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from 'react';
import useDesktopLayout from '../../hooks/useDesktopLayout';

export const SheetActionTarget = createContext<{
  element: HTMLDivElement;
  borderless: boolean;
} | null>(null);

/** 表单滚动时保留标题栏；嵌套弹层分别拥有自己的提交操作区。 */
export default function SheetFormLayout({
  title,
  onClose,
  action,
  children,
  ...props
}: Omit<ComponentProps<'div'>, 'title' | 'onClose'> & {
  title: ReactNode;
  onClose?: () => void;
  action?: ReactElement<ButtonProps> | false | null;
}) {
  const borderless = !useDesktopLayout();
  const [target, setTarget] = useState<HTMLDivElement | null>(null);
  return (
    <div
      {...props}
      className="[--form-popup-gutter:var(--space-16)] max-h-[inherit]
        [padding:0_var(--form-popup-gutter)_calc(var(--space-24)_+_env(safe-area-inset-bottom,0px))]
        overflow-y-auto overscroll-contain [-webkit-overflow-scrolling:touch]
        [.scope-popup-bottom-sheet-body-list_&]:h-full"
    >
      <header
        className="sticky z-3 top-0 flex items-center gap-2 min-h-15 mx-[calc(0px_-_var(--form-popup-gutter))] mb-2 py-2
        px-(--form-popup-gutter) bg-surface [border-bottom:1px_solid_var(--line)] [&_h2]:flex-1 [&_h2]:min-w-0
        [&_h2]:m-0 [&_h2]:text-ui-title [&_h2]:[overflow-wrap:anywhere]"
      >
        {onClose && (
          <Button
            onClick={onClose}
            aria-label={typeof title === 'string' ? `关闭${title}` : '关闭'}
            size="small"
            fill="none"
            color="primary"
          >
            <CloseOutline />
          </Button>
        )}
        <h2>{title}</h2>
        <div
          className="max-w-[55%] ms-auto max-lg:[&>button]:min-h-11 max-lg:[&>button]:min-w-11"
          ref={setTarget}
        >
          {action &&
            (borderless ? cloneElement(action, { fill: 'none' }) : action)}
        </div>
      </header>
      <SheetActionTarget.Provider
        value={target ? { element: target, borderless } : null}
      >
        {children}
      </SheetActionTarget.Provider>
    </div>
  );
}
