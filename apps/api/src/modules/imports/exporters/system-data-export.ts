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
  CYCLE_MONTHS,
  Lease,
  LeaseStatus,
  RentCycle,
} from '../../leases/entities/lease.entity';
import {
  dateKeyOf,
  monthKeyOf,
  monthOf,
  monthShift,
} from '../../../common/utils/date.util';
import { addMoney } from '../../../common/utils/money.util';
import type { ExportSheetSpec } from '../parsers/history-excel.parser';

/** 系统数据导出的数据集：公寓、租约、账单各自全量，账单需含条目与租约关系 */
export interface SystemExportData {
  apartments: Apartment[];
  leases: Lease[];
  bills: Bill[];
  /** 账单涉及房间的分表，供回溯出账读数 */
  meters: Meter[];
  /** 账单涉及租约的抄表读数，供回溯出账上期/本期读数 */
  readings: MeterReading[];
}

/** 公寓合同状态中文文案（与前端枚举标签一致） */
const APARTMENT_STATUS_LABEL: Record<ApartmentStatus, string> = {
  [ApartmentStatus.DRAFT]: '草稿',
  [ApartmentStatus.PENDING_DELIVERY]: '待交付',
  [ApartmentStatus.DELIVERY_OVERDUE]: '交付逾期',
  [ApartmentStatus.DELIVERED]: '已交付',
  [ApartmentStatus.TERMINATED]: '已解约',
};

/** 公寓经营状态中文文案 */
const APARTMENT_OPERATION_STATUS_LABEL: Record<
  ApartmentOperationStatus,
  string
> = {
  [ApartmentOperationStatus.NORMAL]: '正常',
  [ApartmentOperationStatus.RENOVATING]: '装修中',
};

/** 租约状态中文文案 */
const LEASE_STATUS_LABEL: Record<LeaseStatus, string> = {
  [LeaseStatus.DRAFT]: '草稿',
  [LeaseStatus.ACTIVE]: '生效中',
  [LeaseStatus.TERMINATING]: '退租中',
  [LeaseStatus.EXPIRED]: '已到期',
  [LeaseStatus.RENEWED]: '已续租',
  [LeaseStatus.TERMINATED]: '已终止',
};

/** 付款周期中文文案 */
const RENT_CYCLE_LABEL: Record<RentCycle, string> = {
  [RentCycle.MONTHLY]: '月付',
  [RentCycle.QUARTERLY]: '季付',
  [RentCycle.YEARLY]: '年付',
};

/** 账单状态中文文案 */
const BILL_STATUS_LABEL: Record<BillStatus, string> = {
  [BillStatus.REFUND_PENDING]: '待退款',
  [BillStatus.UNVERIFIED]: '待核实',
  [BillStatus.UNPAID]: '未收',
  [BillStatus.PENDING]: '待抄表',
  [BillStatus.PAID]: '已收',
  [BillStatus.VOID]: '已作废',
  [BillStatus.WRITTEN_OFF]: '已核销',
};

/** 账单来源中文文案 */
const BILL_SOURCE_LABEL: Record<BillSource, string> = {
  [BillSource.HISTORY]: '历史账单',
  [BillSource.PERIODIC]: '周期账单',
  [BillSource.SETTLEMENT]: '退租结算',
  [BillSource.DEPOSIT]: '押金',
};

/** 租约附加费列：类型 → 表头，列序即导出顺序 */
const FEE_COLUMNS: { type: LeaseFeeCategory; header: string }[] = [
  { type: LeaseFeeCategory.MANAGEMENT, header: '管理费' },
  { type: LeaseFeeCategory.NETWORK, header: '网络费' },
  { type: LeaseFeeCategory.SANITATION, header: '卫生费' },
  { type: LeaseFeeCategory.OTHER, header: '其他费用' },
];

/** 账单分项费用列：按条目名称前缀归列，命名与迁移导入器及常用命名对齐 */
const BILL_FEE_COLUMNS: {
  matches: (name: string) => boolean;
}[] = [
  { matches: (name) => name.startsWith('管理') },
  { matches: (name) => name.startsWith('网') },
  { matches: (name) => name.startsWith('卫生') },
];

/** 组装系统数据导出工作表：公寓、租约、账单各一张，行序在表内排序 */
export const buildSystemExportSheets = (
  data: SystemExportData,
): ExportSheetSpec[] => [
  apartmentSheet(data.apartments),
  leaseSheet(data.leases),
  billSheet(data.bills, data.meters, data.readings),
];

/** 公寓工作表：全量公寓及房间数，按创建顺序 */
const apartmentSheet = (apartments: Apartment[]): ExportSheetSpec => ({
  name: '公寓',
  headers: ['公寓名称', '地址', '状态', '经营状态', '楼层数', '房间数'],
  rows: apartments.map((apartment) => [
    apartment.name,
    apartment.address,
    APARTMENT_STATUS_LABEL[apartment.status],
    APARTMENT_OPERATION_STATUS_LABEL[apartment.operationStatus],
    apartment.floors ?? '',
    apartment.rooms?.length ?? 0,
  ]),
});

/** 租约工作表：按公寓名称、房间号、开始日期排序，附加费按类型展开为列 */
const leaseSheet = (leases: Lease[]): ExportSheetSpec => {
  const sorted = [...leases].sort(byApartmentRoom);
  return {
    name: '租约',
    headers: [
      '租约编号',
      '公寓名称',
      '房间号',
      '租客姓名',
      '租客手机号',
      '状态',
      '开始日期',
      '结束日期',
      '付款周期',
      '租金',
      '押金',
      '钥匙押金',
      '水费单价',
      '电费单价',
      ...FEE_COLUMNS.map((column) => column.header),
      '备注',
    ],
    rows: sorted.map((lease) => [
      lease.ref ?? '',
      lease.room?.apartment?.name ?? '',
      lease.room?.roomNo ?? '',
      lease.tenant?.name ?? '',
      lease.tenant?.phone ?? '',
      LEASE_STATUS_LABEL[lease.status],
      dateKeyOf(lease.startDate),
      lease.endDate ? dateKeyOf(lease.endDate) : '',
      RENT_CYCLE_LABEL[lease.rentCycle],
      lease.rentAmount,
      lease.depositAmount,
      lease.keyDepositAmount,
      lease.waterUnitPrice,
      lease.powerUnitPrice,
      ...FEE_COLUMNS.map(
        (column) =>
          lease.fees?.find((fee) => fee.type === column.type)?.amount ?? '',
      ),
      lease.note ?? '',
    ]),
  };
};

/** 账单工作表：按出账日期排序，水电读数与分项费用回溯自账单条目与出账读数 */
const billSheet = (
  bills: Bill[],
  meters: Meter[],
  readings: MeterReading[],
): ExportSheetSpec => {
  const meterIdByRoomType = indexMeterIdByRoomType(meters);
  const readingByKey = indexReadingByKey(readings);
  const sorted = [...bills].sort((a, b) =>
    dateKeyOf(a.billingDate).localeCompare(dateKeyOf(b.billingDate)),
  );
  return {
    name: '账单',
    headers: [
      '租约编号',
      '出账日期',
      '应收截止日',
      '状态',
      '类型',
      '租金',
      '押金',
      '钥匙押金',
      '上期水表读数',
      '本期水表读数',
      '水费单价',
      '水费',
      '上期电表读数',
      '本期电表读数',
      '电费单价',
      '电费',
      '管理费',
      '网络费',
      '卫生费',
      '其他费用',
      '应收金额',
      '已收金额',
    ],
    rows: sorted.map((bill) =>
      billSheetRow(bill, meterIdByRoomType, readingByKey),
    ),
  };
};

/** 账单行：基础信息、押金、水电读数与费用、分项费用与应收已收（列序同表头） */
const billSheetRow = (
  bill: Bill,
  meterIdByRoomType: Map<string, string>,
  readingByKey: Map<string, MeterReading>,
): (string | number)[] => [
  bill.lease?.ref ?? '',
  dateKeyOf(bill.billingDate),
  bill.dueDate ? dateKeyOf(bill.dueDate) : '',
  BILL_STATUS_LABEL[bill.status],
  BILL_SOURCE_LABEL[bill.source],
  sumItems(bill, (item) => item.category === BillCategory.RENT),
  sumItems(bill, isRoomDepositItem),
  sumItems(bill, isKeyDepositItem),
  ...utilityReadingColumns(bill, meterIdByRoomType, readingByKey),
  ...billFeeColumns(bill),
  bill.totalAmount,
  bill.paidAmount,
];

/** 水电列组：上期水/本期水/水费单价/水费/上期电/本期电/电费单价/电费 */
const utilityReadingColumns = (
  bill: Bill,
  meterIdByRoomType: Map<string, string>,
  readingByKey: Map<string, MeterReading>,
): (number | string)[] => {
  const [previousWater, currentWater, previousPower, currentPower] =
    utilityReadingsOf(bill, meterIdByRoomType, readingByKey);
  return [
    previousWater,
    currentWater,
    bill.lease?.waterUnitPrice ?? '',
    utilityItemAmount(bill, '水'),
    previousPower,
    currentPower,
    bill.lease?.powerUnitPrice ?? '',
    utilityItemAmount(bill, '电'),
  ];
};

/** 费用列组：管理费、网络费、卫生费与其余费用归入的其他费用 */
const billFeeColumns = (bill: Bill): number[] => [
  ...BILL_FEE_COLUMNS.map((column) =>
    sumItems(bill, (item) => isFeeLikeItem(item) && column.matches(item.name)),
  ),
  sumItems(
    bill,
    (item) =>
      isFeeLikeItem(item) &&
      !BILL_FEE_COLUMNS.some((c) => c.matches(item.name)),
  ),
];

/** 租约排序：公寓名称 → 房间号 → 开始日期 */
const byApartmentRoom = (a: Lease, b: Lease): number => {
  const apartment = (a.room?.apartment?.name ?? '').localeCompare(
    b.room?.apartment?.name ?? '',
  );
  return (
    apartment ||
    (a.room?.roomNo ?? '').localeCompare(b.room?.roomNo ?? '') ||
    dateKeyOf(a.startDate).localeCompare(dateKeyOf(b.startDate))
  );
};

/** 有效条目求和：软删条目不参与 */
const sumItems = (bill: Bill, match: (item: BillItem) => boolean): number =>
  (bill.items ?? [])
    .filter((item) => !item.deletedAt && match(item))
    .reduce((sum, item) => addMoney(sum, item.amount), 0);

/** 房租押金条目：押金类目下非钥匙押金（导入与押金账单分别命名为押金/房间押金） */
const isRoomDepositItem = (item: BillItem): boolean =>
  item.category === BillCategory.DEPOSIT && !item.name.startsWith('钥匙');

/** 钥匙押金条目 */
const isKeyDepositItem = (item: BillItem): boolean =>
  item.category === BillCategory.DEPOSIT && item.name.startsWith('钥匙');

/** 分项费用候选条目：FEE 类目与其他类目（租金调整、水电不在此列） */
const isFeeLikeItem = (item: BillItem): boolean =>
  item.category === BillCategory.FEE || item.category === BillCategory.OTHER;

/** 分表按「房间:类型」索引表计 id */
const indexMeterIdByRoomType = (meters: Meter[]): Map<string, string> => {
  const index = new Map<string, string>();
  for (const meter of meters)
    if (meter.scope === MeterScope.ROOM && meter.roomId)
      index.set(`${meter.roomId}:${meter.type}`, meter.id);
  return index;
};

/** 读数按「表计:租约:月份」索引（每月一条；异常多条时取最近录入，与查询口径一致） */
const indexReadingByKey = (
  readings: MeterReading[],
): Map<string, MeterReading> => {
  const index = new Map<string, MeterReading>();
  for (const reading of readings) {
    const key = `${reading.meterId}:${reading.leaseId}:${monthKeyOf(reading.month)}`;
    const existing = index.get(key);
    if (!existing || reading.createdAt > existing.createdAt)
      index.set(key, reading);
  }
  return index;
};

/** 出账读数口径：表盘值 + 换表/回零衔接量（导出侧本地实现，避免跨域行为依赖） */
const effectiveReadingValue = (reading: MeterReading): number =>
  addMoney(reading.value, reading.usageOffset ?? 0);

/**
 * 账单的上期/本期水电读数：本期 = 出账日所在月，上期 = 前推一个付款周期，
 * 与出账引擎取数口径一致；缺表计或缺读数输出留空。列序：上期水/本期水/上期电/本期电。
 */
const utilityReadingsOf = (
  bill: Bill,
  meterIdByRoomType: Map<string, string>,
  readingByKey: Map<string, MeterReading>,
): (number | string)[] => {
  const lease = bill.lease;
  const months = CYCLE_MONTHS[lease?.rentCycle ?? RentCycle.MONTHLY];
  const currentMonth = monthOf(bill.billingDate);
  const previousMonth = monthShift(currentMonth, -months);
  const valueAt = (type: MeterType, month: Date): number | string => {
    const meterId = lease
      ? meterIdByRoomType.get(`${lease.roomId}:${type}`)
      : undefined;
    if (!meterId) return '';
    const reading = readingByKey.get(
      `${meterId}:${bill.leaseId}:${monthKeyOf(month)}`,
    );
    return reading ? effectiveReadingValue(reading) : '';
  };
  return [
    valueAt(MeterType.WATER, previousMonth),
    valueAt(MeterType.WATER, currentMonth),
    valueAt(MeterType.POWER, previousMonth),
    valueAt(MeterType.POWER, currentMonth),
  ];
};

/** 账单水电条目金额：水/电条目按名称前缀定位（周期与退租结算账单同名约定） */
const utilityItemAmount = (
  bill: Bill,
  prefix: '水' | '电',
): number | string => {
  const item = (bill.items ?? []).find(
    (candidate) =>
      !candidate.deletedAt &&
      candidate.category === BillCategory.UTILITY &&
      candidate.name.startsWith(prefix),
  );
  return item ? item.amount : '';
};
