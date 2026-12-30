export const labels = {
  CHARGE: '收取房租押金',
  REFUND: '退还房租押金',
  DEDUCT: '抵扣账单',
  ISSUE: '发放钥匙',
  RETURN: '收回钥匙',
};
export type Kind = keyof typeof labels;

export const depositKinds = Object.keys(labels).filter((key): key is Kind =>
  Object.hasOwn(labels, key),
);
export function isDepositPanel(
  panel: string,
): panel is Kind | 'deposit' | 'depositHistory' {
  return (
    panel === 'deposit' ||
    panel === 'depositHistory' ||
    Object.hasOwn(labels, panel)
  );
}
