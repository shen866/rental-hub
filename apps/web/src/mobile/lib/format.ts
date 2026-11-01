import { ApiError } from '@rental-hub/api-client';

export const money = (value: number) =>
  `¥${value.toLocaleString('zh-CN', { maximumFractionDigits: 2 })}`;

export const date = (value?: string | null) =>
  value ? value.slice(0, 10) : '—';

export const period = (value: string) =>
  `${value.slice(0, 4)} 年 ${value.slice(5, 7)} 月`;

export function errorMessage(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 403) return '没有执行此操作的权限，请联系管理员';
    if (error.status === 404) return '请求的数据不存在或已被删除';
    if (error.status === 409)
      return error.message || '数据已被修改，请刷新后重试';
    if (error.status >= 500) return '服务暂时不可用，请稍后重试';
    return error.message;
  }
  if (error instanceof Error) {
    if (error.name === 'AbortError' || /timeout/i.test(error.message))
      return '请求超时，请检查网络后重试';
    if (/fetch|network|load failed/i.test(error.message))
      return '网络连接失败，请检查网络后重试';
    return error.message;
  }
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
    PARTIAL: '部分收款',
    PENDING: '待抄表',
    UNVERIFIED: '待核实',
    PAID: '已结清',
    VOID: '已作废',
    WRITTEN_OFF: '已核销',
    REFUND_PENDING: '待退付',
    INSPECTED: '待结算',
    SETTLED: '已结算',
    PENDING_CHECKOUT: '待结算',
    DELIVERED: '经营中',
    PENDING_HANDOVER: '待收房',
    PREPARING: '退租整备中',
    OCCUPIED: '在租',
    VACANT: '可出租',
    RESERVED: '已预定',
    EXITED: '已退出',
    PENDING_PAYMENT: '待首款',
    TERMINATED_EARLY: '提前终止',
  })[status] ?? status;
