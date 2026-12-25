import { useScope } from '../../../auth/useScope';
import { SummaryActions } from '../../../components/business';
import {
  ActionGrid,
  Info,
  ListRow,
  Note,
  type Action,
} from '../../../components/ui';
import { RoomBrief } from '../RoomBrief';
import {
  localTime,
  type ProspectProps,
  useProspectRoom,
  prospectAction,
} from './prospectData';

/** 展示待带看的房间及已约时段。 */
export function ViewingRoom({
  room,
  profile,
  visits = [],
  go,
}: Pick<ProspectProps, 'room' | 'profile' | 'visits' | 'go'>) {
  const { can } = useScope();
  const { title, roomDescription, rent } = useProspectRoom(room, profile);
  const id = room.apartmentId;
  const manage = can(id, 'lease:manage');
  const day = room.days[0];
  const free = day.signing === 'DIRECT';
  const items: Action[] = [];
  if (manage)
    items.push(
      prospectAction('newVisit', '安排带看', 'Visit', () => go('newVisit')),
    );
  if (free && manage)
    items.push(
      prospectAction('newBooking', '新增预订', 'Book', () => go('newBooking')),
      prospectAction('directSign', '直接签约', 'Sign', () => go('directSign')),
    );

  return (
    <>
      <RoomBrief
        actions={
          <SummaryActions
            name="房间"
            view={can(id, 'room:view') ? () => go('roomDetails') : null}
            edit={
              can(id, 'room:view') && can(id, 'room:manage')
                ? () => go('editRoom')
                : undefined
            }
          />
        }
        title={title}
        description={roomDescription}
      />
      <div>
        <Info label="挂牌月租">{rent}</Info>
        <Info label="房间状态">
          {free
            ? '可出租'
            : day.planDate
              ? day.planDate.slice(5) + ' 退房'
              : day.endDate?.slice(5) + ' 到期'}
        </Info>
        {!free && <Note>实际腾房后才可预订和签约。</Note>}
        <ActionGrid items={items} />
      </div>
      {visits.map((v) => (
        <ListRow
          key={v.id}
          icon="Visit"
          title={title}
          tail="带看"
          description={
            v.contactName +
            ' · ' +
            localTime(v.startsAt).slice(5).replace('T', ' ')
          }
          onClick={() => go('visitDetails', v)}
        />
      ))}
    </>
  );
}
