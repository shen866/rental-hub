import { Tag } from 'antd';
import { statusTone } from '@rental-hub/api-client';
import type { ReactNode } from 'react';

/** 语义色调：与设计方案 07 节状态色一一对应 */
export type StatusTone = 'green' | 'red' | 'amber' | 'blue' | 'indigo' | 'gray';

const TONE_COLOR: Record<StatusTone, string | undefined> = {
  green: 'success',
  red: 'error',
  amber: 'warning',
  blue: 'processing',
  indigo: 'purple',
  gray: undefined,
};

interface StatusTagProps {
  /** 语义色调（不传时按 gray 渲染） */
  tone?: StatusTone;
  children: ReactNode;
}

/** 状态标签：使用 antd Tag 的预置语义色，文字同时表达状态。 */
export default function StatusTag({ tone = 'gray', children }: StatusTagProps) {
  return <Tag color={TONE_COLOR[tone]}>{children}</Tag>;
}

interface EnumStatusTagProps {
  /** 枚举元信息映射（constants/enums 中的 BILL_STATUS / LEASE_STATUS 等） */
  map: Record<string, { label: string; color?: string; isStatus?: boolean }>;
  value: string | null | undefined;
}

/** 基于枚举映射的状态标签：label 取自枚举、直接使用对应颜色 */
export function EnumStatusTag({ map, value }: EnumStatusTagProps) {
  if (!value) return <Tag>-</Tag>;
  const meta = map[value];
  return (
    <Tag color={meta?.isStatus ? statusTone(value) : meta?.color}>
      {meta?.label ?? value}
    </Tag>
  );
}
