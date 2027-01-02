import { NotFoundException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { businessToday } from '../../common/utils/date.util';
import { operatingRoomsSql } from '../apartments';
import { reportingOccupants } from '../leases';
import {
  leaseRentOn,
  monthlyLeaseAmount,
} from '../leases/entities/lease.entity';
import { depositEvidenceSql } from '../deposit-accounts';
import { operatingOrdersSql } from '../work-orders';
import { roomDebtSql, billEvidenceSql, paymentEvidenceSql } from '../bills';
import { repairExpensesSql, expenseEvidenceSql } from '../expenses';
import type { OperatingRoomDto, EvidenceDto } from './dto/ledger-response.dto';

export async function operatingRooms(
  manager: EntityManager,
  id: string,
  includeEvidence: boolean,
): Promise<OperatingRoomDto[]> {
  const rooms = await manager.query<(OperatingRoomDto & { id: string })[]>(
    `SELECT r.*,d.ids bills, ARRAY(SELECT e.id FROM (${operatingOrdersSql}) o JOIN (${repairExpensesSql}) e ON e."sourceWorkOrderId"=o.id WHERE o."roomId"=r.id ORDER BY e.id) repairs, coalesce(d.due,0) due, EXISTS(SELECT FROM (${operatingOrdersSql}) w WHERE w."roomId"=r.id AND w.status<>'COMPLETED') maintenance FROM (${operatingRoomsSql}) r LEFT JOIN (${roomDebtSql}) d ON d."roomId"=r.id ORDER BY r.floor,r."roomNo",r.id`,
    [id],
  );
  const occupied = new Map(
    (
      await reportingOccupants(
        manager,
        rooms.map((r) => r.id),
      )
    ).map((l) => [l.roomId, l]),
  );
  const today = businessToday();
  return rooms.map((r) => {
    const lease = occupied.get(r.id);
    return {
      roomNo: r.roomNo,
      ...(includeEvidence ? { bills: r.bills ?? [], repairs: r.repairs } : {}),
      floor: r.floor ?? undefined,
      status: r.status,
      maintenance: r.maintenance,
      due: r.due,
      vacantSince: r.vacantSince
        ? businessToday(new Date(r.vacantSince))
        : undefined,
      ...(lease
        ? {
            monthly: monthlyLeaseAmount(
              lease,
              today,
              leaseRentOn(lease, today),
            ),
            start: String(lease.startDate).slice(0, 10),
            end: lease.endDate ? String(lease.endDate).slice(0, 10) : undefined,
          }
        : {}),
    };
  });
}

const adjustments = {
  REDUCTION: '减免',
  SUPPLEMENT: '补收',
  REFUND: '退款调整',
};
type Adjustment = keyof typeof adjustments;
type Line = {
  adjustment?: Adjustment;
  changes?: Partial<Record<Adjustment, number>>;
  rent?: [number, number];
  losses?: {
    action: string;
    total: number;
    paid: number;
    recovered?: number;
  }[];
  roomNo: string;
  day: string;
  category: string;
  total: string;
  paid: string;
  surplus: string;
  refunds: string;
  status: string;
  sourceWorkOrderId?: string;
  billKind: string;
  source: string;
  due: string;
  payment_day: string;
  amount: string;
  offset_amount: string;
};
function billChanges(line: Line) {
  const lines: string[] = [];
  if (line.rent) {
    const [before, after] = line.rent;
    lines.push(
      '调租 · 登记时每期 ¥' +
        before.toFixed(2) +
        ' → 本期约定 ¥' +
        after.toFixed(2),
    );
  }
  if (line.adjustment && adjustments[line.adjustment])
    lines.push(adjustments[line.adjustment] + '差额单');
  if (line.changes) {
    let cents = Math.round(Number(line.total) * 100);
    for (const [key, label] of Object.entries(adjustments)) {
      const delta = line.changes[key as Adjustment];
      if (delta == null) continue;
      cents += Math.round(delta * 100);
      lines.push(label + '差额 ¥' + delta.toFixed(2));
    }
    lines.push(
      '含有效调整的应收 ¥' + line.total + ' → ¥' + (cents / 100).toFixed(2),
    );
  }
  for (const loss of line.losses ?? []) {
    if (loss.total == null || loss.paid == null) continue;
    const remaining = (Number(loss.total) - Number(loss.paid)).toFixed(2);
    if (loss.action === 'WRITE_OFF')
      lines.push('核销 · 待收 ¥' + remaining + ' → ¥0.00');
    if (loss.action === 'RESTORE')
      lines.push('恢复核销 · 待收 ¥0.00 → ¥' + remaining);
    if (loss.action === 'WRITE_OFF_RECOVERY' && loss.recovered != null)
      lines.push(
        '追缴 · 核销余额 ¥' +
          remaining +
          ' → ¥' +
          (Number(loss.total) - Number(loss.recovered)).toFixed(2),
      );
  }
  return lines;
}

export async function evidence(
  manager: EntityManager,
  apt: string,
  kind: string,
  id: string,
  copy: boolean,
): Promise<EvidenceDto> {
  if (kind === 'deposit') {
    const [record] = await manager.query<
      { roomNo: string | null; movement: string; amount: string }[]
    >(depositEvidenceSql, [apt, id]);
    if (!record) throw new NotFoundException();
    const titles: Record<string, string> = {
      CHARGE: '收取',
      DEDUCT: '抵扣',
      REFUND: '退还',
      PAY: '支付',
      RECOVER: '收回',
    };
    return {
      label: record.roomNo ? record.roomNo + ' 房 · 租客押金' : '房东押金',
      lines: [titles[record.movement] + ' ¥' + record.amount],
      copyAllowed: false,
    };
  }
  const sql =
    kind === 'expense'
      ? expenseEvidenceSql
      : kind === 'payment'
        ? paymentEvidenceSql
        : kind === 'bill'
          ? billEvidenceSql
          : null;
  if (!sql) throw new NotFoundException();
  const rows = await manager.query<Line[]>(sql, [apt, id]);
  const first = rows[0];
  if (!first) throw new NotFoundException();
  if (kind === 'expense') {
    const rooms = first.sourceWorkOrderId
      ? await manager.query<{ roomNo: string }[]>(
          `SELECT r."roomNo" FROM (${operatingRoomsSql}) r JOIN (${operatingOrdersSql}) w ON w."roomId"=r.id WHERE w.id=$2 ORDER BY r."roomNo"`,
          [apt, first.sourceWorkOrderId],
        )
      : [];
    const label = first.sourceWorkOrderId
      ? '维修支出 ' + rooms.map((r) => r.roomNo).join('、')
      : first.billKind === 'UTILITY'
        ? '房东水电'
        : first.source === 'MANUAL'
          ? '日常支出'
          : first.source === 'DEPOSIT'
            ? '房东押金'
            : '房东租金';
    return {
      label,
      copyAllowed: copy,
      lines: [
        '账期起始 ' + first.day + ' · 到期 ' + first.due,
        '应付 ¥' + first.total + ' · 累计实付 ¥' + first.paid,
        first.status === 'VOID'
          ? '已作废'
          : '当前差额 ¥' +
            (
              Number(first.total) -
              Number(first.paid) -
              Number(first.offset_amount)
            ).toFixed(2),
        ...rows
          .filter((r) => r.payment_day)
          .map((r) => r.payment_day + ' · 付款变动 ¥' + r.amount),
      ],
    };
  }
  const category = (value: string) =>
    value === 'RENT'
      ? '房租'
      : value === 'UTILITY'
        ? '水电'
        : value === 'DEPOSIT'
          ? '押金'
          : '其他费用';
  return {
    label:
      first.roomNo +
      ' 房 · ' +
      (kind === 'payment' ? '原收款及分摊' : category(first.category)),
    copyAllowed: false,
    lines:
      kind === 'payment'
        ? [
            '原收款 ¥' + first.total,
            '当前未分摊 ¥' + first.surplus + ' · 累计退款 ¥' + first.refunds,
            ...rows
              .filter((r) => r.day)
              .map(
                (r) =>
                  r.day + ' · ' + category(r.category) + ' 分摊 ¥' + r.paid,
              ),
          ]
        : [
            '账期起始 ' + first.day,
            ...billChanges(first),
            '应收 ¥' + first.total + ' · 已抵扣及收取 ¥' + first.paid,
            first.status === 'WRITTEN_OFF'
              ? '已核销'
              : '当前差额 ¥' +
                (Number(first.total) - Number(first.paid)).toFixed(2),
          ],
  };
}
