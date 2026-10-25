import { ApiError } from '@rental-hub/api-client';

export const money = (value: number) =>
  `¥ ${value.toLocaleString('zh-CN', { maximumFractionDigits: 2 })}`;

export const date = (value?: string | null) =>
  value ? value.slice(0, 10).replaceAll('-', '.') : '—';

export const period = (value: string) =>
  `${value.slice(0, 4)} 年 ${value.slice(5, 7)} 月`;

export function errorMessage(error: unknown) {
  if (error instanceof ApiError || error instanceof Error) return error.message;
  return '操作失败，请稍后重试';
}

export const statusText = (status: string) =>
  ({
    ACTIVE: '履约中',
    DRAFT: '草稿',
    TERMINATING: '退租中',
    TERMINATED: '已终止',
    EXPIRED: '已到期',
    RENEWED: '已续租',
    UNPAID: '待收',
    PENDING: '待抄表',
    UNVERIFIED: '待核实',
    PAID: '已结清',
    VOID: '已作废',
    WRITTEN_OFF: '已核销',
    REFUND_PENDING: '待退付',
    SETTLED: '已结算',
    PENDING_CHECKOUT: '待结算',
    DELIVERED: '经营中',
    PREPARING: '筹备中',
    OCCUPIED: '在租',
    VACANT: '空置',
    MAINTENANCE: '维修中',
    SELF_USE: '自用',
  })[status] ?? status;
