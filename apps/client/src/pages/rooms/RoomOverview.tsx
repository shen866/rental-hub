import { useScope } from '../../auth/useScope';
import {
  DetailSummary,
  RoomMarkers,
  RoomStatusTag,
  SummaryActions,
  LeaseAmounts,
  Notice,
} from '../../components/business';
import { ActionGrid, Flex, Info, ListRow } from '../../components/ui';
import { money } from '../../lib/money';
import { roomAppearance } from './status';
import type { RoomPageProps } from './detail/roomViews';
import { roomActions } from './roomActions';
import type { RoomDetailData } from './useRoomDetails';
import { roomSpec } from './useInventory';

type SummaryRow = [label: string, value: string | undefined];

/** 展示当前房态、挂牌租金和可办理的操作。 */
export function RoomOverview({
  room,
  data,
  go,
  openLease,
  calendar,
  openRecords,
}: RoomPageProps) {
  const { can, label } = useScope();
  const title =
    label(room.apartmentId, room.apartmentName) + ' · ' + room.roomNo;
  const edit =
    can(room.apartmentId, 'room:manage') && data.profile.data
      ? () => go('编辑房间')
      : undefined;
  const items = roomActions(data, { go, openLease, calendar, openRecords });
  const { leased, repair, activeVisits, profile, charges } = data;
  const { tone, badge, markers } = roomAppearance(data.day, !!data.visit);
  const rows = [contactRow(data), scheduleRow(data, badge)];
  const rent = profile.data?.targetRent;
  const listedRent = rent == null ? '待定价' : money(rent);
  return (
    <div>
      <DetailSummary
        actions={
          <SummaryActions
            name="房间"
            edit={edit}
            view={
              <div>
                <Info label="房间">{title}</Info>
                <Info label="楼层">{room.floor} 层</Info>
                <Info label="房态">
                  {[badge, markers].filter(Boolean).join(' · ')}
                </Info>
                {profile.data ? (
                  <>
                    <Info label="房型">{roomSpec(profile.data)}</Info>
                    <Info label="挂牌月租">{listedRent}</Info>
                  </>
                ) : (
                  <Notice message="正在读取房间资料…" error={profile.error} />
                )}
              </div>
            }
          />
        }
        kind="unit"
        title={title}
        description={roomSpec(profile.data)}
        icon="Door"
        tag={
          <>
            <RoomStatusTag tone={tone}>{badge}</RoomStatusTag>
            <RoomMarkers markers={markers} />
          </>
        }
      >
        {rows.map(([label, value]) => (
          <Flex
            key={label}
            align="center"
            justify="space-between"
            data-summary-row=""
          >
            {label}
            <b>{value}</b>
          </Flex>
        ))}
        {leased && rent != null && (
          <Flex align="center" justify="space-between" data-summary-row="">
            挂牌月租<b>{listedRent}</b>
          </Flex>
        )}
        {leased ? (
          <LeaseAmounts
            monthlyRent={formatAmount(charges?.monthlyRent)}
            deposit={
              data.viewDeposit ? formatAmount(charges?.balance) : undefined
            }
            outstanding={formatAmount(charges?.totalDueAmount)}
          />
        ) : (
          <Flex
            align="center"
            justify="space-between"
            className="tw:border-t tw:border-inverse/20 tw:pt-md"
          >
            <span>挂牌月租</span>
            <b className="tw:text-subtitle">{listedRent}</b>
          </Flex>
        )}
      </DetailSummary>
      {activeVisits.length > 1 &&
        !repair &&
        activeVisits.map((v) => (
          <ListRow
            key={v.id}
            title={v.contactName}
            description={new Date(v.startsAt).toLocaleString('zh-CN', {
              timeZone: 'Asia/Shanghai',
              dateStyle: 'short',
              timeStyle: 'short',
            })}
            icon="Visit"
            onClick={() => go('带看详情', v)}
          />
        ))}
      <ActionGrid items={items} />
      {repair && (
        <Notice message="维修工单尚未验收，暂不能安排带看、预订或签约。" />
      )}
    </div>
  );
}

/** 未出租的房间优先展示阻塞出租的维修事项，保留第二行的预订或带看时间。 */
function contactRow({
  repair,
  leased,
  reserved,
  repairs,
  lease,
  booking,
  visit,
}: RoomDetailData): SummaryRow {
  if (repair && !leased) {
    const issues = repairs
      ?.filter((order) => order.affectsRental)
      .map((order) => order.description)
      .join('、');
    return ['维修事项', issues || '维修中'];
  }
  if (leased) return ['租客', lease.data?.tenant.name ?? '—'];
  if (reserved) return ['预订人', booking?.contactName ?? '—'];
  if (visit) return ['意向租客', visit.contactName ?? '暂无租客'];
  return ['租客', '暂无租客'];
}

/** 日期与字段名一起选择，租约读取期间仍显示租期占位。 */
function scheduleRow(
  {
    leased,
    reserved,
    lease: { data: lease },
    booking,
    visit,
    repair,
  }: RoomDetailData,
  badge: string,
): SummaryRow {
  if (leased) {
    if (!lease) return ['租期', '—'];
    const end = lease.endDate?.slice(0, 10) ?? '不定期';
    return ['租期', lease.startDate.slice(0, 10) + ' 至 ' + end];
  }
  if (reserved) return ['预计入住', booking?.checkInDate];
  if (visit)
    return [
      '带看时间',
      new Date(visit.startsAt).toLocaleString('zh-CN', {
        timeZone: 'Asia/Shanghai',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }),
    ];
  return ['房间状态', repair ? '维修中' : badge];
}

function formatAmount(amount?: number) {
  return amount == null ? undefined : money(amount);
}
