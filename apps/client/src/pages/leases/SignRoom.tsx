import { clsx } from 'clsx';
import { type ReactNode } from 'react';
import { Button, Card } from '../../components/ui';

/** 从选房流程进入时允许更换房间，预订和房间详情绑定原房间。 */
export function SignRoom({
  title,
  description,
  change,
}: {
  title: string;
  description: ReactNode;
  change?: () => void;
}) {
  return (
    <Card
      className={clsx(
        'tw:flex tw:items-center tw:justify-between tw:flex-wrap tw:gap-sm',
        'tw:[--card-y:--spacing(2.5)] tw:[--card-x:--spacing(3.5)]',
      )}
    >
      <div className="tw:grow tw:wrap-anywhere">
        <b>{title}</b>
        <small className="tw:block">{description}</small>
      </div>
      {change && (
        <Button appearance="link" onClick={change}>
          更换房间
        </Button>
      )}
    </Card>
  );
}
