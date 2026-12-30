import { type LeasePanel } from '../leases/leasePanels';
import type { Action } from '../../components/ui';
import type { RoomNavigation as Navigation } from './detail/roomViews';
import type { RoomDetailData } from './useRoomDetails';

function action(
  id: string,
  label: string,
  icon: Action['icon'],
  onClick: () => void,
): Action {
  return {
    id,
    label,
    icon,
    onClick,
    primary: id === 'collect' || id === 'bookingSign' || id === 'checkout',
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
  const open = (name: LeasePanel) => openLease(day.leaseId, name);
  const items = [
    action('leaseDetails', '租约详情', 'File', () => open('home')),
  ];
  if (charges?.totalDueAmount && data.collectPayment)
    items.push(action('collect', '登记收款', 'Charge', () => open('collect')));
  else if (charges && data.manageBills)
    items.push(
      action('charge', '临时收费', 'Charge', () => open('incidental')),
    );

  if (!manageLease) return items;
  const canCheckout =
    day.plan === 'CHECKOUT' && day.fulfillment !== 'PENDING_MOVE_IN';
  const canRenew =
    lease?.canSettle &&
    lease.status === 'ACTIVE' &&
    !lease.hasExpired &&
    lease.endDate &&
    !lease.plannedTransferRoomId;
  if (canCheckout)
    items.push(
      action('checkout', '退房结算', 'Receipt', () => open('checkout')),
    );
  else if (canRenew)
    items.push(action('renew', '办理续租', 'File', () => open('renew')));
  return items;
}

/** 预订未加载时仍保留预订占用，避免误显示空房入口。 */
function rentalActions(data: RoomDetailData, { go, openLease }: Navigation) {
  const { day, leased, reserved, repair, manageLease } = data;
  if (leased && day.leaseId && data.viewLease)
    return leaseActions(data, openLease);
  if (reserved) {
    if (!data.booking) return [];
    const items = [
      action('bookingDetails', '预订详情', 'Book', () => go('bookingDetails')),
    ];
    if (manageLease && !repair && day.signing === 'BOOKING_ONLY')
      items.push(
        action('bookingSign', '办理签约', 'Sign', () => go('bookingSign')),
      );
    return items;
  }
  if (leased || repair || !manageLease || day.operation !== 'OPERATING')
    return [];
  const items = [
    data.visit
      ? action('visitDetails', '带看安排', 'Visit', () =>
          go('visitDetails', data.visit),
        )
      : action('newVisit', '安排带看', 'Visit', () => go('newVisit')),
  ];
  if (day.signing === 'DIRECT') {
    items.push(
      action('newBooking', '新增预订', 'Book', () => go('newBooking')),
      action('directSign', '直接签约', 'Sign', () => go('directSign')),
    );
  }
  return items;
}

/** 房间通用操作排在当前租住业务之后。 */
export function roomActions(data: RoomDetailData, navigation: Navigation) {
  const { go, openRecords, calendar } = navigation;
  const items = rentalActions(data, navigation);
  if (data.canRecord)
    items.push(
      action('meterReading', '水电抄表', 'Meter', () => go('meterReading')),
    );
  if (data.viewBills)
    items.push(
      action('meterHistory', '抄表记录', 'MeterLog', () => openRecords()),
    );
  if (data.viewRepairs)
    items.push(action('orders', '处理工单', 'Wrench', () => go('orders')));
  else if (data.manageOrders)
    items.push(action('repair', '报修', 'Wrench', () => go('repair')));
  items.push(action('calendar', '房源日历', 'Calendar', () => calendar()));
  if (data.viewLease)
    items.push(action('records', '办理记录', 'History', () => go('records')));
  if (data.viewLedger)
    items.push(
      action('analysis', '经营分析', 'Histogram', () => go('analysis')),
    );
  return items;
}
