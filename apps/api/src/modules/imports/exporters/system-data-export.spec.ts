import { Room } from '../../apartments/entities/room.entity';
import { unzipSync } from 'fflate';
import { apartmentArchive } from './apartment-archive';
import { HistoryExcelParser } from '../parsers/history-excel.parser';
import { migrationRows } from './system-data-export';
import type { MasterLease } from '../../master-leases/entities/master-lease.entity';
import type { Lease } from '../../leases/entities/lease.entity';
import { BillStatus, type Bill } from '../../bills/entities/bill.entity';

it('迁移导出使用模板表头，回读后保留房号及已结清账单', () => {
  const contract = {
    id: 'contract',
    takenOverAt: new Date('2026-08-14T16:00:00Z'),
    apartmentId: 'a1',
    apartment: { id: 'a1', name: '公寓' },
    landlord: { name: '房东' },
  } as MasterLease;
  const lease = {
    id: 'lease',
    ref: 'ZL0008',
    masterLeaseId: 'contract',
    room: { roomNo: '001' },
    tenant: { name: '李四' },
    deposits: [],
    fees: [],
  } as unknown as Lease;
  const bill = {
    leaseId: 'lease',
    category: 'RENT',
    name: '十一月房租',
    totalAmount: 1200,
    confirmedAmount: 1100,
    paidAmount: 800,
    dueDate: new Date('2026-08-15'),
  } as Bill;
  const parser = new HistoryExcelParser();
  const rows = migrationRows(
    [contract],
    [
      Object.assign(new Room(), {
        apartmentId: 'a1',
        roomNo: '002',
        vacantSince: new Date('2026-08-14T16:00:00Z'),
      }),
    ],
    [lease],
    [],
    [bill, { ...bill, paidAmount: 1100, status: BillStatus.PAID }],
    [],
    [],
  );
  expect(rows.apartments[0].takenOverOn).toBe('2026-08-15');
  expect(rows.rooms?.[0].vacantSince).toBe('2026-08-15');
  const exported = parser.buildMigrationWorkbook(rows);
  const book = parser.readWorkbook(exported);
  const template = parser.readWorkbook(parser.buildMigrationTemplate());
  expect(book.SheetNames).toEqual(template.SheetNames);
  for (const name of book.SheetNames) {
    for (const address of Object.keys(template.Sheets[name]).filter((key) =>
      /^[A-Z]+1$/.test(key),
    )) {
      expect(book.Sheets[name][address].v).toBe(
        template.Sheets[name][address].v,
      );
    }
  }
  expect(book.Sheets['公寓台账'].A1.v).toContain('填写说明');
  const parsed = parser.parseMigrationWorkbook(exported);
  expect(parsed.leases[0]).toMatchObject({
    roomNo: '001',
    apartmentCode: 'a1',
  });
  expect(parsed.openingBills).toHaveLength(1);
  expect(parsed.openingBills?.[0]).toMatchObject({
    roomNo: '001',
    billType: '租金',
    sourceBillName: '十一月房租',
    amount: 1100,
    settledAmount: 1100,
  });
});

it('同号房间随所属公寓分别导出，重名公寓保留两个文件', () => {
  const parser = new HistoryExcelParser();
  const codes = ['A', 'B'];
  const rows = {
    apartments: codes.map((apartmentCode) => ({
      rowNumber: 2,
      apartmentCode,
      apartmentName: '公寓',
    })),
    rooms: codes.map((apartmentCode) => ({
      rowNumber: 2,
      apartmentCode,
      roomNo: '101',
    })),
    leases: codes.map((apartmentCode) => ({
      rowNumber: 2,
      apartmentCode,
      roomNo: '101',
      tenantName: apartmentCode,
    })),
    openingBills: codes.map((apartmentCode) => ({
      rowNumber: 2,
      apartmentCode,
      roomNo: '101',
      billType: apartmentCode,
    })),
  };
  const files = unzipSync(
    apartmentArchive(rows, (group) => parser.buildMigrationWorkbook(group)),
  );
  expect(Object.keys(files)).toHaveLength(2);
  Object.values(files).forEach((file, index) => {
    const parsed = parser.parseMigrationWorkbook(Buffer.from(file));
    expect(parsed.apartments).toEqual([
      expect.objectContaining({ apartmentName: '公寓' }),
    ]);
    expect(parsed.rooms).toEqual([expect.objectContaining({ roomNo: '101' })]);
    expect(parsed.leases).toEqual([
      expect.objectContaining({ tenantName: codes[index] }),
    ]);
    expect(parsed.openingBills).toEqual([
      expect.objectContaining({ billType: codes[index] }),
    ]);
  });
});
