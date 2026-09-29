import dayjs from 'dayjs';
import type {
  Apartment,
  Bill,
  Disbursement,
  Expense,
  InvestmentScenarioDto,
  Lease,
  Payment,
  Room,
} from '@rental-hub/api-client';

/** N 天前的 YYYY-MM-DD（逾期 fixture 用，相对今天保证稳定） */
export function daysAgo(n: number): string {
  return dayjs().subtract(n, 'day').format('YYYY-MM-DD');
}

/** N 天后的 YYYY-MM-DD */
export function daysFromNow(n: number): string {
  return dayjs().add(n, 'day').format('YYYY-MM-DD');
}

export function today(): string {
  return dayjs().format('YYYY-MM-DD');
}

/** 基础租约（含房间/公寓/租客嵌套），可浅覆盖 */
export function makeLease(overrides: Partial<Lease> = {}): Lease {
  return {
    id: 'lease-1',
    ref: 'ZL0001',
    roomId: 'room-1',
    tenantId: 'tenant-1',
    startDate: daysAgo(180),
    endDate: daysFromNow(180),
    originalEndDate: null,
    autoRenew: true,
    rentAmount: 2000,
    rentCycle: 'MONTHLY',
    depositAmount: 2000,
    keyDepositAmount: 100,
    waterUnitPrice: 4,
    powerUnitPrice: 1.2,
    status: 'ACTIVE',
    room: {
      id: 'room-1',
      roomNo: '101',
      apartmentId: 'apt-1',
      status: 'OCCUPIED',
      apartment: { id: 'apt-1', name: '幸福公寓' },
    } as Lease['room'],
    tenant: { id: 'tenant-1', name: '张三' } as Lease['tenant'],
    fees: [],
    deposits: [],
    contracts: [],
    createdAt: daysAgo(200),
    updatedAt: daysAgo(10),
    ...overrides,
  };
}

/** 基础账单 fixture：UNPAID、租金条目、下月截止 */
export function makeBill(overrides: Partial<Bill> = {}): Bill {
  return {
    confirmedAmount: overrides.totalAmount ?? 1000,
    revision: 0,
    id: 'bill-1',
    leaseId: 'lease-1',
    ref: 'ZD2026090001',
    billingDate: daysAgo(10),
    dueDate: daysFromNow(5),
    status: 'UNPAID',
    source: 'PERIODIC',
    totalAmount: 2000,
    paidAmount: 0,
    openingPaidAmount: 0,
    openingReductionAmount: 0,
    importBatchId: null,
    historicalRef: null,
    note: null,
    lease: makeLease(),
    items: [
      {
        id: 'item-1',
        billId: 'bill-1',
        category: 'RENT',
        name: '月租金',
        amount: 2000,
        periodStart: daysAgo(10),
        periodEnd: daysFromNow(20),
      } as Bill['items'][number],
    ],
    payments: [],
    createdAt: daysAgo(10),
    updatedAt: daysAgo(10),
    ...overrides,
  };
}

/** 基础收款流水 fixture */
export function makePayment(overrides: Partial<Payment> = {}): Payment {
  return {
    id: 'pay-1',
    billId: 'bill-1',
    recordedById: 'user-1',
    amount: 1000,
    discountAmount: 0,
    method: 'WECHAT',
    paidAt: daysAgo(1),
    note: null,
    bill: makeBill(),
    recordedBy: { id: 'user-1', username: 'admin' } as Payment['recordedBy'],
    createdAt: daysAgo(1),
    ...overrides,
  };
}

/** 基础应付 fixture：UNPAID、无付款、下月截止 */
export function makeExpense(overrides: Partial<Expense> = {}): Expense {
  return {
    id: 'exp-1',
    masterLeaseId: 'ml-1',
    source: 'CONTRACT',
    billKind: 'RENT',
    apartmentId: 'apt-1',
    payee: null,
    expenseCategory: null,
    occurredDate: null,
    voucher: null,
    recordedById: null,
    revision: 0,
    billingDate: daysAgo(10),
    dueDate: daysFromNow(5),
    status: 'UNPAID',
    totalAmount: 3000,
    paidAmount: 0,
    note: null,
    masterLease: {
      id: 'ml-1',
      apartmentId: 'apt-1',
      landlordId: 'landlord-1',
      apartment: { id: 'apt-1', name: '幸福公寓' },
      landlord: { id: 'landlord-1', name: '房东王' },
    } as Expense['masterLease'],
    items: [],
    disbursements: [],
    createdAt: daysAgo(10),
    updatedAt: daysAgo(10),
    ...overrides,
  };
}

/** 基础付款流水 fixture */
export function makeDisbursement(
  overrides: Partial<Disbursement> = {},
): Disbursement {
  return {
    id: 'disb-1',
    expenseId: 'exp-1',
    paidById: 'user-1',
    amount: 1000,
    method: 'BANK_TRANSFER',
    paidAt: daysAgo(1),
    note: null,
    expense: makeExpense(),
    paidBy: { id: 'user-1', username: 'admin' } as Disbursement['paidBy'],
    createdAt: daysAgo(1),
    ...overrides,
  };
}

/** 基础房间 fixture */
export function makeRoom(overrides: Partial<Room> = {}): Room {
  return {
    id: 'room-1',
    apartmentId: 'apt-1',
    roomNo: '101',
    layout: '一室一厅',
    furnishings: [],
    status: 'OCCUPIED',
    apartment: { id: 'apt-1', name: '幸福公寓' } as Room['apartment'],
    createdAt: daysAgo(100),
    updatedAt: daysAgo(10),
    ...overrides,
  };
}

/** 基础公寓 fixture（内嵌房间，默认无房间） */
export function makeApartment(overrides: Partial<Apartment> = {}): Apartment {
  return {
    id: 'apt-1',
    name: '幸福公寓',
    code: null,
    address: '幸福路 1 号',
    currentMasterLeaseId: null,
    floors: null,
    status: 'DELIVERED',
    operationStatus: 'NORMAL',
    rooms: [],
    createdAt: daysAgo(200),
    updatedAt: daysAgo(10),
    ...overrides,
  };
}

/** 基础投资测算方案 fixture（默认参数与表单默认值一致） */
export function makeInvestmentScenario(
  overrides: Partial<InvestmentScenarioDto> = {},
): InvestmentScenarioDto {
  return {
    id: 's1',
    name: '幸福公寓测算',
    holdingYears: 5,
    rentFreeMonths: 0,
    deposit: 100000,
    transferFee: 0,
    renovationCost: 300000,
    otherCost: 20000,
    roomCount: 20,
    unitRent: 2500,
    occupancy: 90,
    revenueGrowth: 2,
    revenueGrowthStep: 1,
    otherIncome: 0,
    landlordRent: 400000,
    landlordGrowth: 2,
    landlordGrowthStep: 1,
    monthlyOpCost: 8000,
    opCostRate: 5,
    loanAmount: 0,
    loanRate: 4.9,
    loanYears: 5,
    repayMethod: '等额本息',
    exitPrice: 0,
    exitCostRate: 0,
    depositRefundable: true,
    discountRate: 8,
    createdAt: daysAgo(20),
    updatedAt: daysAgo(5),
    ...overrides,
  };
}
