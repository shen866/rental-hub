import { Card } from 'antd-mobile';
import type { AriaAttributes, ComponentProps } from 'react';

type ActionCardProps = Pick<
  ComponentProps<typeof Card>,
  'children' | 'className' | 'bodyClassName'
> &
  Pick<AriaAttributes, 'aria-label' | 'aria-haspopup'> & {
    onOpen?: () => void;
  };

/** 展示记录；提供操作时，整卡支持点击、回车和空格激活。 */
export default function ActionCard({
  onOpen,
  children,
  className,
  bodyClassName,
  ...aria
}: ActionCardProps) {
  const card = (
    <Card className={className} bodyClassName={bodyClassName}>
      {children}
    </Card>
  );
  if (!onOpen) return card;
  return (
    <div
      {...aria}
      className="block rounded-ui-card cursor-pointer focus-visible:[outline:2px_solid_var(--adm-color-primary)]
        focus-visible:[outline-offset:2px]"
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          if (!event.repeat) onOpen();
        }
      }}
    >
      {card}
    </div>
  );
}
