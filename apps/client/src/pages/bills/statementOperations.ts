export const operationTitles = {
  collect: '登记收款',
  recover: '追缴尾款',
  restore: '恢复账单',
  refund: '账单退款',
  copy: '复制账单',
};
export type StatementOperation = keyof typeof operationTitles;
