/** 新签约的网费作为合同外月费办理。旧档案也使用过「网络费」和「宽带费」。 */
export const networkFeeNames = ['网费', '网络费', '宽带费'];

export const isNetworkFee = (name: string) =>
  networkFeeNames.includes(name.trim());
