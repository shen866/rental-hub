import StatusTag from '../../components/StatusTag';

interface FlowReversalTagProps {
  /** 本笔所冲正的原流水 id（本笔为红冲流水时非空） */
  reversalOfId?: string | null;
  /** 冲正时间（本笔已被冲正时非空） */
  reversedAt?: string | null;
}

/** 流水冲正标记：红冲流水 / 已冲正 / 正常流水（不渲染） */
export default function FlowReversalTag({
  reversalOfId,
  reversedAt,
}: FlowReversalTagProps) {
  if (reversalOfId) return <StatusTag tone="gray">撤销流水</StatusTag>;
  if (reversedAt) return <StatusTag tone="gray">已撤销</StatusTag>;
  return null;
}
