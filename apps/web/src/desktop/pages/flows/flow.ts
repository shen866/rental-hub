import type { MoneyTone } from '../../components/MoneyText';

/** 收付款流水的冲正相关字段（Payment / Disbursement 共有） */
export interface FlowReversalFields {
  amount: number;
  /** 本笔所冲正的原流水 id（本笔为红冲流水时非空） */
  reversalOfId?: string | null;
  /** 冲正时间（本笔已被冲正时非空） */
  reversedAt?: string | null;
}

/**
 * 是否可发起冲正：仅正向、且未被冲正的流水可冲正。
 * 退付与红冲流水本身已是负向事实，再冲正语义不成立。
 */
export const isReversibleFlow = (flow: FlowReversalFields): boolean =>
  flow.amount > 0 && !flow.reversalOfId && !flow.reversedAt;

/** 流水金额色调：负向（退付/红冲）一律红色，正向沿用方向色（收款绿 / 付款红） */
export const flowAmountTone = (
  amount: number,
  positiveTone: MoneyTone,
): MoneyTone => (amount < 0 ? 'red' : positiveTone);

/** 拼接「主体 · 次体」展示串，缺项自动跳过；全为空时回退到 fallback */
export const joinSubject = (
  fallback: string,
  ...parts: Array<string | null | undefined>
): string => {
  const text = parts
    .filter((part): part is string => Boolean(part))
    .join(' · ');
  return text || fallback;
};
