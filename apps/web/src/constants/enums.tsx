import type {
  ApartmentOperationStatus,
  ApartmentStatus,
  BillItemCategory,
  BillSource,
  BillStatus,
  CheckoutStatus,
  DepositStatus,
  DepositTransactionType,
  DepositType,
  ExpenseItemCategory,
  ExpenseSource,
  ExpenseStatus,
  LandlordDepositTransactionType,
  LeaseContractResponseDtoSide,
  LeaseRentCycle,
  LeaseStatus,
  MasterLeaseEscalationType,
  MasterLeaseStatus,
  MasterLeaseTerminationStepDtoStatus,
  MasterLeaseTerminationTaskDtoStatus,
  MasterLeaseUtilityBillingMode,
  MeterType,
  PaymentMethod,
  RoomStatus,
  SettlementStatus,
} from '@rental-hub/api-client';

interface EnumMeta {
  label: string;
  /** antd Tag color */
  color?: string;
}

function meta(label: string, color?: string): EnumMeta {
  return { label, color };
}

/**
 * 枚举中文标签映射：键集合由 OpenAPI 契约生成的枚举类型约束（穷尽映射），
 * 契约新增枚举值时此处编译报错，避免标签/选项与后端状态机漂移；
 * 中文文案与颜色属于前端呈现职责，不参与契约生成。
 */
export const ROOM_STATUS: Record<RoomStatus, EnumMeta> = {
  VACANT: meta('空置', 'green'),
  OCCUPIED: meta('已租', 'blue'),
  MAINTENANCE: meta('维护中', 'orange'),
  SELF_USE: meta('自用', 'purple'),
};

/** 租约 / 拿房合同共用同一组状态 */
export const LEASE_STATUS: Record<LeaseStatus, EnumMeta> = {
  DRAFT: meta('草稿', 'default'),
  ACTIVE: meta('生效中', 'processing'),
  TERMINATING: meta('退租中', 'warning'),
  EXPIRED: meta('已到期', 'warning'),
  RENEWED: meta('已续租', 'cyan'),
  TERMINATED: meta('已终止', 'red'),
};

/** 拿房合同状态（TERMINATING 为强制清退任务执行中） */
export const MASTER_LEASE_STATUS: Record<MasterLeaseStatus, EnumMeta> = {
  DRAFT: meta('草稿', 'default'),
  ACTIVE: meta('生效中', 'processing'),
  TERMINATING: meta('终止中', 'warning'),
  EXPIRED: meta('已到期', 'warning'),
  RENEWED: meta('已续租', 'cyan'),
  TERMINATED: meta('已终止', 'red'),
};

/** 强制清退任务整体状态 */
export const MASTER_LEASE_TERMINATION_TASK_STATUS: Record<
  MasterLeaseTerminationTaskDtoStatus,
  EnumMeta
> = {
  PENDING: meta('等待执行', 'default'),
  RUNNING: meta('执行中', 'processing'),
  SUCCEEDED: meta('已完成', 'success'),
  FAILED: meta('失败', 'error'),
};

/** 强制清退任务单步状态 */
export const MASTER_LEASE_TERMINATION_STEP_STATUS: Record<
  MasterLeaseTerminationStepDtoStatus,
  EnumMeta
> = {
  PENDING: meta('等待执行', 'default'),
  RUNNING: meta('执行中', 'processing'),
  SUCCEEDED: meta('已完成', 'success'),
  FAILED: meta('失败', 'error'),
  SKIPPED: meta('已跳过', 'default'),
};

export const APARTMENT_STATUS: Record<ApartmentStatus, EnumMeta> = {
  DRAFT: meta('草稿', 'default'),
  PENDING_DELIVERY: meta('待交付', 'processing'),
  DELIVERY_OVERDUE: meta('交付逾期', 'error'),
  DELIVERED: meta('已交付', 'success'),
  TERMINATED: meta('已解约', 'default'),
};

export const APARTMENT_OPERATION_STATUS: Record<
  ApartmentOperationStatus,
  EnumMeta
> = {
  NORMAL: meta('正常', 'green'),
  RENOVATING: meta('装修中', 'orange'),
};

export const BILL_STATUS: Record<BillStatus, EnumMeta> = {
  REFUND_PENDING: meta('待退款', 'orange'),
  UNVERIFIED: meta('待核实', 'gold'),
  UNPAID: meta('未收', 'red'),
  PENDING: meta('待抄表', 'gold'),
  PAID: meta('已收', 'green'),
  VOID: meta('已作废', 'default'),
  WRITTEN_OFF: meta('已核销', 'purple'),
};

export const BILL_SOURCE: Record<BillSource, EnumMeta> = {
  HISTORY: meta('历史账单'),
  PERIODIC: meta('周期账单'),
  SETTLEMENT: meta('退租结算'),
  DEPOSIT: meta('押金'),
};

export const BILL_CATEGORY: Record<BillItemCategory, EnumMeta> = {
  RENT: meta('租金', 'blue'),
  UTILITY: meta('水电', 'cyan'),
  FEE: meta('附加费', 'geekblue'),
  DEPOSIT: meta('押金', 'gold'),
  OTHER: meta('其他'),
};

export const EXPENSE_STATUS: Record<ExpenseStatus, EnumMeta> = {
  UNPAID: meta('未付', 'red'),
  PENDING: meta('待抄表', 'gold'),
  PAID: meta('已付', 'green'),
  VOID: meta('已作废', 'default'),
};

/** 应付来源：合同应付（自动出账） / 手工支出（清退、维修、赔偿等经营支出） / 押金应付 */
export const EXPENSE_SOURCE: Record<ExpenseSource, EnumMeta> = {
  CONTRACT: meta('合同应付', 'geekblue'),
  MANUAL: meta('手工支出', 'purple'),
  DEPOSIT: meta('押金应付', 'gold'),
};

/** 拿房合同水电结算方式 */
export const UTILITY_BILLING_MODE: Record<
  MasterLeaseUtilityBillingMode,
  EnumMeta
> = {
  METERED: meta('抄表结算'),
  LANDLORD_BILL: meta('房东直缴'),
};

export const EXPENSE_CATEGORY: Record<ExpenseItemCategory, EnumMeta> = {
  RENT: meta('租金', 'blue'),
  UTILITY: meta('水电', 'cyan'),
  DEPOSIT: meta('押金', 'gold'),
  OTHER: meta('其他'),
};

/** 租客押金 / 房东押金共用同一组状态 */
export const DEPOSIT_STATUS: Record<DepositStatus, EnumMeta> = {
  UNPAID: meta('未收', 'red'),
  PARTIAL: meta('部分收付', 'gold'),
  PAID: meta('已收付', 'green'),
  REFUNDED: meta('已退还', 'cyan'),
  DEDUCTED: meta('已抵扣', 'orange'),
};

export const DEPOSIT_TYPE: Record<DepositType, EnumMeta> = {
  ROOM: meta('房间押金'),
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
  'bill:manage': meta('账单管理'),
  'deposit:view': meta('押金查看'),
  'deposit:manage': meta('押金管理'),
  'landlord:view': meta('房东查看'),
  'landlord:manage': meta('房东管理'),
  'master_lease:view': meta('拿房合同查看'),
  'master_lease:manage': meta('拿房合同管理'),
  'expense:view': meta('应付查看'),
  'expense:manage': meta('应付管理'),
  'ledger:view': meta('经营概览查看'),
  'user:manage': meta('用户管理'),
  'role:manage': meta('角色管理'),
  'import:manage': meta('数据迁移'),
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
  DEPOSIT_DEDUCT: meta('押金抵扣', 'orange'),
};

export const METER_TYPE: Record<MeterType, EnumMeta> = {
  WATER: meta('水表', 'cyan'),
  POWER: meta('电表', 'gold'),
};

/** 户型为自由文本（契约未约束枚举值），标签映射仅覆盖常用取值 */
export const ROOM_LAYOUT: Record<string, EnumMeta> = {
  单间: meta('单间'),
  一室一厅: meta('一室一厅'),
  两室一厅: meta('两室一厅'),
  三室一厅: meta('三室一厅'),
  一居室: meta('一居室'),
  两居室: meta('两居室'),
  三居室: meta('三居室'),
  其他: meta('其他'),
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

/** 退房验收单状态 */
export const CHECKOUT_STATUS: Record<CheckoutStatus, EnumMeta> = {
  INSPECTED: meta('已验收', 'processing'),
  SETTLED: meta('已结算', 'green'),
  VOID: meta('已作废', 'default'),
};

/** 清算单状态 */
export const SETTLEMENT_STATUS: Record<SettlementStatus, EnumMeta> = {
  PENDING: meta('待清算', 'gold'),
  SETTLED: meta('已清算', 'green'),
  VOID: meta('已作废', 'default'),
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
