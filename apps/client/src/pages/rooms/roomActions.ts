import type { Action } from '../../components/ui';
import type { RoomPageProps } from './detail/roomViews';
import type { RoomDetailData } from './useRoomDetails';

type Navigation = Pick<
  RoomPageProps,
  'go' | 'openLease' | 'calendar' | 'openRecords'
>;

function action<T extends string>(
  label: T,
  icon: Action['icon'],
  navigate: (name: T) => void,
): Action {
  return {
    id: icon + ':' + label,
    label,
    icon,
    onClick: () => navigate(label),
  };
}

/** 收款优先于临时收费，退房结算优先于续租。 */
function leaseActions(
  data: RoomDetailData,
  openLease: Navigation['openLease'],
) {
  const {
    day,
    charges,
    manageLease,
    lease: { data: lease },
  } = data;
  const open = (name: string) => openLease(day.leaseId, name);
  const items = [action('租约详情', 'File', open)];
  if (charges?.totalDueAmount && data.collectPayment)
    items.push(action('登记收款', 'Charge', open));
  else if (charges && data.manageBills)
    items.push(action('临时收费', 'Charge', open));

  if (!manageLease) return items;
  const canCheckout =
    day.plan === 'CHECKOUT' && day.fulfillment !== 'PENDING_MOVE_IN';
  const canRenew =
    lease?.canSettle &&
    lease.status === 'ACTIVE' &&
    !lease.hasExpired &&
    lease.endDate &&
    !lease.plannedTransferRoomId;
  if (canCheckout) items.push(action('退房结算', 'Receipt', open));
  else if (canRenew) items.push(action('办理续租', 'File', open));
  return items;
}

/** 预订未加载时仍保留预订占用，避免误显示空房入口。 */
function rentalActions(data: RoomDetailData, { go, openLease }: Navigation) {
  const { day, leased, reserved, repair, manageLease } = data;
  if (leased && day.leaseId && data.viewLease)
    return leaseActions(data, openLease);
  if (reserved) {
    if (!data.booking) return [];
    const items = [action('预订详情', 'Book', go)];
    if (manageLease && !repair && day.signing === 'BOOKING_ONLY')
      items.push(action('办理签约', 'Sign', go));
    return items;
  }
  if (leased || repair || !manageLease || day.operation !== 'OPERATING')
    return [];
  const items = [
    data.visit
      ? action('带看安排', 'Visit', () => go('带看详情', data.visit))
      : action('安排带看', 'Visit', go),
  ];
  if (day.signing === 'DIRECT') {
    items.push(action('新增预订', 'Book', go), action('直接签约', 'Sign', go));
  }
  return items;
}

/** 房间通用操作排在当前租住业务之后。 */
export function roomActions(data: RoomDetailData, navigation: Navigation) {
  const { go, openRecords, calendar } = navigation;
  const items = rentalActions(data, navigation);
  if (data.canRecord) items.push(action('水电抄表', 'Meter', go));
  if (data.viewBills)
    items.push(action('抄表记录', 'MeterLog', () => openRecords()));
  if (data.viewRepairs) items.push(action('处理工单', 'Wrench', go));
  else if (data.manageOrders) items.push(action('报修', 'Wrench', go));
  items.push(action('房源日历', 'Calendar', () => calendar()));
  if (data.viewLease)
    items.push(action('办理记录', 'History', () => go('租住与办理记录')));
  if (data.viewLedger)
    items.push(action('经营分析', 'Histogram', () => go('房间经营分析')));
  return items;
}
