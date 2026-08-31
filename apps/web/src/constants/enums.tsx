import { Tag } from 'antd';
import type { ReactNode } from 'react';

interface EnumMeta {
  label: string;
  /** antd Tag color */
  color?: string;
}

function meta(label: string, color?: string): EnumMeta {
  return { label, color };
}

export const ROOM_STATUS: Record<string, EnumMeta> = {
  VACANT: meta('空置', 'green'),
  OCCUPIED: meta('已租', 'blue'),
  MAINTENANCE: meta('维护中', 'orange'),
  SELF_USE: meta('自用', 'purple'),
};

/** 租约 / 拿房合同共用同一组状态 */
export const LEASE_STATUS: Record<string, EnumMeta> = {
  DRAFT: meta('草稿', 'default'),
  ACTIVE: meta('生效中', 'processing'),
  EXPIRED: meta('已到期', 'warning'),
  RENEWED: meta('已续租', 'cyan'),
  TERMINATED: meta('已终止', 'red'),
};

export const APARTMENT_STATUS: Record<string, EnumMeta> = {
  DRAFT: meta('草稿', 'default'),
  PENDING_DELIVERY: meta('待交付', 'processing'),
  DELIVERY_OVERDUE: meta('交付逾期', 'error'),
  DELIVERED: meta('已交付', 'success'),
  TERMINATED: meta('已解约', 'default'),
};

export const APARTMENT_OPERATION_STATUS: Record<string, EnumMeta> = {
  NORMAL: meta('正常', 'green'),
  RENOVATING: meta('装修中', 'orange'),
};

export const BILL_STATUS: Record<string, EnumMeta> = {
  UNPAID: meta('未收', 'red'),
  PENDING: meta('待确认', 'gold'),
  PAID: meta('已收', 'green'),
  VOID: meta('已作废', 'default'),
  WRITTEN_OFF: meta('已核销', 'purple'),
};

export const BILL_SOURCE: Record<string, EnumMeta> = {
  PERIODIC: meta('周期账单'),
  SETTLEMENT: meta('退租结算'),
  DEPOSIT: meta('押金'),
};

export const BILL_CATEGORY: Record<string, EnumMeta> = {
  RENT: meta('租金', 'blue'),
  UTILITY: meta('水电', 'cyan'),
  FEE: meta('附加费', 'geekblue'),
  DEPOSIT: meta('押金', 'gold'),
  OTHER: meta('其他'),
};

export const EXPENSE_STATUS: Record<string, EnumMeta> = {
  UNPAID: meta('未付', 'red'),
  PENDING: meta('待确认', 'gold'),
  PAID: meta('已付', 'green'),
  VOID: meta('已作废', 'default'),
};

/** 拿房合同水电结算方式 */
export const UTILITY_BILLING_MODE: Record<string, EnumMeta> = {
  METERED: meta('抄表结算'),
  LANDLORD_BILL: meta('房东直缴'),
};

export const EXPENSE_CATEGORY: Record<string, EnumMeta> = {
  RENT: meta('租金', 'blue'),
  UTILITY: meta('水电', 'cyan'),
  OTHER: meta('其他'),
};

/** 租客押金 / 房东押金共用同一组状态 */
export const DEPOSIT_STATUS: Record<string, EnumMeta> = {
  UNPAID: meta('未收', 'red'),
  PARTIAL: meta('部分收付', 'gold'),
  PAID: meta('已收付', 'green'),
  REFUNDED: meta('已退还', 'cyan'),
  DEDUCTED: meta('已抵扣', 'orange'),
};

export const DEPOSIT_TYPE: Record<string, EnumMeta> = {
  ROOM: meta('房间押金'),
  KEY: meta('钥匙押金'),
};

/** 收租客押金流水类型 */
export const DEPOSIT_TRANSACTION_TYPE: Record<string, EnumMeta> = {
  CHARGE: meta('收取', 'green'),
  REFUND: meta('退还', 'cyan'),
  DEDUCT: meta('抵扣', 'orange'),
};

/** 付房东押金流水类型 */
export const LANDLORD_DEPOSIT_TRANSACTION_TYPE: Record<string, EnumMeta> = {
  PAY: meta('支付', 'green'),
  RECOVER: meta('回收', 'cyan'),
  DEDUCT: meta('被扣', 'orange'),
};

/** 组织成员状态 */
export const ORG_MEMBER_STATUS: Record<string, EnumMeta> = {
  ACTIVE: meta('正常', 'green'),
  DISABLED: meta('已停用', 'default'),
};

/** 组织状态 */
export const ORGANIZATION_STATUS: Record<string, EnumMeta> = {
  ACTIVE: meta('正常', 'green'),
  SUSPENDED: meta('已停用', 'red'),
};

/** 系统级角色 */
export const SYSTEM_ROLE: Record<string, EnumMeta> = {
  ADMIN: meta('系统管理员', 'purple'),
  OPERATOR: meta('运营人员', 'blue'),
  USER: meta('普通用户'),
};

/** 组织角色权限串（与后端 permissions.constants.ts 对齐） */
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
  'org:manage': meta('组织管理'),
  'org_role:manage': meta('角色管理'),
  'member:manage': meta('成员管理'),
};

/** 拿房合同递增档位类型 */
export const ESCALATION_TYPE: Record<string, EnumMeta> = {
  RATE: meta('按比例'),
  AMOUNT: meta('按金额'),
};

export const RENT_CYCLE: Record<string, EnumMeta> = {
  MONTHLY: meta('月付'),
  QUARTERLY: meta('季付'),
  YEARLY: meta('年付'),
};

export const PAYMENT_METHOD: Record<string, EnumMeta> = {
  CASH: meta('现金'),
  WECHAT: meta('微信', 'green'),
  ALIPAY: meta('支付宝', 'blue'),
  BANK_TRANSFER: meta('银行转账', 'geekblue'),
  OTHER: meta('其他'),
  DEPOSIT_DEDUCT: meta('押金抵扣', 'orange'),
};

export const METER_TYPE: Record<string, EnumMeta> = {
  WATER: meta('水表', 'cyan'),
  POWER: meta('电表', 'gold'),
};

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
export const CHECKOUT_STATUS: Record<string, EnumMeta> = {
  PENDING: meta('待验收', 'gold'),
  INSPECTED: meta('已验收', 'processing'),
  SETTLED: meta('已结算', 'green'),
  VOID: meta('已作废', 'default'),
};

/** 清算单状态 */
export const SETTLEMENT_STATUS: Record<string, EnumMeta> = {
  PENDING: meta('待清算', 'gold'),
  SETTLED: meta('已清算', 'green'),
  VOID: meta('已作废', 'default'),
};

export const FEE_TYPE: Record<string, EnumMeta> = {
  MANAGEMENT: meta('管理费'),
  SANITATION: meta('卫生费'),
  ELEVATOR: meta('电梯费'),
  PROPERTY: meta('物业费'),
  NETWORK: meta('网络费'),
  OTHER: meta('其他'),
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

export function enumTag(
  map: Record<string, EnumMeta>,
  value: string | null | undefined,
): ReactNode {
  if (!value) {
    return '-';
  }
  const item = map[value];
  return <Tag color={item?.color}>{item?.label ?? value}</Tag>;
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
