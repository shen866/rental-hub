import { NotFoundException } from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { dateKeyOf } from '../../common/utils/date.util';

dayjs.extend(utc);

export function overlapsPeriod(
  contractStart: Date,
  contractEnd: Date | null,
  start: Date,
  end: Date,
) {
  return (
    dayjs.utc(contractStart).isBefore(end, 'day') &&
    (!contractEnd || !dayjs.utc(contractEnd).isBefore(start, 'day'))
  );
}

/** 账单用日历日期，收付与押金流水按上海零点切月。 */
export function resolvePeriod(period: string) {
  const parsed = dayjs.utc(`${period}-01`, 'YYYY-MM-DD', true);
  if (!parsed.isValid() || parsed.format('YYYY-MM') !== period)
    throw new NotFoundException('账期格式应为 YYYY-MM');
  const next = parsed.add(1, 'month');
  return {
    start: parsed.toDate(),
    end: next.toDate(),
    cashStart: new Date(dateKeyOf(parsed.toDate()) + 'T00:00:00+08:00'),
    cashEnd: new Date(dateKeyOf(next.toDate()) + 'T00:00:00+08:00'),
  };
}

export function inPeriod(date: Date, start: Date, end: Date) {
  const day = dayjs.utc(date);
  return day.isBefore(end, 'day') && !day.isBefore(startOfMonth(start), 'day');
}
export function startOfMonth(date: Date) {
  return dayjs.utc(date).startOf('month');
}
