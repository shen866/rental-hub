export const permissionDetails: Record<
  string,
  { label: string; description: string }
> = {
  'settings:manage': { label: '经营设置', description: '修改公寓的经营设置。' },
  'import:manage': {
    label: '数据导入',
    description: '管理公寓业务数据的导入。',
  },
  'master_lease:exit': {
    label: '拿房退租',
    description: '办理与房东的拿房合同退租。',
  },
  'meter:record': {
    label: '登记抄表',
    description: '按房间录入水表、电表读数，也可批量登记。',
  },
  'payment:collect': {
    label: '登记实收',
    description: '登记租客实付款，并按账单或租约分摊收款。',
  },
  'payment:refund': {
    label: '退款与冲正',
    description: '对原收款登记退款，或冲正错误的收款记录。',
  },
  'checkout:void': {
    label: '结算作废',
    description: '作废净收付金额为零的退房结算单。',
  },
  'work_order:accept': {
    label: '工单验收与支出确认',
    description: '验收已完成的工单，并确认相关支出。',
  },
  'contract_photo:delete': {
    label: '删除合同附件',
    description: '删除有误的合同附件。',
  },
  'apartment:view': {
    label: '公寓查看',
    description: '浏览公寓列表，查看单个公寓的详细资料。',
  },
  'apartment:manage': {
    label: '公寓管理',
    description: '新增公寓或编辑公寓资料。',
  },
  'bill:adjust': {
    label: '调整应收金额',
    description:
      '补收或减免账款、开具差额单、更正已入账读数、调整周期收费价格。',
  },
  'expense:adjust': {
    label: '调整或作废应付单',
    description: '调整已建应付金额，作废符合条件的应付单。',
  },
  'disbursement:pay': {
    label: '登记付款',
    description: '登记实际付款，包括创建手工支出时同步登记付款。',
  },
  'disbursement:correct': {
    label: '付款冲正与追回',
    description: '撤销错误付款流水，登记多付金额的实际追回。',
  },
  'room:view': {
    label: '房间查看',
    description: '查询房间列表，查看房间所属公寓和房间详情。',
  },
  'room:manage': {
    label: '房间管理',
    description: '新增和批量创建房间，修改房号、配置和目标租金。',
  },
  'lease:view': {
    label: '租约查看',
    description: '查看租约详情、合同附件和租客资料。',
  },
  'lease:manage': {
    label: '租约管理',
    description: '录入已签租约、维护租客资料和上传合同附件。',
  },
  'bill:view': {
    label: '账单查看',
    description: '查看账单明细、逾期情况和收款记录。',
  },
  'bill:manage': {
    label: '出账与登记收费项目',
    description: '生成到期账单、重试出账，登记或停用收费项目。',
  },
  'bill:void': {
    label: '作废费用',
    description: '作废账单中符合条件的费用明细。',
  },
  'bill:write_off': {
    label: '核销费用尾款',
    description: '核销单项费用中确认无法收回的余额。',
  },
  'contract:void': {
    label: '作废合同',
    description: '作废草稿状态或待收首款的租约。',
  },
  'meter:transition_confirm': {
    label: '确认换表或回零',
    description: '登记水电读数时确认换表或表计回零，另需登记抄表权限。',
  },
  'deposit:view': {
    label: '押金查看',
    description: '查询租客押金台账，查看押金状态和流水。',
  },
  'landlord:view': {
    label: '房东查看',
    description: '按姓名或手机号查找房东，查看房东详情。',
  },
  'landlord:manage': {
    label: '房东管理',
    description: '新增房东与编辑联系方式。',
  },
  'master_lease:view': {
    label: '拿房合同查看',
    description: '查看拿房合同详情、付房东押金流水和清退进度。',
  },
  'master_lease:manage': {
    label: '拿房合同管理',
    description: '签订拿房合同，办理合同退房。',
  },
  'expense:view': {
    label: '应付查看',
    description: '查看应付明细、付款记录及按类别汇总的支出。',
  },
  'expense:manage': {
    label: '编制应付单',
    description: '在公寓登记支出，重试出账失败的租金应付。',
  },
  'ledger:view': {
    label: '经营概览查看',
    description: '按账期查看经营数据，核对单个公寓的毛利、水电差价和空置成本。',
  },
  'work_order:view': {
    label: '查看工单',
    description: '浏览工单列表，查看工单处理状态。',
  },
  'work_order:manage': {
    label: '管理工单',
    description: '创建工单、转派负责人或登记完工。',
  },
};
