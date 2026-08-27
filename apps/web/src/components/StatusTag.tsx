import type { ReactNode } from 'react';
import { enumLabel } from '../constants/enums';

/** 语义色调：与设计方案 07 节状态色一一对应 */
export type StatusTone = 'green' | 'red' | 'amber' | 'blue' | 'indigo' | 'gray';

const TONE_CLASS: Record<StatusTone, string> = {
  green: 'green',
  red: 'red',
  amber: 'amber',
  blue: 'blue',
  indigo: 'indigo',
  gray: 'gray',
};

/**
 * 将 antd 预置 Tag color 映射为语义色调。
 * green→成功 / red→错误 / gold|orange|warning→预警 / blue|cyan|geekblue|processing→进行中 / purple→indigo / default→灰
 */
export function toneFromAntdColor(color?: string): StatusTone {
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
  /** 是否显示前置圆点（状态 = 颜色 + 圆点 + 文字 三重编码，默认显示） */
  dot?: boolean;
  className?: string;
}

/** 状态标签：彩色圆点 + 彩色文字，禁止仅靠颜色传达状态 */
export default function StatusTag({
  tone = 'gray',
  children,
  dot = true,
  className,
}: StatusTagProps) {
  return (
    <span
      className={`ux-tag ${TONE_CLASS[tone]}${className ? ` ${className}` : ''}`}
    >
      {dot && <span className="ux-tag-dot" />}
      {children}
    </span>
  );
}

interface EnumStatusTagProps {
  /** 枚举元信息映射（constants/enums 中的 BILL_STATUS / LEASE_STATUS 等） */
  map: Record<string, { label: string; color?: string }>;
  value: string | null | undefined;
  dot?: boolean;
}

/** 基于枚举映射的状态标签：label 取自枚举、色调由枚举 color 推导 */
export function EnumStatusTag({ map, value, dot }: EnumStatusTagProps) {
  if (!value) return <span className="ux-tag gray">-</span>;
  const meta = map[value];
  return (
    <StatusTag tone={toneFromAntdColor(meta?.color)} dot={dot}>
      {meta?.label ?? value}
    </StatusTag>
  );
}

/** 便捷：仅取枚举 label（避免页面重复 import enumLabel） */
export const enumLabelText = enumLabel;
