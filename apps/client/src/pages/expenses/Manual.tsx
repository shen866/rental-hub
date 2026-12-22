import {
  expensesControllerAdjustManual,
  expensesControllerCreateManual,
  expensesControllerWithVoucher,
  type Expense,
  type ManualExpenseDto,
} from '@rental-hub/api-client';
import { useState } from 'react';
import { useScope } from '../../auth/useScope';
import {
  Amount,
  PaymentMethodField,
  OperatingAction,
  Reason,
} from '../../components/business';
import {
  Choice,
  DateField,
  FormItem,
  Grid,
  TextInput,
} from '../../components/ui';
import { read, today } from '../../lib/operations';

/** 已付支出与付款流水在同一事务登记。 */
export function Manual({
  id,
  expense: e,
  done,
}: {
  id: string;
  expense?: Expense;
  done?: (id: string) => void;
}) {
  const { can } = useScope();
  const [requestId] = useState(() => crypto.randomUUID());
  const [paid, toggle] = useState(false);
  return (
    <OperatingAction
      id={id}
      done={e ? () => done?.(e.id) : undefined}
      title={e ? '确认调整' : paid ? '登记已付支出' : '创建待付支出'}
      confirm={paid ? '确认已实际付款，按发生日登记付款流水？' : undefined}
      run={async (f, r) => {
        const input = {
          apartmentId: id,
          amount: Number(read(f, 'amount')),
          expenseCategory: read(f, 'category'),
          expenseType: read(f, 'type') as ManualExpenseDto['expenseType'],
          payee: read(f, 'payee') || undefined,
          occurredDate: read(f, 'date'),
          dueDate: read(f, 'due') || undefined,
          note: read(f, 'note') || undefined,
          voucher: read(f, 'voucher') || undefined,
          paid,
          method: paid
            ? (read(f, 'method') as ManualExpenseDto['method'])
            : undefined,
        };
        if (e)
          await expensesControllerAdjustManual(
            e.id,
            { ...input, revision: e.revision, reason: read(f, 'reason') },
            r,
          );
        else {
          const file = f.get('file');
          const saved =
            file instanceof File && file.size
              ? await expensesControllerWithVoucher(
                  { ...input, file, requestId },
                  r,
                )
              : await expensesControllerCreateManual(
                  { ...input, requestId },
                  r,
                );
          done?.(saved.data.id);
        }
      }}
    >
      <TextInput
        label="支出事项"
        required
        name="category"
        defaultValue={e?.expenseCategory}
      />
      <FormItem label="分类">
        <Choice
          label="分类"
          name="type"
          defaultValue={e?.expenseType ?? '其他支出'}
          options={[
            ...[
              '装修改造',
              '卫生清洁',
              '商务活动',
              '其他',
              '水电费用',
              '维修维护',
              '清洁保洁',
              '中介服务',
              '赔偿与损失',
              '其他支出',
            ].map((t) => ({ value: t, label: t })),
          ]}
        />
      </FormItem>
      <Amount defaultValue={e?.totalAmount} />
      <TextInput label="收款方" name="payee" defaultValue={e?.payee ?? ''} />
      <Grid columns={2}>
        <FormItem label="发生日">
          <DateField
            label="发生日"

            name="date"
            defaultValue={e?.occurredDate?.slice(0, 10) ?? today()}
            required
          />
        </FormItem>
        <FormItem label="到期日">
          <DateField
            label="到期日"

            name="due"
            defaultValue={e?.dueDate?.slice(0, 10)}
          />
        </FormItem>
      </Grid>
      <TextInput
        label="凭证号"
        name="voucher"
        defaultValue={e?.voucher ?? ''}
      />
      <TextInput label="备注" name="note" defaultValue={e?.note ?? ''} />
      {e ? (
        <Reason />
      ) : (
        <>
          <TextInput
            label="上传凭证（PNG、JPEG、WebP，最多 10 MB）"
            type="file"
            name="file"
            accept="image/jpeg,image/png,image/webp"
          />
          <TextInput
            type="checkbox"
            label="已实际付款"
            checked={paid}
            disabled={!can(id, 'disbursement:pay')}
            onChange={(e) => toggle(e.target.checked)}
          />
          {paid && <PaymentMethodField />}
        </>
      )}
    </OperatingAction>
  );
}
