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
import TaskLayout from './TaskLayout';

const focusable = 'button, input, select, textarea, a[href], [tabindex]';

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

/** 内容固定且一屏可见的弹层；空间不足时保留输入并切换至全屏视图。 */
export default function ResponsivePopup(props: TaskProps) {
  return <TaskSurface {...props} fullPage={false} />;
}

/** 多分组、批量或动态明细任务直接打开全屏页面，关闭后回到原业务上下文。 */
export function FullScreenTask(
  props: Omit<TaskProps, 'formLayout' | 'detail'>,
) {
  return <TaskSurface {...props} formLayout fullPage />;
}

/** 共用任务正文和校验状态，展示容器变化时只移动其挂载节点。 */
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
  const popupVisible = usePopupVisible(visible);
  const [pageFooter, setPageFooter] = useState<HTMLDivElement | null>(null);
  const panel = useRef<HTMLDivElement>(null);

  const [host] = useState(() => document.createElement('div'));
  const [expanded, setExpanded] = useState(false);
  const page = fullPage || expanded;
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
      setRetainedPage(visible && page && !routePage);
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
  }, [visible, retainedPage, page, routePage]);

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

  const lastInput = useRef<HTMLElement | null>(null);
  const mountContent = useCallback(
    (element: HTMLDivElement | null) => {
      if (element) {
        element.appendChild(host);
        if (lastInput.current?.isConnected)
          lastInput.current.focus({ preventScroll: true });
      }
    },
    [host],
  );

  const finishPageClose = useEffectEvent(() => {
    if (page) afterClose?.();
  });
  useLayoutEffect(() => {
    if (!shown) {
      if (previousVisible.current) finishPageClose();
      previousVisible.current = false;
      lastInput.current = null;
      dirty.current = false;
      return;
    }
    setExpanded(false);
    previousVisible.current = true;
    returnFocus.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    return () => returnFocus.current?.focus({ preventScroll: true });
  }, [shown]);

  useLayoutEffect(() => {
    if (!visible || page) return;
    function measure() {
      const available = viewport?.height ?? window.innerHeight;
      const limit = side
        ? available
        : desktop
          ? available - 64
          : available * 0.75;
      const bounds = host.getBoundingClientRect();
      const keyboardObscuresContent =
        viewport &&
        viewport.height + 1 < window.innerHeight &&
        bounds.bottom > viewport.offsetTop + available + 1;
      if (bounds.height > limit + 1 || keyboardObscuresContent) {
        const focused = document.activeElement;
        lastInput.current =
          focused instanceof HTMLElement && host.contains(focused)
            ? focused
            : null;
        setExpanded(true);
      }
    }
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    viewport?.addEventListener('resize', measure);
    viewport?.addEventListener('scroll', measure);
    window.addEventListener('resize', measure);
    measure();
    return () => {
      observer.disconnect();
      viewport?.removeEventListener('resize', measure);
      viewport?.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
    };
  }, [visible, page, host, side, desktop, viewport]);

  useLayoutEffect(() => {
    if (!shown || !page) return;
    const frame = panel.current;
    if (!frame) return;
    const background = Array.from(document.body.children).filter(
      (el): el is HTMLElement =>
        el instanceof HTMLElement &&
        el !== frame &&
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
    (lastInput.current?.isConnected ? lastInput.current : frame).focus({
      preventScroll: true,
    });
    return () => {
      for (const el of background) el.inert = false;
      document.body.style.overflow = overflow;
      viewport?.removeEventListener('resize', size);
      viewport?.removeEventListener('scroll', size);
      returnFocus.current?.focus({ preventScroll: true });
    };
  }, [page, shown, viewport]);

  const focusPanel = useCallback((element: HTMLDivElement | null) => {
    if (!element) return;
    const trigger = document.activeElement;
    element.focus({ preventScroll: true });
    return () => {
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus({ preventScroll: true });
    };
  }, []);

  /** 详情面板允许 Tab 返回列表，模态表单内的 Tab 在首尾循环。 */
  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (!(panel.current ?? event.currentTarget).contains(event.target as Node))
      return;
    if (event.key === 'Escape') {
      event.stopPropagation();
      void requestClose();
      return;
    }
    if ((!page && side) || event.key !== 'Tab') return;
    const items = [
      ...(panel.current ?? event.currentTarget).querySelectorAll<HTMLElement>(
        focusable,
      ),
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

  const close = onClose ? () => void requestClose() : undefined;
  const content = (
    <PageFooterContext.Provider value={page ? pageFooter : null}>
      <FormProvider
        onFormChange={(_, { changedFields }) => {
          if (changedFields.some((field) => field.touched))
            dirty.current = true;
        }}
      >
        <div onKeyDown={handleKeyDown}>
          {formLayout ? (
            <TaskLayout
              fullPage={page}
              title={label}
              onClose={close}
              action={action}
            >
              {children}
            </TaskLayout>
          ) : (
            <>
              {!page && close && (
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
  return (
    <>
      {(shown || popupVisible) && createPortal(content, host)}
      {page ? (
        shown &&
        createPortal(
          <DetailPageFrame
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
            <div ref={mountContent} />
          </DetailPageFrame>,
          document.body,
        )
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
          bodyClassName={`bottom-sheet ${detail ? 'sheet-detail' : ''} ${side ? 'sheet-side' : 'lg:max-w-140'}`}
        >
          <div
            onKeyDown={(event) => {
              if (event.target === event.currentTarget) handleKeyDown(event);
            }}
            ref={focusPanel}
            tabIndex={-1}
            inert={!visible}
            role="dialog"
            aria-modal={side ? undefined : true}
            aria-label={label}
            data-detail-panel={side && visible ? '' : undefined}
            className="[outline:none]"
          >
            <div ref={mountContent} />
          </div>
        </Popup>
      )}
    </>
  );
}
