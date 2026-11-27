export enum ManualExpenseType {
  RENOVATION = '装修改造',
  CLEANING = '卫生清洁',
  BUSINESS = '商务活动',
  OTHER = '其他',
  UTILITY = '水电费用',
  MAINTENANCE = '维修维护',
  HOUSEKEEPING = '清洁保洁',
  BROKERAGE = '中介服务',
  COMPENSATION = '赔偿与损失',
  OTHER_EXPENSE = '其他支出',
}

export const receivableCategoryLabels = {
  RENT: '租金',
  UTILITY: '水电费用',
  FEE: '固定费用',
  REPAIR: '维修维护',
  DEPOSIT: '押金',
  OTHER: '其他应收',
};

export const payableItemLabels = {
  RENT: '租赁费用',
  UTILITY: '水电费用',
  DEPOSIT: '押金',
  OTHER: '其他支出',
};

export const manualCategoryChoices = [
  ManualExpenseType.UTILITY,
  ManualExpenseType.RENOVATION,
  ManualExpenseType.MAINTENANCE,
  ManualExpenseType.HOUSEKEEPING,
  ManualExpenseType.BUSINESS,
  ManualExpenseType.BROKERAGE,
  ManualExpenseType.COMPENSATION,
  ManualExpenseType.OTHER_EXPENSE,
] as const;

export const openingBillChoices = {
  应收: Object.values(receivableCategoryLabels),
  应付: [
    payableItemLabels.RENT,
    payableItemLabels.DEPOSIT,
    ...manualCategoryChoices,
  ],
};
