import { Button } from 'antd-mobile';
import { CloseOutline } from 'antd-mobile-icons';
import type { Ref } from 'react';

/** 弹层标题只标识当前任务，关闭行为由所属页框处理。 */
export default function OverlayHeader({
  ref,
  title,
  onClose,
  heading: Heading = 'h2',
  className = '',
}: {
  ref?: Ref<HTMLElement>;
  title: string;
  onClose?: () => void;
  heading?: 'h1' | 'h2';
  className?: string;
}) {
  return (
    <header
      ref={ref}
      className={`sticky top-0 z-2 page-header-row min-h-15 shrink-0 border-b border-line bg-surface ${className}`}
    >
      <Heading className="m-0 min-w-0 py-3 text-ui-title [overflow-wrap:anywhere]">
        {title}
      </Heading>
      {onClose && (
        <Button
          size="large"
          fill="none"
          className="col-start-3 ms-2"
          aria-label={`关闭${title}`}
          onClick={onClose}
        >
          <CloseOutline aria-hidden="true" />
        </Button>
      )}
    </header>
  );
}
