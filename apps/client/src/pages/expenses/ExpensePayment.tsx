import {
  expensesControllerRecover,
  expensesControllerPay,
  type Expense,
} from '@rental-hub/api-client';
import {
  Amount,
  PaymentMethodField,
  OperatingAction,
} from '../../components/business';
import { TextInput } from '../../components/ui';
import { read } from '../../lib/read';
import { receipt } from '../../components/business/payment';
/** 应付详情与总表共用同一笔实付的请求、余额和确认。 */
export function ExpensePayment({
  id,
  expense,
  close,
}: {
  id: string;
  expense: Expense;
  close: () => void;
}) {
  const item = expense.id;
  const open =
    Math.round(
      (expense.totalAmount -
        expense.paidAmount -
        expense.settlementOffsetAmount) *
        100,
    ) / 100;
  const recover = open < 0;
  return (
    <OperatingAction
      done={close}
      key={item + open}
      id={id}
      confirm={
        expense.utilityContractId
          ? '确认已实际支付这笔水电费用？此操作只登记流水。'
          : undefined
      }
      posting={[recover ? '追回' : '付款', item]}
      title={recover ? '确认已追回' : '确认已付款'}
      run={(f, r, key) =>
        (recover ? expensesControllerRecover : expensesControllerPay)(
          item,
          { ...receipt(f, key), note: read(f, 'note') || undefined },
          r,
        )
      }
    >
      <Amount defaultValue={Math.abs(open)} max={Math.abs(open)} />
      <PaymentMethodField />
      <TextInput label="付款备注" name="note" />
      <small>仅登记实际收付，不发起转账。</small>
    </OperatingAction>
  );
}
