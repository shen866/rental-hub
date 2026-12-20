import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { CloseOutline } from 'antd-mobile-icons';

/** 原生模态焦点限制在抽屉内，卸载时先关闭以归还焦点。 */
export default function Drawer({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div>
        <header>
          <h2>{title}</h2>
          <button aria-label="关闭" onClick={onClose}>
            <CloseOutline />
          </button>
        </header>
        <div className="stack inset">{children}</div>
      </div>
    </dialog>
  );
}
