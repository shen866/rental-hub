import { feeCategoryLabels } from './generated/migration-sheets';
import type {
  Expense,
  ExpenseItem,
  ExpenseItemCategory,
  ManualExpenseDtoExpenseType,
} from './generated/models';

export const expenseSourceLabels = {
  CONTRACT: '合同账单',
  DEPOSIT: '押金账单',
  MANUAL: '手工登记',
} satisfies Record<Expense['source'], string>;

export const expenseItemCategoryLabels =
  feeCategoryLabels.payableItemLabels satisfies Record<
    ExpenseItemCategory,
    string
  >;

export const manualExpenseCategories =
  feeCategoryLabels.manualCategoryChoices satisfies readonly ManualExpenseDtoExpenseType[];

const manualNames = new Map<
  string,
  readonly [string, ManualExpenseDtoExpenseType]
>([
  ['房东水电', ['水电费', '水电费用']],
  ['水电费', ['水电费', '水电费用']],
  ['水费', ['水费', '水电费用']],
  ['电费', ['电费', '水电费用']],
  ['装修改造', ['装修改造费', '装修改造']],
  ['装修改造费', ['装修改造费', '装修改造']],
  ['维修', ['维修费', '维修维护']],
  ['维修费', ['维修费', '维修维护']],
  ['卫生清洁', ['保洁费', '清洁保洁']],
  ['保洁费', ['保洁费', '清洁保洁']],
  ['商务活动', ['商务活动费', '商务活动']],
  ['商务活动费', ['商务活动费', '商务活动']],
  ['中介费', ['中介服务费', '中介服务']],
  ['中介服务费', ['中介服务费', '中介服务']],
  ['清退损失', ['清退损失', '赔偿与损失']],
  ['赔偿', ['赔偿款', '赔偿与损失']],
  ['赔偿款', ['赔偿款', '赔偿与损失']],
  ['其他', ['其他支出', '其他支出']],
  ['其他支出', ['其他支出', '其他支出']],
]);

export const manualExpenseNames = [
  ...new Set([...manualNames.values()].map(([name]) => name)),
];

export function manualExpenseName(name: string) {
  const trimmed = name.trim();
  return manualNames.get(trimmed)?.[0] ?? trimmed;
}

/** 将已知历史名称映射到标准名称，自定义名称原样展示。 */
export function expenseItemName(item: ExpenseItem, source: Expense['source']) {
  if (source === 'MANUAL') return manualExpenseName(item.name);
  if (item.category === 'RENT') return '整租租金';
  if (item.category === 'DEPOSIT') return '房东押金';
  if (item.category === 'UTILITY') return manualExpenseName(item.name);
  return item.name;
}

/** 生成费用列表和详情共用的名称。 */
export function expenseName(expense: Expense) {
  if (expense.source === 'MANUAL' && expense.expenseCategory) {
    return manualExpenseName(expense.expenseCategory);
  }
  const names = [
    ...new Set(
      expense.items?.map((item) => expenseItemName(item, expense.source)),
    ),
  ];
  if (names.length) return names.join('、');
  if (expense.source === 'DEPOSIT') return '房东押金';
  if (expense.billKind === 'RENT') return '整租租金';
  if (expense.billKind === 'UTILITY') return '水电费';
  return '应付费用';
}

/** 在新建表单中根据预设名称建议分类。 */
export function suggestedExpenseCategory(name: string | null | undefined) {
  return manualNames.get(name?.trim() ?? '')?.[1] ?? '其他支出';
}

/** 展示账目已登记的分类。 */
export function manualExpenseCategory(type: string | null | undefined) {
  if (type === '卫生清洁') return '清洁保洁';
  if (type === '其他') return '其他支出';
  return manualExpenseCategories.find((value) => value === type);
}

/** 汇总账单的费用分类，保留历史租金和水电合账的多分类。 */
export function expenseClassification(expense: Expense) {
  if (expense.source === 'MANUAL') {
    return manualExpenseCategory(expense.expenseType) ?? '未分类';
  }
  const labels = [
    ...new Set(
      expense.items?.map(({ category }) => expenseItemCategoryLabels[category]),
    ),
  ];
  if (labels.length) return labels.join('、');
  if (expense.source === 'DEPOSIT') return expenseItemCategoryLabels.DEPOSIT;
  if (expense.billKind === 'RENT' || expense.billKind === 'UTILITY') {
    return expenseItemCategoryLabels[expense.billKind];
  }
  return '—';
}
