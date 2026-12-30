export const destinations = [
  {
    words: /收支|流水|现金流/,
    label: '收支流水',
    path: '/bills?view=flows',
    permission: 'bill:view',
  },
  {
    words: /月报|经营|利润/,
    label: '经营月报',
    path: '/ledger',
    permission: 'ledger:view',
  },
  {
    words: /维修|工单/,
    label: '维修工单',
    path: '/orders',
    permission: 'work_order:view',
  },
  {
    words: /应付|支出|付款/,
    label: '应付与支出',
    path: '/expenses',
    permission: 'expense:view',
  },
  {
    words: /收款|账单|收费|房租/,
    label: '账单',
    path: '/bills',
    permission: 'bill:view',
  },
  {
    words: /租约|退房|换房|续租/,
    label: '租约',
    path: '/leases',
    permission: 'lease:view',
  },
  {
    words: /招租|带看|预订|签约/,
    label: '招租',
    path: '/recruit',
    permission: 'room:view',
  },
];
/** 只推荐查看入口，不解析写入参数或保留原始问题。 */
export function assistantGuide(
  input: string,
  allowed: (permission: string) => boolean,
) {
  const match = destinations.find((d) => d.words.test(input));
  return match && allowed(match.permission)
    ? { label: match.label, path: match.path }
    : { label: '全部功能', path: '/all' };
}
