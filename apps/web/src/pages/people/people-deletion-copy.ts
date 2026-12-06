export const peopleDeletionCopy = {
  tenant: {
    label: '租客',
    description:
      '该租客的全部租约及续租换房后续合同、账单、收退款、押金和退房结算将一起删除，无法恢复。',
  },
  landlord: {
    label: '房东',
    description:
      '该房东的拿房合同、下属租约及续租换房后续合同、关联账单、收付款、押金和退出记录将一起删除，无法恢复。',
  },
} as const;
