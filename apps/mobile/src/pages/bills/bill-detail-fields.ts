import {
  billCategoryLabels,
  billSourceLabels,
  billDifferenceOptions,
  isBillAmountLocked,
  type BillDetailResponseDto,
} from '@rental-hub/api-client';
import type { DescriptionItem } from '../../components/DescriptionList';
import { billPeriodLabel } from '../../lib/bill-period';
import { formatDate, formatMoney } from '../../lib/format';

/** 仅实际按时段计费的费用展示区间，导入快照和一次性费用不使用占位日期。 */
function billPeriodFields(bill: BillDetailResponseDto): DescriptionItem[] {
  const periodBill = bill.originalBill ?? bill;
  const period = billPeriodLabel(periodBill);
  const fields: DescriptionItem[] = period
    ? [{ label: bill.adjustmentType ? '原账单账期' : '账期', value: period }]
    : [];
  if (
    ['RENT', 'UTILITY', 'FEE'].includes(bill.category) &&
    ['INITIAL', 'PERIODIC', 'EXTRA', 'SETTLEMENT'].includes(bill.source) &&
    bill.periodStart.slice(0, 10) !== bill.periodEnd.slice(0, 10)
  ) {
    fields.push({
      label: bill.adjustmentType ? '原计费区间' : '计费区间',
      value: `${formatDate(bill.periodStart)} ~ ${formatDate(bill.periodEnd)}`,
    });
  }
  return fields;
}

/** 按费用类别、来源和收退方向生成账单详情字段。 */
export function billDetailFields(bill: BillDetailResponseDto) {
  const fields: DescriptionItem[] = [
    { label: '账单编号', value: bill.ref },
    { label: '费用类别', value: billCategoryLabels[bill.category] },
    {
      label: '账单来源',
      value: bill.adjustmentType ? '差额调整单' : billSourceLabels[bill.source],
    },
    { label: '出账日期', value: formatDate(bill.billingDate) },
    ...billPeriodFields(bill),
  ];
  if (bill.source === 'SETTLEMENT') {
    fields.push({
      label: '结算日期',
      value: formatDate(bill.billingCycleStart),
    });
  }
  if (bill.adjustmentType) {
    fields.push({
      label: '调整类型',
      value: billDifferenceOptions.find(
        (item) => item.value === bill.adjustmentType,
      )?.label,
    });
  }
  if (bill.category === 'UTILITY' && !bill.adjustmentType) {
    fields.push({
      label: '金额确认',
      value:
        bill.confirmation === 'CONFIRMED'
          ? '已确认'
          : (bill.confirmationReason ?? '待抄表'),
    });
  }
  if (
    bill.category !== 'DEPOSIT' &&
    bill.totalAmount >= 0 &&
    ['INITIAL', 'PERIODIC', 'WORK_ORDER', 'EXTRA'].includes(bill.source)
  ) {
    fields.push({
      label: '金额锁定',
      value: isBillAmountLocked(bill) ? '已锁定，通过关联差额单调整' : '未锁定',
    });
  }
  if (bill.note) {
    fields.push({
      label: bill.adjustmentType ? '调整原因' : '备注',
      value: bill.note,
    });
  }
  if (bill.historicalRef) {
    fields.push({ label: '原系统账单号', value: bill.historicalRef });
  }
  if (bill.openingPaidAmount > 0) {
    fields.push({
      label: '导入前已收',
      value: formatMoney(bill.openingPaidAmount),
    });
  }
  if (bill.openingReductionAmount > 0) {
    fields.push({
      label: '导入前减免',
      value: formatMoney(bill.openingReductionAmount),
    });
  }
  if (bill.settlementOffsetAmount !== 0) {
    fields.push({
      label: '结算抵扣',
      value: formatMoney(bill.settlementOffsetAmount),
    });
  }
  const refund = bill.totalAmount < 0;
  if (bill.dueDate) {
    fields.push({
      label: refund ? '应退截止' : '应收截止',
      value: formatDate(bill.dueDate),
    });
  }
  fields.push({
    label: '已结金额',
    value: formatMoney(Math.abs(bill.paidAmount)),
  });
  if (!['VOID', 'PAID', 'WRITTEN_OFF'].includes(bill.status)) {
    fields.push({
      label: refund ? '可退金额' : '可收金额',
      value: formatMoney(
        refund ? bill.refundAvailable : bill.collectibleAmount,
      ),
    });
  }
  return fields;
}
