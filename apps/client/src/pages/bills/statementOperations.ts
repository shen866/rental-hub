export const operationTitles = {
  collect: '登记收款',
  writeOff: '核销尾款',
  void: '作废费用',
  restore: '恢复账单',
  refund: '账单退款',
  adjust: '调整费用',
  detail: '费用详情',
  copy: '复制账单',
  copies: '复制记录',
  history: '变更记录',
};
export type StatementOperation = keyof typeof operationTitles;
