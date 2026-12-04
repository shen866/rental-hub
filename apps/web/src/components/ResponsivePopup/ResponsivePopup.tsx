import { Button, Dialog, Popup, type ButtonProps } from 'antd-mobile';
import { CloseOutline } from 'antd-mobile-icons';
import {
  createContext,
  useCallback,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import usePopupVisible from '../../hooks/usePopupVisible';
import useDesktopLayout from '../../hooks/useDesktopLayout';
import SheetFormLayout from '../SheetFormLayout/SheetFormLayout';

export const MarkPopupEdited = createContext<(() => void) | undefined>(
  undefined,
);

const focusable = 'button, input, select, textarea, a[href], [tabindex]';

/** 共用一棵内容树，桌面操作居中，详情允许继续选择列表记录。 */
export default function ResponsivePopup({
  visible,
  detail = false,
  formLayout = false,
  action,
  afterClose,
  label,
  onClose,
  children,
}: {
  visible: boolean;
  detail?: boolean;
  formLayout?: boolean;
  action?: ReactElement<ButtonProps> | false | null;
  afterClose?: () => void;
  label: string;
  onClose?: () => void;
  children: ReactNode;
}) {
  const desktop = useDesktopLayout();
  const side = desktop && detail;
  const popupVisible = usePopupVisible(visible);
  const panel = useRef<HTMLDivElement>(null);

  const dirty = useRef(false);
  const confirming = useRef(false);
  const markEdited = useCallback(() => {
    dirty.current = true;
  }, []);
  /** 关闭入口、遮罩和 Escape 共用放弃修改确认。成功提交由调用方直接关闭。 */
  async function requestClose() {
    if (!visible || !onClose || confirming.current) return;
    if (dirty.current) {
      confirming.current = true;
      try {
        if (
          !(await Dialog.confirm({
            title: '放弃本次修改？',
            content: '已填写的内容尚未保存。',
            cancelText: '继续填写',
            confirmText: '放弃修改',
          }))
        )
          return;
      } finally {
        confirming.current = false;
      }
    }
    onClose();
  }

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
      void requestClose();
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
      visible={popupVisible}
      destroyOnClose
      position={side ? 'right' : 'bottom'}
      mask={!side}
      disableBodyScroll={!side}
      closeOnMaskClick
      afterClose={() => {
        dirty.current = false;
        afterClose?.();
      }}
      onClose={onClose ? () => void requestClose() : undefined}
      bodyClassName={`bottom-sheet ${detail ? 'scope-popup-bottom-sheet-body-list [--sheet-height:75dvh]' : ''} ${side ? 'lg:[&&]:[inset:0_0_0_auto] lg:[&&]:m-0 lg:[&&]:h-[100dvh] lg:[&&]:max-h-[100dvh] lg:[&&]:w-(--detail-panel-width) lg:[&&]:rounded-none lg:[&&]:[border-left:1px_solid_var(--line)] lg:[&&]:shadow-ui-overlay lg:[&&]:[translate:none]' : 'lg:[&&]:max-w-140'}`}
    >
      <div
        ref={focusPanel}
        tabIndex={-1}
        inert={!visible}
        role="dialog"
        aria-modal={side ? undefined : true}
        aria-label={label}
        data-detail-panel={side && visible ? '' : undefined}
        className={`scope-responsive-popup-dialog-content max-h-[inherit] [outline:none] ${detail ? 'h-full' : ''}`}
        onKeyDown={handleKeyDown}
      >
        {!formLayout && onClose && (
          <div
            className="[.scope-responsive-popup-dialog-content_&]:absolute [.scope-responsive-popup-dialog-content_&]:z-4
            [.scope-responsive-popup-dialog-content_&]:top-1
            [.scope-responsive-popup-dialog-content_&]:right-1.5"
          >
            <Button
              onClick={() => void requestClose()}
              aria-label={`关闭${label}`}
              size="small"
              fill="none"
              color="primary"
            >
              <CloseOutline />
            </Button>
          </div>
        )}
        <MarkPopupEdited.Provider value={markEdited}>
          {formLayout ? (
            <SheetFormLayout
              title={label}
              action={action}
              onClose={onClose ? () => void requestClose() : undefined}
            >
              {children}
            </SheetFormLayout>
          ) : (
            children
          )}
        </MarkPopupEdited.Provider>
      </div>
    </Popup>
  );
}
