import { formatAmount } from '../lib/format';

export type MoneyTone = 'green' | 'red' | 'plain';

interface MoneyTextProps {
  /** 金额（元），null/undefined 渲染为 - */
  value: number | null | undefined;
  /** 着色：green 正向 / red 警示 / plain 中性（默认中性，避免满屏红绿） */
  tone?: MoneyTone;
  /** 加粗（默认加粗，金额是核心信息） */
  strong?: boolean;
  /** 正数带 + 号（用于差额/毛利） */
  plusSign?: boolean;
  className?: string;
}

const TONE_CLASS: Record<MoneyTone, string> = {
  green: 'ux-money--green',
  red: 'ux-money--red',
  plain: '',
};

/** 金额展示：千分位 + 两位小数 + 等宽数字 + 可选语义色 */
export default function MoneyText({
  value,
  tone = 'plain',
  strong = true,
  plusSign = false,
  className,
}: MoneyTextProps) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return <span className="ux-money">-</span>;
  }
  const text = `${plusSign && value > 0 ? '+' : ''}${formatAmount(value)}`;
  const cls = [
    'ux-money',
    TONE_CLASS[tone],
    strong ? 'ux-money--strong' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');
  return <span className={cls}>{text}</span>;
}
