import { useAccountAccessControllerChoices } from '@rental-hub/api-client';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useScope } from '../../../auth/useScope';
import { OperationError, Notice } from '../../../components/business';
import {
  ActionGrid,
  ConfirmationDialog,
  Tag,
  useDrawerBusy,
  type Action,
} from '../../../components/ui';
import {
  localTime,
  type ProspectProps,
  useProspectRoom,
  prospectAction,
  updateVisit,
} from './prospectData';
import { ProspectSummary } from './ProspectSummary';

/** 展示选中的带看记录，转预订和签约沿用该联系人。 */
export function VisitDetails({
  room,
  profile,
  visit,
  go,
  finish,
}: Pick<ProspectProps, 'room' | 'profile' | 'visit' | 'go' | 'finish'>) {
  const { can, scope } = useScope();
  const { title, rent } = useProspectRoom(room, profile);
  const id = room.apartmentId;
  const manage = can(id, 'lease:manage');

  const [confirm, setConfirm] = useState(false);
  const choices = useAccountAccessControllerChoices({
    query: { enabled: !!visit },
  });
  const address = choices.data?.data.find((a) => a.apartmentId === id)?.address;
  const save = useMutation({
    mutationFn: async () => {
      const { request } = await scope.enter(id);
      await updateVisit(room.roomId, visit, request, { closed: true });
      return '带看已结束';
    },
    onSuccess: finish,
  });
  useDrawerBusy(save.isPending);
  function endVisit() {
    setConfirm(false);
    save.mutate();
  }
  if (!visit) return <Notice message="记录已变化，请重新选择。" />;
  const items: Action[] = [];
  if (manage) {
    items.push(
      prospectAction('followUp', '带看跟进', 'History', () =>
        go('followUp', visit),
      ),
    );
    if (room.days[0].signing === 'DIRECT')
      items.push(
        prospectAction('newBooking', '转为预订', 'Book', () =>
          go('newBooking', visit),
        ),
        prospectAction('directSign', '直接签约', 'Sign', () =>
          go('directSign', visit),
        ),
      );
  }
  items.push(
    prospectAction('roomDetails', '房间详情', 'Door', () => go('roomDetails')),
  );
  if (manage)
    items.push(
      prospectAction('endVisit', '结束带看', 'Check', () => setConfirm(true)),
    );
  const details = [
    ['手机号', visit.phone],
    ['带看时间', localTime(visit.startsAt).replace('T', ' ')],
    ['带看地点', title],
    ['详细地址', address || (choices.isLoading ? '读取中…' : '未登记地址')],
    ['跟进记录', visit.note],
  ];
  return (
    <div>
      <ProspectSummary
        name="带看"
        icon="Visit"
        tag={<Tag tone="info">待带看</Tag>}
        edit={manage ? () => go('editVisit', visit) : undefined}
        title={title}
        contactName={visit.contactName}
        details={details}
        rent={rent}
      />
      <ActionGrid items={items} />
      <OperationError error={save.error} />
      {confirm && (
        <ConfirmationDialog
          label="结束带看"
          danger
          subject={title + ' · ' + visit.contactName}
          action="确认结束带看"
          onClose={() => setConfirm(false)}
          onConfirm={endVisit}
          busy={save.isPending}
        />
      )}
    </div>
  );
}
