import type { Apartment, Bill } from '@rental-hub/api-client';
import { billStatus, outstanding } from '../../data/RentalDataContext';

export function compactMoney(value: number) {
  return value >= 10000 ? `¥${(value / 1000).toFixed(1)}k` : `¥${value}`;
}

export function currentMonthBills(bills: Bill[]) {
  const month = new Date().toISOString().slice(0, 7);
  return bills.filter(
    (bill) => bill.billingDate.slice(0, 7) === month && bill.status !== 'VOID',
  );
}

/** 聚合工作台所需的真实房态与本月账款，不使用原型中的演示数字。 */
export function buildHomeStats(apartments: Apartment[], bills: Bill[]) {
  const rooms = apartments.flatMap((apartment) => apartment.rooms);
  const occupied = rooms.filter((room) => room.status === 'OCCUPIED').length;
  const monthlyBills = currentMonthBills(bills);
  const receivable = monthlyBills.reduce(
    (total, bill) => total + bill.confirmedAmount,
    0,
  );
  const received = monthlyBills.reduce(
    (total, bill) => total + bill.paidAmount,
    0,
  );
  return {
    totalRooms: rooms.length,
    occupied,
    vacant: rooms.filter((room) => room.status === 'VACANT').length,
    receivable,
    occupancy: rooms.length
      ? Math.round((occupied / rooms.length) * 1000) / 10
      : 0,
    collectionRate: receivable ? Math.round((received / receivable) * 100) : 0,
    overdue: bills.filter((bill) => billStatus(bill) === '逾期').length,
    outstanding: bills.reduce((total, bill) => total + outstanding(bill), 0),
  };
}
