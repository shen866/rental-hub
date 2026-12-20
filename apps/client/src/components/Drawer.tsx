import { useIsMutating } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Modal } from './ui/Overlay';
import { IconButton } from './ui/Controls';

/** 抽屉的返回与关闭拥有独立语义，写入期间禁止中断。 */
export default function Drawer({
  title,
  children,
  onClose,
  onBack,
  grouped = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  onBack?: () => void;
  grouped?: boolean;
}) {
  const busy = useIsMutating() > 0;
  return (
    <Modal
      kind={grouped ? 'sheet grouped' : 'sheet'}
      label={title}
      onClose={onClose}
      busy={busy}
    >
      <DrawerHeader
        title={title}
        busy={busy}
        onBack={onBack}
        onClose={onClose}
      />{' '}
      <div className="stack inset">{children}</div>
    </Modal>
  );
}

/** 预览和真实对话框使用同样的标题布局。 */
export function DrawerHeader({
  title,
  busy,
  onBack,
  onClose,
}: {
  title: string;
  busy?: boolean;
  onBack?: () => void;
  onClose: () => void;
}) {
  return (
    <header className="sheetHead">
      {onBack ? (
        <IconButton
          variant="round"
          label="返回"
          icon="Left"
          disabled={busy}
          onClick={onBack}
        />
      ) : (
        <span />
      )}
      <h2>{title}</h2>
      <IconButton
        variant="round"
        label="关闭"
        icon="Close"
        size={18}
        disabled={busy}
        onClick={onClose}
      />
    </header>
  );
}
