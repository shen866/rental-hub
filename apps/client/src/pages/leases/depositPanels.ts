export const labels = {
  CHARGE: '收取房租押金',
  REFUND: '退还房租押金',
  DEDUCT: '抵扣账单',
  ISSUE: '发放钥匙',
  RETURN: '收回钥匙',
};
export type Kind = keyof typeof labels;

export const depositKinds = Object.keys(labels) as Kind[];
export const depositPanels = ['押金详情', '押金记录', ...Object.values(labels)];
