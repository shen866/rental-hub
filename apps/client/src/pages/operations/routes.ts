export const operations = [
  ['/meters', '抄表出账', 'bill:view'],
  ['/preferences', '经营设置', 'settings:manage'],
  ['/fees', '费用类型', 'settings:manage'],
  ['/orders', '维修工单', 'work_order:view'],
  ['/expenses', '应付与支出', 'expense:view'],
  ['/owners', '房东档案', 'landlord:view'],
  ['/contracts', '拿房合同', 'master_lease:view'],
  ['/ledger', '经营月报', 'ledger:view'],
] as const;
