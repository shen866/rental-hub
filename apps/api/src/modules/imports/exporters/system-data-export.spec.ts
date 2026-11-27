import { HistoryExcelParser } from '../parsers/history-excel.parser';
import { migrationRows } from './system-data-export';
import type { MasterLease } from '../../master-leases/entities/master-lease.entity';
import type { Lease } from '../../leases/entities/lease.entity';
import type { Bill } from '../../bills/entities/bill.entity';

it('迁移导出使用模板表头，回读后保留来源租约编号、房号及未结金额', () => {
  const contract = {
    id: 'contract',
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
    name: '租金',
    totalAmount: 1200,
    confirmedAmount: 1100,
    paidAmount: 800,
    dueDate: new Date('2026-08-15'),
  } as Bill;
  const parser = new HistoryExcelParser();
  const rows = migrationRows([contract], [], [lease], [], [bill], [], []);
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
  expect(book.Sheets['公寓台账'].A1.v).toBe('* 公寓编号');
  const parsed = parser.parseMigrationWorkbook(exported);
  expect(parsed.leases[0]).toMatchObject({
    newLeaseRef: 'ZL0008',
    roomNo: '001',
    apartmentCode: 'a1',
  });
  expect(parsed.openingBills?.[0]).toMatchObject({
    leaseRef: 'ZL0008',
    amount: 1100,
    settledAmount: 800,
  });
});
