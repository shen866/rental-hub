import { Button, Dialog, Popup, type ButtonProps } from 'antd-mobile';
import { CloseOutline } from 'antd-mobile-icons';
import {
  useState,
  useEffectEvent,
  useCallback,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import usePopupVisible from '../../hooks/usePopupVisible';
import useDesktopLayout from '../../hooks/useDesktopLayout';
import { createPortal } from 'react-dom';
import { FormProvider } from 'rc-field-form';
import DetailPageFrame from '../DetailPageFrame/DetailPageFrame';
import { PageFooterContext } from '../DetailPageFrame/footer-context';
import { trapTabFocus } from '../../lib/trap-tab-focus';
import TaskLayout from './TaskLayout';

type TaskProps = {
  routePage?: boolean;
  visible: boolean;
  detail?: boolean;
  formLayout?: boolean;
  action?: ReactElement<ButtonProps> | false | null;
  afterClose?: () => void;
  label: string;
  onClose?: () => void;
  children: ReactNode;
};

/** 短任务在移动端使用弹层，桌面表单使用对话框，桌面详情从右侧打开。 */
export default function ResponsivePopup(props: TaskProps) {
  return <TaskSurface {...props} fullPage={false} />;
}

/** 多分组、批量或动态明细任务在移动端使用全屏页面，桌面端使用抽屉。 */
export function FullScreenTask(
  props: Omit<TaskProps, 'formLayout' | 'detail'>,
) {
  return <TaskSurface {...props} formLayout fullPage />;
}

/** 共用任务的关闭确认、焦点恢复与表单提交布局。 */
function TaskSurface({
  visible,
  detail = false,
  formLayout = false,
  action,
  afterClose,
  label,
  onClose,
  children,
  fullPage,
  routePage = false,
}: TaskProps & { fullPage: boolean }) {
  const desktop = useDesktopLayout();
  const side = desktop && detail;
  const centered = desktop && formLayout && !detail;
  const popupVisible = usePopupVisible(!fullPage && visible);
  const [pageFooter, setPageFooter] = useState<HTMLDivElement | null>(null);
  const [dialogHost] = useState(() =>
    formLayout && !fullPage && !detail ? document.createElement('div') : null,
  );
  const panel = useRef<HTMLDivElement>(null);
  const dialogInput = useRef<HTMLElement | null>(null);

  const previousVisible = useRef(false);
  const returnFocus = useRef<HTMLElement | null>(null);
  const viewport = window.visualViewport;
  const dirty = useRef(false);
  const confirming = useRef(false);
  const [retainedPage, setRetainedPage] = useState(false);
  const shown = visible || retainedPage;

  // 保存成功和手动关闭都通过 visible 退场，保留正文与 footer 直到动画结束。
  useLayoutEffect(() => {
    if (visible || !retainedPage) {
      setRetainedPage(visible && fullPage && !routePage);
      return;
    }
    if (
      !panel.current ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      setRetainedPage(false);
      return;
    }
    const exit = panel.current.animate(
      [{ transform: 'translateX(0)' }, { transform: 'translateX(100%)' }],
      { duration: 240, easing: 'ease-in', fill: 'forwards' },
    );
    void exit.finished.then(
      () => setRetainedPage(false),
      () => {},
    );
    return () => exit.cancel();
  }, [visible, retainedPage, fullPage, routePage]);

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

  const finishPageClose = useEffectEvent(() => {
    if (fullPage) afterClose?.();
  });
  useLayoutEffect(() => {
    if (!shown) {
      if (previousVisible.current) finishPageClose();
      previousVisible.current = false;
      dirty.current = false;
      return;
    }
    previousVisible.current = true;
    returnFocus.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    return () => returnFocus.current?.focus({ preventScroll: true });
  }, [shown]);

  useLayoutEffect(() => {
    if (!shown || !fullPage) return;
    const frame = panel.current;
    if (!frame) return;
    const background = Array.from(document.body.children).filter(
      (el): el is HTMLElement =>
        el instanceof HTMLElement &&
        !el.contains(frame) &&
        !el.inert &&
        !['SCRIPT', 'STYLE', 'LINK'].includes(el.tagName),
    );
    for (const el of background) el.inert = true;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const size = () => {
      frame.style.height = (viewport?.height ?? window.innerHeight) + 'px';
      frame.style.top = (viewport?.offsetTop ?? 0) + 'px';
    };
    size();
    viewport?.addEventListener('resize', size);
    viewport?.addEventListener('scroll', size);
    frame.focus({ preventScroll: true });
    return () => {
      for (const el of background) el.inert = false;
      document.body.style.overflow = overflow;
      viewport?.removeEventListener('resize', size);
      viewport?.removeEventListener('scroll', size);
      returnFocus.current?.focus({ preventScroll: true });
    };
  }, [desktop, fullPage, shown, viewport]);

  const focusPanel = useCallback(
    (element: HTMLDivElement | null) => {
      if (!element) return;
      const trigger = document.activeElement;
      if (dialogHost) element.appendChild(dialogHost);
      const focused = dialogInput.current;
      (focused?.isConnected ? focused : element).focus({ preventScroll: true });
      dialogInput.current = null;
      return () => {
        const active = document.activeElement;
        if (active instanceof HTMLElement && dialogHost?.contains(active))
          dialogInput.current = active;
        if (trigger instanceof HTMLElement && trigger.isConnected)
          trigger.focus({ preventScroll: true });
      };
    },
    [dialogHost],
  );

  /** 详情面板允许 Tab 返回列表，模态表单内的 Tab 在首尾循环。 */
  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    const container = panel.current ?? event.currentTarget;
    if (!container.contains(event.target as Node)) return;
    if (event.key === 'Escape') {
      event.stopPropagation();
      void requestClose();
      return;
    }
    if (!side) trapTabFocus(event, container);
  }

  const close = onClose ? () => void requestClose() : undefined;
  const content = (
    <PageFooterContext.Provider value={fullPage ? pageFooter : null}>
      <FormProvider
        onFormChange={(_, { changedFields }) => {
          if (changedFields.some((field) => field.touched))
            dirty.current = true;
        }}
      >
        <div onKeyDown={handleKeyDown}>
          {formLayout ? (
            <TaskLayout
              fullPage={fullPage}
              title={label}
              onClose={close}
              action={action}
            >
              {children}
            </TaskLayout>
          ) : (
            <>
              {close && (
                <div className="flex justify-end">
                  <Button
                    onClick={close}
                    aria-label={`关闭${label}`}
                    size="small"
                    fill="none"
                  >
                    <CloseOutline aria-hidden="true" />
                  </Button>
                </div>
              )}
              {children}
            </>
          )}
        </div>
      </FormProvider>
    </PageFooterContext.Provider>
  );
  if (fullPage) {
    return (
      shown &&
      createPortal(
        <DetailPageFrame
          desktopDrawer
          localTask={!routePage}
          title={label}
          back={close}
          backLabel={`关闭${label}`}
          ref={panel}
          inert={!visible}
          role="main"
          tabIndex={-1}
          onKeyDown={handleKeyDown}
          footerRef={setPageFooter}
          footer={action || undefined}
        >
          {content}
        </DetailPageFrame>,
        document.body,
      )
    );
  }

  const dialogContent = (
    <div
      onKeyDown={(event) => {
        if (event.target === event.currentTarget) handleKeyDown(event);
      }}
      ref={focusPanel}
      tabIndex={-1}
      inert={!visible}
      role={centered ? undefined : 'dialog'}
      aria-modal={!centered && !side ? true : undefined}
      aria-label={centered ? undefined : label}
      data-detail-panel={side && visible ? '' : undefined}
      className={
        centered
          ? 'outline-none'
          : 'max-h-[inherit] overflow-y-auto overscroll-contain outline-none'
      }
    >
      {!dialogHost && (shown || popupVisible) && content}
    </div>
  );
  return (
    <>
      {dialogHost &&
        (shown || popupVisible) &&
        createPortal(content, dialogHost)}
      {centered ? (
        <Dialog
          visible={popupVisible}
          destroyOnClose
          getContainer={() => document.body}
          closeOnMaskClick
          aria-label={label}
          onClose={close}
          afterClose={afterClose}
          style={{ '--max-width': 'min(560px, calc(100vw - 48px))' }}
          content={dialogContent}
        />
      ) : (
        <Popup
          visible={popupVisible}
          destroyOnClose
          position={side ? 'right' : 'bottom'}
          mask={!side}
          disableBodyScroll={!side}
          closeOnMaskClick
          afterClose={afterClose}
          onClose={close}
          style={{ touchAction: 'auto' }}
          bodyClassName={`bottom-sheet ${detail ? 'sheet-detail' : ''} ${side ? 'sheet-side' : 'lg:max-w-140'}`}
        >
          {dialogContent}
        </Popup>
      )}
    </>
  );
}
