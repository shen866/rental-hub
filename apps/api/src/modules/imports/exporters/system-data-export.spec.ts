import {
  Apartment,
  ApartmentOperationStatus,
  ApartmentStatus,
} from '../../apartments/entities/apartment.entity';
import {
  Meter,
  MeterScope,
  MeterType,
} from '../../apartments/entities/meter.entity';
import { Bill, BillSource, BillStatus } from '../../bills/entities/bill.entity';
import { BillCategory, BillItem } from '../../bills/entities/bill-item.entity';
import { MeterReading } from '../../bills/entities/meter-reading.entity';
import { LeaseFeeCategory } from '../../leases/entities/lease-fee.entity';
import {
  Lease,
  LeaseStatus,
  RentCycle,
} from '../../leases/entities/lease.entity';
import { buildSystemExportSheets } from './system-data-export';

const WATER_METER_ID = 'meter-water';
const POWER_METER_ID = 'meter-power';

const apartment = (overrides: Record<string, unknown> = {}): Apartment =>
  ({
    id: 'apt-1',
    name: '阳光公寓',
    address: '幸福路 1 号',
    status: ApartmentStatus.DELIVERED,
    operationStatus: ApartmentOperationStatus.NORMAL,
    floors: 6,
    rooms: [{ id: 'room-1' }, { id: 'room-2' }],
    ...overrides,
  }) as unknown as Apartment;

const lease = (overrides: Record<string, unknown> = {}): Lease =>
  ({
    id: 'lease-1',
    ref: 'ZL0001',
    roomId: 'room-1',
    tenantId: 'tenant-1',
    startDate: new Date('2026-01-01T00:00:00Z'),
    endDate: null,
    rentCycle: RentCycle.MONTHLY,
    rentAmount: 1800,
    depositAmount: 3600,
    keyDepositAmount: 200,
    waterUnitPrice: 4.5,
    powerUnitPrice: 1.2,
    status: LeaseStatus.ACTIVE,
    room: { id: 'room-1', roomNo: '0101', apartment: apartment() },
    tenant: { name: '张三', phone: '13800000000' },
    fees: [],
    ...overrides,
  }) as unknown as Lease;

const billItem = (overrides: Record<string, unknown> = {}): BillItem =>
  ({
    id: 'item-1',
    billId: 'bill-1',
    category: BillCategory.RENT,
    name: '房租',
    amount: 1800,
    periodStart: new Date('2026-02-01T00:00:00Z'),
    periodEnd: new Date('2026-03-01T00:00:00Z'),
    createdAt: new Date('2026-02-01T00:00:00Z'),
    ...overrides,
  }) as unknown as BillItem;

const bill = (overrides: Record<string, unknown> = {}): Bill =>
  ({
    id: 'bill-1',
    leaseId: 'lease-1',
    billingDate: new Date('2026-02-01T00:00:00Z'),
    dueDate: new Date('2026-02-05T00:00:00Z'),
    status: BillStatus.PAID,
    source: BillSource.PERIODIC,
    totalAmount: 1800,
    paidAmount: 1800,
    lease: lease(),
    items: [billItem()],
    ...overrides,
  }) as unknown as Bill;

const meter = (type: MeterType, id: string): Meter =>
  ({ id, scope: MeterScope.ROOM, type, roomId: 'room-1' }) as unknown as Meter;

const reading = (
  meterId: string,
  month: string,
  value: number,
  createdAt = '2026-02-01T00:00:00Z',
): MeterReading =>
  ({
    id: `reading-${meterId}-${month}`,
    meterId,
    leaseId: 'lease-1',
    month: new Date(`${month}T00:00:00Z`),
    value,
    usageOffset: 0,
    createdAt: new Date(createdAt),
  }) as unknown as MeterReading;

/** 周期账单常用水电夹具：水表/电表读数齐全（月付，出账 2026-02，上期 2026-01） */
const utilityMeters = () => [
  meter(MeterType.WATER, WATER_METER_ID),
  meter(MeterType.POWER, POWER_METER_ID),
];

const utilityReadings = () => [
  reading(WATER_METER_ID, '2026-01', 100),
  reading(WATER_METER_ID, '2026-02', 120),
  reading(POWER_METER_ID, '2026-01', 1000),
  reading(POWER_METER_ID, '2026-02', 1100),
];

describe('buildSystemExportSheets', () => {
  it('产出公寓、租约、账单三张工作表，顺序与命名固定', () => {
    const sheets = buildSystemExportSheets({
      apartments: [apartment()],
      leases: [lease()],
      bills: [bill()],
      meters: utilityMeters(),
      readings: utilityReadings(),
    });
    expect(sheets.map((sheet) => sheet.name)).toEqual(['公寓', '租约', '账单']);
  });

  it('公寓行输出状态中文文案、经营状态与房间数', () => {
    const [sheet] = buildSystemExportSheets({
      apartments: [
        apartment({
          status: ApartmentStatus.PENDING_DELIVERY,
          operationStatus: ApartmentOperationStatus.RENOVATING,
          floors: null,
        }),
      ],
      leases: [],
      bills: [],
      meters: [],
      readings: [],
    });
    expect(sheet.rows).toEqual([
      ['阳光公寓', '幸福路 1 号', '待交付', '装修中', '', 2],
    ]);
  });

  it('租约行按公寓名称与房间号排序，附加费按类型展开', () => {
    const leased = (
      apartmentName: string,
      roomNo: string,
      fee?: LeaseFeeCategory,
    ) =>
      lease({
        room: {
          id: roomNo,
          roomNo,
          apartment: apartment({ name: apartmentName }),
        },
        fees: fee ? [{ type: fee, amount: 100 }] : [],
      });
    const [, leaseSheet] = buildSystemExportSheets({
      apartments: [],
      leases: [
        leased('B公寓', '0201', LeaseFeeCategory.MANAGEMENT),
        leased('A公寓', '0102'),
        leased('A公寓', '0101'),
      ],
      bills: [],
      meters: [],
      readings: [],
    });
    expect(leaseSheet.rows.map((row) => [row[1], row[2]])).toEqual([
      ['A公寓', '0101'],
      ['A公寓', '0102'],
      ['B公寓', '0201'],
    ]);
    expect(leaseSheet.headers.slice(14, 18)).toEqual([
      '管理费',
      '网络费',
      '卫生费',
      '其他费用',
    ]);
    expect(leaseSheet.rows[0][14]).toBe('');
    expect(leaseSheet.rows[2][14]).toBe(100);
  });

  it('租约行回填租约编号、租客与状态中文文案', () => {
    const [, sheet] = buildSystemExportSheets({
      apartments: [],
      leases: [
        lease({
          endDate: new Date('2026-12-31T00:00:00Z'),
          rentCycle: RentCycle.QUARTERLY,
          status: LeaseStatus.EXPIRED,
          note: '到期未续',
        }),
      ],
      bills: [],
      meters: [],
      readings: [],
    });
    expect(sheet.rows[0]).toEqual([
      'ZL0001',
      '阳光公寓',
      '0101',
      '张三',
      '13800000000',
      '已到期',
      '2026-01-01',
      '2026-12-31',
      '季付',
      1800,
      3600,
      200,
      4.5,
      1.2,
      '',
      '',
      '',
      '',
      '到期未续',
    ]);
  });

  it('账单行输出租约编号、状态来源与基础金额，缺水电数据留空', () => {
    const [, , billSheet] = buildSystemExportSheets({
      apartments: [],
      leases: [],
      bills: [
        bill({
          lease: lease({ ref: 'ZL0007' }),
        }),
      ],
      meters: [],
      readings: [],
    });
    expect(billSheet.headers).toHaveLength(22);
    expect(billSheet.rows[0]).toEqual([
      'ZL0007',
      '2026-02-01',
      '2026-02-05',
      '已收',
      '周期账单',
      1800,
      0,
      0,
      '',
      '',
      4.5,
      '',
      '',
      '',
      1.2,
      '',
      0,
      0,
      0,
      0,
      1800,
      1800,
    ]);
  });

  it('账单行按出账引擎口径回填上期/本期读数与水电条目金额', () => {
    const [, , billSheet] = buildSystemExportSheets({
      apartments: [],
      leases: [],
      bills: [
        bill({
          items: [
            billItem(),
            billItem({
              id: 'item-water',
              category: BillCategory.UTILITY,
              name: '水费',
              amount: 90,
            }),
            billItem({
              id: 'item-power',
              category: BillCategory.UTILITY,
              name: '电费',
              amount: 120,
            }),
          ],
        }),
      ],
      meters: utilityMeters(),
      readings: utilityReadings(),
    });
    const row = billSheet.rows[0];
    expect(row.slice(8, 16)).toEqual([100, 120, 4.5, 90, 1000, 1100, 1.2, 120]);
  });

  it('押金账单条目按钥匙与否归入押金列，租金水电留空', () => {
    const [, , billSheet] = buildSystemExportSheets({
      apartments: [],
      leases: [],
      bills: [
        bill({
          source: BillSource.DEPOSIT,
          status: BillStatus.UNPAID,
          dueDate: null,
          totalAmount: 3800,
          paidAmount: 0,
          items: [
            billItem({
              id: 'item-deposit',
              category: BillCategory.DEPOSIT,
              name: '押金',
              amount: 3600,
            }),
            billItem({
              id: 'item-key',
              category: BillCategory.DEPOSIT,
              name: '钥匙押金',
              amount: 200,
            }),
          ],
        }),
      ],
      meters: [],
      readings: [],
    });
    const row = billSheet.rows[0];
    expect(row.slice(0, 8)).toEqual([
      'ZL0001',
      '2026-02-01',
      '',
      '未收',
      '押金',
      0,
      3600,
      200,
    ]);
    expect(row.slice(8, 16)).toEqual(['', '', 4.5, '', '', '', 1.2, '']);
    expect(row.slice(20)).toEqual([3800, 0]);
  });

  it('首期合并账单：租金、附加费与押金条目在同一行分别归列', () => {
    const [, , billSheet] = buildSystemExportSheets({
      apartments: [],
      leases: [],
      bills: [
        bill({
          source: BillSource.PERIODIC,
          totalAmount: 5650,
          paidAmount: 5650,
          items: [
            billItem(),
            billItem({
              id: 'item-management',
              category: BillCategory.FEE,
              name: '管理费',
              amount: 50,
            }),
            billItem({
              id: 'item-deposit',
              category: BillCategory.DEPOSIT,
              name: '房间押金',
              amount: 3600,
            }),
            billItem({
              id: 'item-key',
              category: BillCategory.DEPOSIT,
              name: '钥匙押金',
              amount: 200,
            }),
          ],
        }),
      ],
      meters: [],
      readings: [],
    });
    const row = billSheet.rows[0];
    expect(row.slice(0, 8)).toEqual([
      'ZL0001',
      '2026-02-01',
      '2026-02-05',
      '已收',
      '周期账单',
      1800,
      3600,
      200,
    ]);
    expect(row.slice(16, 22)).toEqual([50, 0, 0, 0, 5650, 5650]);
  });

  it('分项费用按条目名称前缀归列，其余费用归入其他费用', () => {
    const [, , billSheet] = buildSystemExportSheets({
      apartments: [],
      leases: [],
      bills: [
        bill({
          items: [
            billItem(),
            billItem({
              id: 'item-management',
              category: BillCategory.FEE,
              name: '管理费',
              amount: 50,
            }),
            billItem({
              id: 'item-network',
              category: BillCategory.FEE,
              name: '网费',
              amount: 30,
            }),
            billItem({
              id: 'item-sanitation',
              category: BillCategory.FEE,
              name: '卫生费',
              amount: 10,
            }),
            billItem({
              id: 'item-elevator',
              category: BillCategory.FEE,
              name: '电梯费',
              amount: 40,
            }),
          ],
        }),
      ],
      meters: [],
      readings: [],
    });
    expect(billSheet.rows[0].slice(16, 20)).toEqual([50, 30, 10, 40]);
  });

  it('季付账单的上期读数前推一个付款周期取值', () => {
    const [, , billSheet] = buildSystemExportSheets({
      apartments: [],
      leases: [],
      bills: [bill({ lease: lease({ rentCycle: RentCycle.QUARTERLY }) })],
      meters: utilityMeters(),
      readings: utilityReadings(),
    });
    const row = billSheet.rows[0];
    expect(row[8]).toBe('');
    expect(row[9]).toBe(120);
    expect(row[12]).toBe('');
    expect(row[13]).toBe(1100);
  });

  it('软删条目不参与导出，同月重复读数取最近录入', () => {
    const [, , billSheet] = buildSystemExportSheets({
      apartments: [],
      leases: [],
      bills: [
        bill({
          items: [
            billItem(),
            billItem({
              id: 'item-deleted',
              category: BillCategory.FEE,
              name: '管理费',
              amount: 999,
              deletedAt: new Date('2026-03-01T00:00:00Z'),
            }),
          ],
        }),
      ],
      meters: utilityMeters(),
      readings: [
        reading(WATER_METER_ID, '2026-02', 999, '2026-01-01T00:00:00Z'),
        ...utilityReadings(),
      ],
    });
    const row = billSheet.rows[0];
    expect(row[16]).toBe(0);
    expect(row[9]).toBe(120);
  });
});
