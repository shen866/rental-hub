import { Tag } from 'antd';
import type { ReactNode } from 'react';

/** 语义色调：与设计方案 07 节状态色一一对应 */
export type StatusTone = 'green' | 'red' | 'amber' | 'blue' | 'indigo' | 'gray';

const TONE_COLOR: Record<StatusTone, string | undefined> = {
  green: 'green',
  red: 'red',
  amber: 'gold',
  blue: 'blue',
  indigo: 'purple',
  gray: undefined,
};

/**
 * 将 antd 预置 Tag color 映射为语义色调。
 * green→成功 / red→错误 / gold|orange|warning→预警 / blue|cyan|geekblue|processing→进行中 / purple→indigo / default→灰
 */
function toneFromAntdColor(color?: string): StatusTone {
  switch (color) {
    case 'green':
      return 'green';
    case 'red':
      return 'red';
    case 'gold':
    case 'orange':
    case 'warning':
      return 'amber';
    case 'blue':
    case 'geekblue':
    case 'cyan':
    case 'processing':
      return 'blue';
    case 'purple':
      return 'indigo';
    default:
      return 'gray';
  }
}

interface StatusTagProps {
  /** 语义色调（不传时按 gray 渲染） */
  tone?: StatusTone;
  children: ReactNode;
  className?: string;
}

/** 状态标签：使用 antd Tag 的预置语义色，文字同时表达状态。 */
export default function StatusTag({
  tone = 'gray',
  children,
  className,
}: StatusTagProps) {
  return (
    <Tag color={TONE_COLOR[tone]} className={className}>
      {children}
    </Tag>
  );
}

interface EnumStatusTagProps {
  /** 枚举元信息映射（constants/enums 中的 BILL_STATUS / LEASE_STATUS 等） */
  map: Record<string, { label: string; color?: string }>;
  value: string | null | undefined;
}

/** 基于枚举映射的状态标签：label 取自枚举、色调由枚举 color 推导 */
export function EnumStatusTag({ map, value }: EnumStatusTagProps) {
  if (!value) return <Tag>-</Tag>;
  const meta = map[value];
  return (
    <StatusTag tone={toneFromAntdColor(meta?.color)}>
      {meta?.label ?? value}
    </StatusTag>
  );
}
