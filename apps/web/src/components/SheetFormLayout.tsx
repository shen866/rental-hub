import { Button } from 'antd-mobile';
import { CloseOutline } from 'antd-mobile-icons';
import {
  createContext,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import sheetStyles from './SheetFormLayout.module.css';
import iconStyles from '../styles/icon-button.module.css';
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
      <header className={sheetStyles.sheetHeader}>
        {onClose && (
          <Button
            onClick={onClose}
            aria-label={typeof title === 'string' ? `关闭${title}` : '关闭'}
            className={iconStyles.iconActionButton}
            size="small"
            fill="none"
            color="primary"
          >
            <CloseOutline />
          </Button>
        )}
        <h2>{title}</h2>
        <div className={sheetStyles.sheetAction} ref={setTarget}>
          {action}
        </div>
      </header>
      <SheetActionTarget.Provider value={target}>
        {children}
      </SheetActionTarget.Provider>
    </div>
  );
}
