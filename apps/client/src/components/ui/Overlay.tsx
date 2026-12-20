import {
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { Button, IconButton, Empty } from './Controls';
import { Icon } from '../Icon';

/** 在焦点和滚动位置恢复前关闭原生模态层，桌面面板优先向下展开。 */
export function Modal({
  label,
  kind,
  anchor,
  children,
  onClose,
  busy = false,
}: {
  label: string;
  kind: string;
  anchor?: RefObject<HTMLElement | null>;
  children: ReactNode;
  onClose: () => void;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const choice = kind === 'choicePanel';
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    if (choice) {
      const target =
        dialog.querySelector<HTMLElement>('input') ??
        dialog.querySelector<HTMLElement>(
          '[role=option][aria-selected=true]:enabled',
        ) ??
        dialog.querySelector<HTMLElement>('[role=option]:enabled');
      target?.focus();
    }
    /** 面板随可用视口和内容高度重新定位。 */
    function place() {
      const box = anchor?.current?.getBoundingClientRect();
      if (!box) return;
      if (window.innerWidth <= 600) {
        dialog.style.left = '0';
        dialog.style.top = 'auto';
        dialog.style.bottom = '0';
        dialog.style.width = '100%';
        return;
      }
      dialog.style.bottom = 'auto';
      dialog.style.width = choice ? Math.max(250, box.width) + 'px' : '';
      const { offsetWidth: w, offsetHeight: h } = dialog;
      dialog.style.left =
        Math.max(10, Math.min(box.left, window.innerWidth - w - 10)) + 'px';
      dialog.style.top =
        Math.max(
          10,
          Math.min(
            window.innerHeight - h - 10,
            box.bottom + h + 16 > window.innerHeight && box.top >= h + 16
              ? box.top - h - 6
              : box.bottom + 6,
          ),
        ) + 'px';
    }
    const observer = new ResizeObserver(place);
    observer.observe(dialog);
    place();
    window.addEventListener('resize', place);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', place);
      dialog.close();
    };
  }, [anchor, choice]);
  return (
    <dialog
      className={kind}
      ref={ref}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(e) => {
        if (busy || e.target !== e.currentTarget) return;
        const b = e.currentTarget.getBoundingClientRect();
        if (
          e.clientX < b.left ||
          e.clientX > b.right ||
          e.clientY < b.top ||
          e.clientY > b.bottom
        )
          onClose();
      }}
    >
      {children}
    </dialog>
  );
}
/** 确认和取消独立回调，取消及关闭不触发写入。 */
export function Confirm({
  title,
  subject,
  children,
  action,
  onClose,
  onConfirm,
  busy,
}: {
  title: string;
  subject: string;
  children: ReactNode;
  action: string;
  onClose: () => void;
  onConfirm: () => void;
  busy?: boolean;
}) {
  return (
    <Modal label={title} kind="batchConfirm" onClose={onClose} busy={busy}>
      <h2>{title}</h2>
      <small>{subject}</small>
      <div className="changes">{children}</div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) onConfirm();
        }}
      >
        <button type="button" disabled={busy} onClick={onClose}>
          取消
        </button>
        <button disabled={busy}>{action}</button>
      </form>
    </Modal>
  );
}
const symbols = {
  success: 'M6 12l4 4 8-9',
  info: 'M12 11v6 M12 7v.2',
  error: 'M12 7v6 M12 17v.2',
};
/** 提示挂载到最上层对话框，避免被模态背景隔离。 */
export function Toast({
  message,
  kind,
  onDismiss,
}: {
  message: string;
  kind: keyof typeof symbols;
  onDismiss: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [host] = useState(
    () =>
      Array.from(document.querySelectorAll('dialog[open]')).at(-1) ??
      document.body,
  );
  useLayoutEffect(() => {
    const node = ref.current;
    node.showPopover();
    const timer = setTimeout(
      onDismiss,
      kind === 'error' ? 4300 : Math.min(5000, 2300 + message.length * 40),
    );
    return () => {
      clearTimeout(timer);
      node.hidePopover();
    };
  }, [message, kind, onDismiss]);
  return createPortal(
    <div
      ref={ref}
      className="feedback"
      role={kind === 'error' ? 'alert' : 'status'}
      data-kind={kind}
      popover="manual"
    >
      <svg width="21" height="21" viewBox="0 0 24 24" aria-hidden>
        <path
          d={symbols[kind]}
          fill="none"
          stroke="white"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {message}
    </div>,
    host,
  );
}
type Option = { value: string; label: string; disabled?: boolean };
/** 选中即提交，取消或搜索只修改面板状态。 */
export function Choice({
  label,
  options,
  value,
  onChange,
  disabled,
  name,
}: {
  label: string;
  options: readonly Option[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  name?: string;
}) {
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [query, search] = useState('');
  const selected = options.find((o) => o.value === value)?.label ?? '请选择';
  const visible = options.filter((o) => o.label.includes(query.trim()));
  function close() {
    setOpen(false);
    search('');
  }
  return (
    <>
      <button
        ref={anchor}
        type="button"
        disabled={disabled}
        className="choiceTrigger"
        aria-label={label + '，' + selected}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-empty={!value}
        onClick={() => setOpen(true)}
      >
        <span>{selected}</span>
        <Icon name="Down" size={15} />
      </button>
      {name && (
        <input type="hidden" name={name} value={value} disabled={disabled} />
      )}
      {open && (
        <Modal kind="choicePanel" anchor={anchor} label={label} onClose={close}>
          <div className="choiceHeading">
            <b>{label}</b>
            <IconButton
              label="关闭"
              variant="round"
              icon="Close"
              size={18}
              onClick={close}
            />
          </div>
          <div
            className="choiceBody"
            onKeyDown={(e) => {
              const items = Array.from(
                e.currentTarget.querySelectorAll<HTMLButtonElement>(
                  '[role=option]:enabled',
                ),
              );
              if (!items.length) return;
              const index = items.indexOf(e.target as HTMLButtonElement);
              if (e.key === 'Enter' && index < 0) {
                e.preventDefault();
                items[0].click();
                return;
              }
              if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
              e.preventDefault();
              items[
                index < 0
                  ? e.key === 'ArrowDown'
                    ? 0
                    : items.length - 1
                  : (index + (e.key === 'ArrowDown' ? 1 : -1) + items.length) %
                    items.length
              ].focus();
            }}
          >
            {options.length > 10 && (
              <input
                type="search"
                aria-label={'搜索' + label}
                placeholder="搜索"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            )}
            <div role="listbox" aria-label={label} className="choiceList">
              {visible.map((o) => (
                <button
                  type="button"
                  role="option"
                  key={o.value}
                  className="choiceItem"
                  aria-selected={value === o.value}
                  disabled={o.disabled}

                  onClick={() => {
                    onChange(o.value);
                    close();
                  }}
                >
                  <span>{o.label}</span>
                  {value === o.value && <Icon name="Check" size={16} />}
                </button>
              ))}
              {!visible.length && <Empty>没有匹配的选项</Empty>}
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
/** 在确认前保留多个楼层或编号的草稿。 */
export function NumberPicker({
  title,
  items,
  unavailable = [],
  value,
  save,
  close,
}: {
  title: string;
  items: string[];
  unavailable?: string[];
  value: string[];
  save: (v: string[]) => void;
  close: () => void;
}) {
  const [draft, set] = useState(value);
  return (
    <Modal kind="numberPicker" label={title} onClose={close}>
      <div className="between">
        <Button variant="link" onClick={close}>
          取消
        </Button>
        <h2>{title}</h2>
        <Button
          variant="link"
          onClick={() => {
            save(draft);
            close();
          }}
        >
          完成
        </Button>
      </div>
      <div className="signRooms">
        {items.map((n) => (
          <button
            key={n}
            className={draft.includes(n) ? 'chosen' : ''}
            type="button"
            disabled={unavailable.includes(n)}
            aria-pressed={draft.includes(n)}
            onClick={() =>
              set(
                draft.includes(n)
                  ? draft.filter((v) => v !== n)
                  : [...draft, n],
              )
            }
          >
            {n}
          </button>
        ))}
      </div>
    </Modal>
  );
}
