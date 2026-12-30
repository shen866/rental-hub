import { useAccountAccessControllerChoices } from '@rental-hub/api-client';
import { Notice } from '../../../components/business';
import {
  Card,
  Empty,
  ListRow,
  LoadingState,
  Note,
} from '../../../components/ui';
import { useRecruitment } from '../useRecruitment';
import { availableForViewing, type RecruitUnit } from '../recruitmentRules';
import { matchesIntent, visitSummary } from '../viewing';
import type { Lead } from './prospectData';

export function VisitMatches({
  lead,

  pick,
}: {
  lead: Lead;

  pick: (room: RecruitUnit) => void;
}) {
  const { visit } = lead;
  const rooms = useRecruitment('matching');
  const choices = useAccountAccessControllerChoices({
    query: { enabled: !!visit.region },
  });
  if (visit.region && choices.isLoading)
    return <LoadingState>正在读取公寓地址…</LoadingState>;
  if (visit.region && choices.error)
    return (
      <Notice
        message="无法读取公寓地址"
        error={choices.error}
        retry={() => void choices.refetch()}
      />
    );
  if (rooms.status === 'waiting')
    return rooms.incomplete ? (
      <Notice message="房态不完整" error={rooms.error} />
    ) : (
      <LoadingState>正在匹配房间…</LoadingState>
    );
  const addresses = new Map(
    choices.data?.data.map((a) => [a.apartmentId, a.address]),
  );
  const matches = availableForViewing(rooms.units).filter((u) =>
    matchesIntent(u, addresses.get(u.apartmentId) ?? '', visit),
  );
  return (
    <>
      <Note>
        全部授权公寓 · {visit.contactName} · {visitSummary(visit)}
      </Note>
      {!matches.length ? (
        <Empty>暂无符合意向的可带看房间，可返回修改意向。</Empty>
      ) : (
        <Card>
          {matches.map((u) => (
            <ListRow
              key={u.id}
              icon="Door"
              title={u.apartment + ' · ' + u.no}
              description={
                (u.layout || '房型待补充') +
                ' · ' +
                u.price +
                (u.rent == null ? '' : ' / 月')
              }
              tail={u.vacant ? '可出租' : '即将退租'}
              onClick={() => pick(u)}
            />
          ))}
        </Card>
      )}
    </>
  );
}
