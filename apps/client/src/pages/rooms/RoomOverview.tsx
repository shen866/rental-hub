import { DeleteRooms } from './DeleteRooms';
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
import type { WorkspaceRoomDto } from '@rental-hub/api-client';
import type { RoomDetailData } from './useRoomDetails';
import type { RoomNavigation } from './detail/roomViews';
import { roomActions } from './roomActions';
import { roomSpec } from './roomFacts';
import { contactRow, scheduleRow, formatAmount } from './roomSummary';

/** 展示当前房态、挂牌租金和可办理的操作。 */
export function RoomOverview({
  room,
  data,
  go,
  openLease,
  calendar,
  close,
  openRecords,
}: RoomNavigation & {
  room: WorkspaceRoomDto;
  data: RoomDetailData;
  close: () => void;
}) {
  const { can, label } = useScope();
  const title =
    label(room.apartmentId, room.apartmentName) + ' · ' + room.roomNo;
  const edit =
    can(room.apartmentId, 'room:manage') && data.profile.data
      ? () => go('editRoom')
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
                  <Notice
                    message={profile.error ? undefined : '正在读取房间资料…'}
                    error={profile.error}
                  />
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
            onClick={() => go('visitDetails', v)}
          />
        ))}
      {repair && (
        <Notice message="维修工单尚未验收，暂不能安排带看、预订或签约。" />
      )}
      <ActionGrid items={items}>
        <DeleteRooms
          trigger="grid"
          apartmentId={room.apartmentId}
          rooms={[{ id: room.roomId, no: room.roomNo }]}
          done={close}
        />
      </ActionGrid>
    </div>
  );
}
