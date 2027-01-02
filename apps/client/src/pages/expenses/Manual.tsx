import { paymentMethod } from '../../components/business/payment';
import {
  expensesControllerAdjustManual,
  expensesControllerCreateManual,
  expensesControllerWithVoucher,
  type Expense,
  ManualExpenseDtoExpenseType,
  type ManualExpenseDto,
} from '@rental-hub/api-client';
import { useState, useRef } from 'react';
import { useScope } from '../../auth/useScope';
import {
  Amount,
  PaymentMethodField,
  OperatingAction,
  Reason,
  methods,
} from '../../components/business';
import {
  Disclosure,
  Choice,
  Card,
  Info,
  useConfirmation,
  DateField,
  FormItem,
  Grid,
  TextInput,
} from '@rental-hub/ui';
import { read } from '@rental-hub/frontend/read';
import { today } from '../../lib/today';

import { money } from '../../lib/money';
const maxVoucherBytes = 10 * 1024 * 1024;
const images = ['image/jpeg', 'image/png', 'image/webp'];
/** 已付支出与付款流水在同一事务登记。 */
export function Manual({
  id,
  expense: e,
  choose,
  done,
}: {
  id: string;
  expense?: Expense;
  choose?: (id: string) => void;
  done?: (id: string) => void;
}) {
  const { can, label, scope } = useScope();
  const ask = useConfirmation();
  const [fileError, warn] = useState('');
  const [requestId] = useState(() => crypto.randomUUID());
  const [checked, toggle] = useState(false);
  const saved = useRef(e?.id);
  const payAllowed = can(id, 'disbursement:pay');
  const apartments = scope.apartments.filter((a) =>
    can(a.apartmentId, 'expense:manage'),
  );
  const paid = checked && payAllowed;
  return (
    <OperatingAction
      id={id}
      done={() => done?.(saved.current)}
      title={e ? '确认调整' : '保存支出'}
      disabled={!can(id, e ? 'expense:adjust' : 'expense:manage')}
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
          method: paid ? paymentMethod(f) : undefined,
        };
        if (
          !e &&
          !(await ask(
            label(id) +
              ' · ' +
              input.expenseCategory +
              ' · ' +
              money(input.amount) +
              (paid
                ? '。确认已通过' +
                  methods[input.method] +
                  '实际付款？将按发生日登记付款流水。'
                : '。保存后生成待付记录。'),
            { title: '核对支出', action: '确认保存' },
          ))
        )
          return false;
        if (e)
          await expensesControllerAdjustManual(
            e.id,
            { ...input, revision: e.revision, reason: read(f, 'reason') },
            r,
          );
        else {
          const file = f.get('file');
          const result =
            file instanceof File && file.size
              ? await expensesControllerWithVoucher(
                  { ...input, file, requestId },
                  r,
                )
              : await expensesControllerCreateManual(
                  { ...input, requestId },
                  r,
                );
          saved.current = result.data.id;
        }
      }}
    >
      <Card stack>
        {choose ? (
          <FormItem label="所属公寓">
            <Choice
              label="所属公寓"
              value={id}
              options={apartments.map((a) => ({
                value: a.apartmentId,
                label: label(a.apartmentId),
              }))}
              onChange={(next) => {
                if (next !== id) {
                  toggle(false);
                  choose(next);
                }
              }}
            />
          </FormItem>
        ) : (
          <Info label="所属公寓">{label(id)}</Info>
        )}
        <TextInput
          label="支出事项"
          pattern=".*\S.*"
          maxLength={100}
          placeholder="例如，楼道灯维修"
          required
          name="category"
          defaultValue={e?.expenseCategory}
        />
        <FormItem label="分类">
          <Choice
            label="分类"
            name="type"
            defaultValue={e?.expenseType ?? '其他支出'}
            options={Object.values(ManualExpenseDtoExpenseType)
              .filter(
                (t) =>
                  t === e?.expenseType || !['卫生清洁', '其他'].includes(t),
              )
              .map((t) => ({ value: t, label: t }))}
          />
        </FormItem>
        <Amount label="支出金额（元）" defaultValue={e?.totalAmount} />
        {!e && (
          <TextInput
            type="file"
            name="file"
            label="上传凭证（PNG、JPEG、WebP，最多 10 MB）"
            accept={images.join(',')}
            error={fileError || undefined}
            onChange={(event) => {
              const file = event.target.files?.[0];
              const message =
                file &&
                (!images.includes(file.type) || file.size > maxVoucherBytes)
                  ? '请选择符合格式和大小的图片'
                  : '';
              event.target.setCustomValidity(message);
              warn(message);
            }}
          />
        )}
        <Disclosure open={!!e} summary="更多信息 · 收款方、日期、凭证号与备注">
          <div className="tw:grid tw:gap-md tw:mt-md">
            <TextInput
              label="收款方"
              maxLength={200}
              name="payee"
              defaultValue={e?.payee ?? ''}
            />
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
              maxLength={2000}
              defaultValue={e?.voucher ?? ''}
            />
            <TextInput
              multiline
              rows={2}
              label="备注"
              name="note"
              maxLength={2000}
              defaultValue={e?.note ?? ''}
            />
          </div>
        </Disclosure>{' '}
        {e && <Reason />}
      </Card>
      {!e && (
        <Card stack>
          {payAllowed && (
            <TextInput
              type="checkbox"
              label="已实际付款"
              checked={paid}
              onChange={(event) => toggle(event.target.checked)}
            />
          )}
          {paid && <PaymentMethodField label="付款方式" />}
          <small>
            {paid ? '将同时记录支出和付款流水。' : '保存后生成待付记录。'}
          </small>
        </Card>
      )}
    </OperatingAction>
  );
}
