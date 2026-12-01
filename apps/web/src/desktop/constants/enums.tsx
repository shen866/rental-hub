import {
  expenseItemCategoryLabels,
  expenseSourceLabels,
  billSourceLabels,
} from '@rental-hub/api-client';
import type {
  ApartmentStatus,
  BillSource,
  BillStatus,
  DepositStatus,
  DepositTransactionType,
  DepositType,
  ExpenseItemCategory,
  ExpenseSource,
  ExpenseStatus,
  LandlordDepositTransactionType,
  LeaseContractResponseDtoSide,
  LeaseRentCycle,
  MasterLeaseStatus,
  MasterLeaseEscalationType,
  PaymentMethod,
  SettlementStatus,
} from '@rental-hub/api-client';

interface EnumMeta {
  label: string;
  /** antd Tag color */
  color?: string;
  isStatus?: boolean;
}

function meta(label: string, color?: string): EnumMeta {
  return { label, color };
}

function status(label: string): EnumMeta {
  return { label, isStatus: true };
}

/** 租客租约状态 */
export const LEASE_STATUS: Record<string, EnumMeta> = {
  ACTIVE: status('已生效'),
  PENDING_CHECKOUT: status('到期未退房'),
  HANDED_OVER: status('已交割'),
  TERMINATED: status('已解约'),
  RENEWING: status('续约中'),
};

export const MASTER_LEASE_STATUS: Record<MasterLeaseStatus, EnumMeta> = {
  ACTIVE: status('生效'),
  EXPIRED: status('到期'),
  TERMINATED: status('终止'),
};

export const APARTMENT_STATUS: Record<ApartmentStatus, EnumMeta> = {
  PREPARING: status('筹备中'),
  OPERATING: status('经营中'),
  PENDING: status('待处理'),
  CLOSED: status('已结束承包'),
};

export const BILL_STATUS: Record<BillStatus, EnumMeta> = {
  REFUND_PENDING: status('待退款'),
  UNVERIFIED: status('待核实'),
  UNPAID: status('待收'),
  PARTIAL: status('部分收讫'),
  PENDING: status('待抄表'),
  PAID: status('已结清'),
  VOID: status('已作废'),
  WRITTEN_OFF: status('坏账'),
};

export const BILL_SOURCE: Record<BillSource, EnumMeta> = {
  HISTORY: meta(billSourceLabels.HISTORY),
  INITIAL: meta(billSourceLabels.INITIAL),
  PERIODIC: meta(billSourceLabels.PERIODIC),
  SETTLEMENT: meta(billSourceLabels.SETTLEMENT),
  DEPOSIT: meta(billSourceLabels.DEPOSIT),
  WORK_ORDER: meta(billSourceLabels.WORK_ORDER),
  EXTRA: meta(billSourceLabels.EXTRA),
};

export const EXPENSE_STATUS: Record<ExpenseStatus, EnumMeta> = {
  UNPAID: status('未付'),
  PAID: status('已付'),
  VOID: status('已作废'),
  REFUND_PENDING: status('待追回'),
};

/** 应付账单的来源。 */
export const EXPENSE_SOURCE: Record<ExpenseSource, EnumMeta> = {
  CONTRACT: meta(expenseSourceLabels.CONTRACT, 'geekblue'),
  MANUAL: meta(expenseSourceLabels.MANUAL, 'purple'),
  DEPOSIT: meta(expenseSourceLabels.DEPOSIT, 'gold'),
};

export const EXPENSE_CATEGORY: Record<ExpenseItemCategory, EnumMeta> = {
  RENT: meta(expenseItemCategoryLabels.RENT, 'blue'),
  UTILITY: meta(expenseItemCategoryLabels.UTILITY, 'cyan'),
  DEPOSIT: meta(expenseItemCategoryLabels.DEPOSIT, 'gold'),
  OTHER: meta(expenseItemCategoryLabels.OTHER),
};

/** 租客押金 / 房东押金共用同一组状态 */
export const DEPOSIT_STATUS: Record<DepositStatus, EnumMeta> = {
  UNPAID: status('未收'),
  PARTIAL: status('部分收付'),
  PAID: status('已收付'),
  REFUNDED: status('已退还'),
  DEDUCTED: status('已抵扣'),
};

export const DEPOSIT_TYPE: Record<DepositType, EnumMeta> = {
  ROOM: status('房间押金'),
  KEY: meta('钥匙押金'),
};

/** 收租客押金流水类型 */
export const DEPOSIT_TRANSACTION_TYPE: Record<
  DepositTransactionType,
  EnumMeta
> = {
  CHARGE: meta('收取', 'green'),
  REFUND: meta('退还', 'cyan'),
  DEDUCT: meta('抵扣', 'orange'),
};

/** 付房东押金流水类型 */
export const LANDLORD_DEPOSIT_TRANSACTION_TYPE: Record<
  LandlordDepositTransactionType,
  EnumMeta
> = {
  PAY: meta('支付', 'green'),
  RECOVER: meta('回收', 'cyan'),
  DEDUCT: meta('被扣', 'orange'),
};

/** 组织角色权限串：标签仅作展示，有效值以后端权限目录接口为准 */
export const PERMISSION: Record<string, EnumMeta> = {
  'apartment:view': meta('公寓查看'),
  'apartment:manage': meta('公寓管理'),
  'room:view': meta('房间查看'),
  'room:manage': meta('房间管理'),
  'lease:view': meta('租约查看'),
  'lease:manage': meta('租约管理'),
  'bill:view': meta('账单查看'),
  'meter:record': meta('登记抄表'),
  'payment:collect': meta('登记实收'),
  'payment:refund': meta('退款与冲正'),
  'checkout:void': meta('结算作废'),
  'work_order:accept': meta('工单验收与支出确认'),
  'master_lease:exit': meta('经营交割与强制清退'),
  'ownership:transfer': meta('转移所有权'),
  'contract_photo:delete': meta('删除合同照片'),
  'bill:manage': meta('出账与登记收费项目'),
  'deposit:view': meta('押金查看'),
  'landlord:view': meta('房东查看'),
  'landlord:manage': meta('房东管理'),
  'master_lease:view': meta('拿房合同查看'),
  'master_lease:manage': meta('拿房合同管理'),
  'expense:view': meta('应付查看'),
  'expense:manage': meta('编制应付单'),
  'ledger:view': meta('经营概览查看'),
  'user:manage': meta('用户管理'),
  'role:manage': meta('角色管理'),
  'import:manage': meta('数据迁移'),
  'bill:adjust': meta('调整应收金额'),
  'expense:adjust': meta('调整或作废应付单'),
  'disbursement:pay': meta('登记付款'),
  'disbursement:correct': meta('付款冲正与追回'),
  'bill:void': meta('作废账单'),
  'bill:write_off': meta('核销账单'),
  'contract:void': meta('作废合同'),
  'meter:transition_confirm': meta('确认换表或回零'),
  'work_order:view': meta('查看工单'),
  'work_order:manage': meta('管理工单'),
  'settings:manage': meta('维护系统设置'),
  'outbox:replay': meta('重试失败的系统事件'),
  'data:export': meta('导出业务数据'),
};

/** 拿房合同递增档位类型 */
export const ESCALATION_TYPE: Record<MasterLeaseEscalationType, EnumMeta> = {
  RATE: meta('按比例'),
  AMOUNT: meta('按金额'),
};

export const RENT_CYCLE: Record<LeaseRentCycle, EnumMeta> = {
  MONTHLY: meta('月付'),
  QUARTERLY: meta('季付'),
  YEARLY: meta('年付'),
};

/** 租约合同照片归属侧 */
export const LEASE_CONTRACT_SIDE: Record<
  LeaseContractResponseDtoSide,
  EnumMeta
> = {
  TENANT: meta('租客侧', 'blue'),
  LANDLORD: meta('房东侧', 'purple'),
};

export const PAYMENT_METHOD: Record<PaymentMethod, EnumMeta> = {
  CASH: meta('现金'),
  WECHAT: meta('微信', 'green'),
  ALIPAY: meta('支付宝', 'blue'),
  BANK_TRANSFER: meta('银行转账', 'geekblue'),
  OTHER: meta('其他'),
};

/** 配套为自由文本（契约未约束枚举值），标签映射仅覆盖常用取值 */
export const ROOM_FURNISHING: Record<string, EnumMeta> = {
  床: meta('床'),
  衣柜: meta('衣柜'),
  书桌: meta('书桌'),
  空调: meta('空调'),
  冰箱: meta('冰箱'),
  洗衣机: meta('洗衣机'),
  热水器: meta('热水器'),
  沙发: meta('沙发'),
  电视: meta('电视'),
  油烟机: meta('油烟机'),
  燃气灶: meta('燃气灶'),
  宽带: meta('宽带'),
  暖气: meta('暖气'),
};

/** 清算单状态 */
export const SETTLEMENT_STATUS: Record<SettlementStatus, EnumMeta> = {
  PENDING: meta('待清算'),
  SETTLED: status('已清算'),
  VOID: status('已作废'),
};

export function enumLabel(
  map: Record<string, EnumMeta>,
  value: string | null | undefined,
): string {
  if (!value) {
    return '-';
  }
  return map[value]?.label ?? value;
}

/** 给 antd Select 用的 options */
export function enumOptions(
  map: Record<string, EnumMeta>,
): { label: string; value: string }[] {
  return Object.entries(map).map(([value, item]) => ({
    label: item.label,
    value,
  }));
}
