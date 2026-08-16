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
