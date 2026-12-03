import { Button, Popup } from 'antd-mobile';
import { CloseOutline } from 'antd-mobile-icons';
import {
  useCallback,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import useDesktopLayout from '../hooks/useDesktopLayout';
import SheetFormLayout from './SheetFormLayout';
import panelStyles from './ResponsivePopup.module.css';
import styles from '../styles/popup.module.css';

const focusable = 'button, input, select, textarea, a[href], [tabindex]';

/** 共用一棵内容树，桌面操作居中，详情允许继续选择列表记录。 */
export default function ResponsivePopup({
  visible = true,
  detail = false,
  formLayout = false,
  afterClose,
  label,
  onClose,
  children,
}: {
  visible?: boolean;
  detail?: boolean;
  formLayout?: boolean;
  afterClose?: () => void;
  label: string;
  onClose?: () => void;
  children: ReactNode;
}) {
  const desktop = useDesktopLayout();
  const side = desktop && detail;
  const panel = useRef<HTMLDivElement>(null);

  /** 等到 Popup 的内容实际挂载后接管焦点，关闭时返回仍在页面上的入口。 */
  const focusPanel = useCallback((content: HTMLDivElement | null) => {
    panel.current = content;
    if (!content) return;
    const trigger = document.activeElement;
    content.focus({ preventScroll: true });
    return () => {
      panel.current = null;
      if (
        (document.activeElement === document.body ||
          content.contains(document.activeElement)) &&
        trigger instanceof HTMLElement &&
        trigger.isConnected
      ) {
        trigger.focus({ preventScroll: true });
      }
    };
  }, []);

  useLayoutEffect(() => {
    if (
      visible &&
      !side &&
      panel.current &&
      document.getElementById('root')?.contains(document.activeElement)
    ) {
      panel.current.focus({ preventScroll: true });
    }
  }, [side, visible]);

  /** 详情面板允许 Tab 返回列表，模态表单内的 Tab 在首尾循环。 */
  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!event.currentTarget.contains(event.target as Node)) return;
    if (event.key === 'Escape') {
      event.stopPropagation();
      onClose?.();
      return;
    }
    if (side || event.key !== 'Tab') return;
    const items = [
      ...event.currentTarget.querySelectorAll<HTMLElement>(focusable),
    ].filter(
      (item) =>
        item.tabIndex >= 0 &&
        !item.matches(':disabled') &&
        item.getClientRects().length,
    );
    const first = items[0];
    const last = items.at(-1);
    if (
      !first ||
      (event.shiftKey
        ? event.target === first || event.target === panel.current
        : event.target === last)
    ) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    }
  }

  return (
    <Popup
      visible={visible}
      destroyOnClose
      position={side ? 'right' : 'bottom'}
      mask={!side}
      disableBodyScroll={!side}
      closeOnMaskClick
      afterClose={afterClose}
      onClose={onClose}
      bodyClassName={`${styles.bottomSheetBody} ${side ? panelStyles.sidePanel : panelStyles.taskDialog}`}
    >
      <div
        ref={focusPanel}
        tabIndex={-1}
        role="dialog"
        aria-modal={side ? undefined : true}
        aria-label={label}
        data-detail-panel={side ? '' : undefined}
        className={panelStyles.dialogContent}
        onKeyDown={handleKeyDown}
      >
        {!formLayout && onClose && (
          <div className={panelStyles.closePanel}>
            <Button
              onClick={onClose}
              aria-label={`关闭${label}`}
              size="small"
              fill="none"
              color="primary"
            >
              <CloseOutline />
            </Button>
          </div>
        )}
        {formLayout ? (
          <SheetFormLayout title={label} onClose={onClose}>
            {children}
          </SheetFormLayout>
        ) : (
          children
        )}
      </div>
    </Popup>
  );
}
