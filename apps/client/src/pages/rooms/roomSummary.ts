import { money } from '../../lib/money';
import type { RoomDetailData } from './useRoomDetails';

type SummaryRow = [label: string, value: string | undefined];

/** 未出租的房间优先展示阻塞出租的维修事项，保留第二行的预订或带看时间。 */
export function contactRow({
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
export function scheduleRow(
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

export function formatAmount(amount?: number) {
  return amount == null ? undefined : money(amount);
}
