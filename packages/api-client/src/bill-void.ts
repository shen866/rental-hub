import type { Bill } from './generated/models';
import { billName } from './bill-labels';

const sourceConsequences = {
  INITIAL:
    '首期出账进度将回退。后续手动或自动出账时，符合条件的费用可能重新生成；作废不代表免收，也不会取消租约。',
  PERIODIC:
    '该期出账进度将回退。后续手动或自动出账时，符合条件的费用可能重新生成；作废不代表免收。同账期其他有效费用不会重复生成。',
  DEPOSIT: '仅作废这项押金应收，不会解除租约中的押金约定，也不会办理退押金。',
  EXTRA: '仅取消这笔合同外费用的收付要求，不会修改租约中的费用约定。',
  SETTLEMENT:
    '仅作废这项结算费用，不会撤销退租或恢复房间占用。如需回退重算，请使用退租结算的作废操作。',
  WORK_ORDER: '仅取消这项工单费用的收款要求，不会取消工单或撤销已完成的服务。',
  HISTORY: '仅作废这张历史账单，不会撤销数据迁入或修改其他导入记录。',
} satisfies Record<Bill['source'], string>;

const differenceConsequences = {
  SUPPLEMENT: '本次补收要求将取消，原费用的出账金额和核销记录保留。',
  REDUCTION:
    '本次减免退付要求将取消，并释放占用的可调减额度；原费用的出账金额和核销记录保留。',
  REFUND:
    '本次退款要求将取消，并释放占用的可调减额度；原费用的出账金额和核销记录保留。',
};

/** 按账单来源、费用类别和调整用途说明作废后果，供两端确认弹窗共用。 */
export function billVoidConfirmation(
  bill: Pick<Bill, 'source' | 'category' | 'name' | 'totalAmount'> & {
    adjustmentType?: keyof typeof differenceConsequences | null;
  },
) {
  const effects = [
    bill.totalAmount < 0
      ? '这项费用将标记为已作废，不再办理退付；作废操作不会实际退款。'
      : '这项费用将标记为已作废，不再收款，也不再计入待收。',
    bill.adjustmentType
      ? differenceConsequences[bill.adjustmentType]
      : sourceConsequences[bill.source],
  ];
  if (bill.category === 'DEPOSIT') {
    effects.push('关联的未收押金台账将删除；已收押金记录保留。');
  }
  effects.push('原账单、费用金额和操作历史保留，已有收款及冲正流水保留。');
  return { title: `确认作废「${billName(bill)}」？`, effects };
}
