import { useState } from 'react';
import { Button, Card } from '@rental-hub/ui';
import { useScope } from '../../auth/useScope';
import { OperatingRooms } from './OperatingRooms';
export function RoomReviewLinks({ apt = '' }: { apt?: string }) {
  const { scope, can, label } = useScope();
  const [id, show] = useState('');
  const all = scope.apartments.filter((a) => !apt || a.apartmentId === apt);
  const allowed = all.filter((a) => can(a.apartmentId, 'ledger:rooms'));
  if (!allowed.length) return null;
  return (
    <Card stack>
      <h3>房间经营 · 今天</h3>
      {all.map((a) =>
        allowed.includes(a) ? (
          <Button
            key={a.apartmentId}
            appearance="link"
            onClick={() => show(a.apartmentId)}
          >
            查看 {label(a.apartmentId)} 房间
          </Button>
        ) : (
          <small key={a.apartmentId}>
            {label(a.apartmentId)} 未开放房间明细
          </small>
        ),
      )}
      {allowed.some((a) => a.apartmentId === id) && (
        <OperatingRooms id={id} name={label(id)} close={() => show('')} />
      )}
    </Card>
  );
}
