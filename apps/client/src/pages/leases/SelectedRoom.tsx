import { clsx } from 'clsx';

import type { Room } from '@rental-hub/api-client';
import { money } from '../../lib/money';
import { roomSpec } from '../rooms/roomFacts';
import { Button, Card } from '../../components/ui';

/** 从选房流程进入时允许更换房间，预订和房间详情绑定原房间。 */
export function SelectedRoom({
  title,
  profile,
  change,
}: {
  title: string;
  profile?: Room;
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
        <small className="tw:block">
          {[
            roomSpec(profile),
            profile?.targetRent == null
              ? '待定价'
              : '挂牌月租 ' + money(profile.targetRent),
          ]
            .filter(Boolean)
            .join(' · ')}
        </small>
      </div>
      {change && (
        <Button type="button" appearance="link" onClick={change}>
          更换房间
        </Button>
      )}
    </Card>
  );
}
