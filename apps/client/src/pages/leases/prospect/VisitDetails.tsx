import { budget } from '../viewing';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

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
  type Lead,
  type VisitView,
  prospectAction,
  updateVisit,
} from './prospectData';
import { ProspectSummary } from './ProspectSummary';

/** 展示选中的带看记录，转预订和签约沿用该联系人。 */
export function VisitDetails({
  lead,
  go,
  finish,
}: {
  lead: Lead;
  go: (view: VisitView) => void;
  finish: (message: string) => void;
}) {
  const { visit } = lead;
  const manage = visit.canManage;
  const title =
    [visit.region, visit.layout].filter(Boolean).join(' · ') ||
    '区域和房型不限';
  const [confirm, setConfirm] = useState(false);
  const save = useMutation({
    mutationFn: async () => {
      await updateVisit(visit, { closed: true });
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
  const items: Action[] = [
    prospectAction('matches', '匹配房间', 'Door', () => go('matches')),
  ];
  if (manage)
    items.push(
      prospectAction('followUp', '带看跟进', 'History', () => go('followUp')),
      prospectAction('endVisit', '结束带看', 'Check', () => setConfirm(true)),
    );
  const details = [
    ['手机号', visit.phone],
    ['带看时间', localTime(visit.startsAt).replace('T', ' ')],

    ['原预约房号', visit.originalRoomNo],
    ['跟进记录', visit.note],
  ];
  return (
    <div>
      <ProspectSummary
        name="带看"
        icon="Visit"
        tag={<Tag tone="info">待带看</Tag>}
        edit={manage ? () => go('editVisit') : undefined}
        title={title}
        contactName={visit.contactName}
        details={details}
        rent={budget(visit)}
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
