const names: Record<string, string> = {
  'ledger:rooms': '房间经营（只读）',
  'ledger:evidence': '收支依据（只读）',
  'ledger:copy': '脱敏凭证副本',
  'user:manage': '成员管理',
  'role:manage': '岗位管理',
  'ownership:transfer': '交接所有权',
  'data:purge': '清除经营数据',
  'data:export': '导出数据',
  '*': '全部权限',
  'settings:manage': '高级设置',
  'import:manage': '数据导入',
  'master_lease:exit': '拿房退租',
  'meter:record': '登记抄表',
  'payment:collect': '登记实收',
  'payment:refund': '退款与冲正',
  'checkout:void': '结算作废',
  'work_order:accept': '工单验收与支出确认',
  'contract_photo:delete': '删除合同附件',
  'apartment:view': '公寓查看',
  'apartment:manage': '公寓管理',
  'bill:adjust': '调整应收金额',
  'expense:adjust': '调整或作废应付单',
  'disbursement:pay': '登记付款',
  'disbursement:correct': '付款冲正与追回',
  'room:view': '房间查看',
  'room:manage': '房间管理',
  'lease:view': '租约查看',
  'lease:manage': '租约管理',
  'bill:view': '账单查看',
  'bill:manage': '出账与登记收费项目',
  'bill:void': '作废费用',
  'bill:write_off': '核销费用尾款',
  'contract:void': '作废合同',
  'meter:transition_confirm': '确认换表或回零',
  'deposit:view': '押金查看',
  'landlord:view': '房东查看',
  'landlord:manage': '房东管理',
  'master_lease:view': '拿房合同查看',
  'master_lease:manage': '拿房合同管理',
  'expense:view': '应付查看',
  'expense:manage': '编制应付单',
  'ledger:view': '经营概览查看',
  'work_order:view': '查看工单',
  'work_order:manage': '管理工单',
};
export function permissionName(code: string) {
  return names[code] ?? code;
}

const domains = [
  ['公寓与房源', ['apartment', 'room', 'landlord', 'master_lease']],
  ['租约与合同', ['lease', 'contract', 'contract_photo', 'checkout']],
  ['账单与收款', ['bill', 'payment', 'deposit', 'meter']],
  ['应付与经营', ['expense', 'disbursement', 'ledger']],
  ['维修工单', ['work_order']],
  ['管理与设置', ['settings', 'import', 'user', 'role', 'ownership', 'data']],
] as const;

/** 未收录的权限仍展示原始标识。 */
export function permissionGroups(codes: string[]) {
  const groups = new Map<string, string[]>(
    domains.map(([title]) => [title, []]),
  );
  for (const code of new Set(codes)) {
    const title =
      domains.find(([, keys]) =>
        keys.some((key) => code.startsWith(key + ':')),
      )?.[0] ?? '其他权限';
    if (!groups.has(title)) groups.set(title, []);
    groups.get(title)?.push(code);
  }
  return Array.from(groups, ([title, items]) => ({ title, items })).filter(
    (g) => g.items.length,
  );
}
