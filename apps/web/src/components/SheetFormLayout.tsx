import { CloseOutline } from 'antd-mobile-icons';
import {
  createContext,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import IconActionButton from './IconActionButton';
import styles from '../styles/popup.module.css';

export const SheetActionTarget = createContext<HTMLDivElement | null>(null);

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
  action?: ReactNode;
}) {
  const [target, setTarget] = useState<HTMLDivElement | null>(null);
  return (
    <div {...props} className={styles.formPopup}>
      <header className={styles.sheetHeader}>
        {onClose && (
          <IconActionButton
            label={typeof title === 'string' ? `关闭${title}` : '关闭'}
            icon={<CloseOutline />}
            onClick={onClose}
          />
        )}
        <h2>{title}</h2>
        <div className={styles.sheetAction} ref={setTarget}>
          {action}
        </div>
      </header>
      <SheetActionTarget.Provider value={target}>
        {children}
      </SheetActionTarget.Provider>
    </div>
  );
}
