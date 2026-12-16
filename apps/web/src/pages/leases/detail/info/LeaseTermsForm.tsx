import { useBusinessNavigate } from '../../../../lib/businessRoutes';
import { useAuth } from '../../../../auth/AuthContext';
import { hasPermission } from '../../../../lib/permissions';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Input, TextArea, Switch, Toast } from 'antd-mobile';
import {
  useLeasesControllerEditBeforeMoveIn,
  useLeasesControllerChangeTerm,
  useLeasesControllerChangeDeposit,
  type LeaseDetailResponseDto,
} from '@rental-hub/api-client';
import Form from '../../../../components/Form';
import FullPageTaskLayout from '../../../../components/FullPageTaskLayout';
import DateField from '../../../../components/DateField';
import type { PopupTransition } from '../../../../hooks/usePopupTarget';
import { amountRule } from '../../../../lib/amount-rule';
import { getErrorMessage, formatMoney } from '../../../../lib/format';
import LeaseFeeFields from '../../LeaseFeeFields';
import {
  validateLeaseFees,
  toLeaseFeeInputs,
  toLeaseFeeFormValues,
  type LeaseFeeFormValue,
} from '../../lease-fees';
import { correctionAmounts } from './lease-correction-fields';

const titles = { edit: '编辑租约', term: '租期调整', deposit: '押金调整' };
type Values = {
  rentAmount: string;
  depositAmount: string;
  waterUnitPrice: string;
  powerUnitPrice: string;
  paymentDay: string;
  fees: LeaseFeeFormValue[];
  startDate: string;
  endDate: string;
  autoRenew: boolean;
  note: string;
  reason: string;
};
const required = { required: true };
/** 未入住时替换初始条款，履约后租期和押金各自独立确认。 */
export default function LeaseTermsForm({
  lease,
  mode,
  transition,
  onClose,
}: {
  lease: LeaseDetailResponseDto;
  mode: keyof typeof titles;
  transition: PopupTransition;
  onClose: () => void;
}) {
  const navigate = useBusinessNavigate();
  const { user } = useAuth();
  const client = useQueryClient();
  const [form] = Form.useForm<Values>();
  const [collect, setCollect] = useState(false);
  const [revision] = useState(lease.updatedAt);
  const [openEnded, setOpenEnded] = useState(mode === 'term' && !lease.endDate);
  const amount = Form.useWatch('depositAmount', form);
  const mutation = {
    onSuccess: async () => {
      Toast.show({ icon: 'success', content: titles[mode] + '已保存' });
      onClose();
      await client.invalidateQueries();
    },
    onError: (error: Error) => Toast.show(getErrorMessage(error)),
  };
  const edit = useLeasesControllerEditBeforeMoveIn({ mutation });
  const term = useLeasesControllerChangeTerm({ mutation });
  const deposit = useLeasesControllerChangeDeposit({
    mutation: {
      ...mutation,
      onSuccess: async ({ data }) => {
        await mutation.onSuccess();
        if (collect && data.remaining > 0 && data.statementId)
          void navigate(
            '/leases/' + lease.id + '/collect?statementId=' + data.statementId,
          );
      },
    },
  });
  const busy = edit.isPending || term.isPending || deposit.isPending;
  const editing = mode === 'edit';
  const roomDeposit = lease.deposits?.find((d) => d.type === 'ROOM');
  const held =
    (roomDeposit?.paidAmount ?? 0) -
    (roomDeposit?.deductedAmount ?? 0) -
    (roomDeposit?.refundedAmount ?? 0);
  const difference = Number(amount) - held;
  /** 只提交当前业务允许的字段，合同版本以打开时的记录为准。 */
  function submit(v: Values) {
    if (busy) return;
    const id = lease.id;
    const reason = v.reason?.trim();
    if (mode === 'term')
      return term.mutate({
        id,
        data: {
          revision,
          reason,
          endDate: openEnded ? null : v.endDate,
          autoRenew: !openEnded && v.autoRenew,
        },
      });
    if (mode === 'deposit')
      return deposit.mutate({
        id,
        data: { revision, reason, depositAmount: Number(v.depositAmount) },
      });
    edit.mutate({
      id,
      data: {
        revision,
        startDate: v.startDate,
        endDate: v.endDate,
        autoRenew: v.autoRenew,
        paymentDay: Number(v.paymentDay),
        depositAmount: Number(v.depositAmount),
        rentAmount: Number(v.rentAmount),
        powerUnitPrice: Number(v.powerUnitPrice),
        waterUnitPrice: Number(v.waterUnitPrice),
        fees: toLeaseFeeInputs(v.fees),
        note: v.note?.trim() ?? '',
      },
    });
  }
  return (
    <FullPageTaskLayout
      {...transition}
      label={titles[mode]}
      onClose={busy ? undefined : onClose}
    >
      <Form
        form={form}
        initialValues={{
          startDate: lease.startDate.slice(0, 10),
          endDate: lease.endDate?.slice(0, 10),
          autoRenew: lease.autoRenew,
          paymentDay: String(lease.paymentDay),
          depositAmount: String(lease.depositAmount),
          rentAmount: String(lease.rentAmount),
          powerUnitPrice: String(lease.powerUnitPrice),
          waterUnitPrice: String(lease.waterUnitPrice),
          fees: toLeaseFeeFormValues(lease.fees),
          note: lease.note ?? '',
        }}
        onFinish={submit}
        footer={
          <Form.Submit
            size="middle"
            block
            color="primary"
            loading={busy}
            disabled={busy}
          >
            {editing ? '保存租约' : '确认调整'}
          </Form.Submit>
        }
      >
        {editing && (
          <>
            <p className="meta-text">
              仅限未履约租约。保存后将按新条款重新生成未收的首期费用。
            </p>
            <Form.Item name="startDate" label="起租日" rules={[required]}>
              <DateField />
            </Form.Item>
          </>
        )}
        {mode === 'term' && (
          <>
            <p className="meta-text">
              当前到期日 {lease.endDate?.slice(0, 10) ?? '不定期'}
              ，确认后立即生效。
            </p>
            <label className="flex items-center gap-2">
              <Switch checked={openEnded} onChange={setOpenEnded} />
              不定期租赁
            </label>
          </>
        )}
        {mode !== 'deposit' && !openEnded && (
          <>
            <Form.Item name="endDate" label="到期日" rules={[required]}>
              <DateField />
            </Form.Item>
            <Form.Item
              name="autoRenew"
              label="到期自动续住"
              valuePropName="checked"
            >
              <Switch />
            </Form.Item>
          </>
        )}
        {editing && (
          <>
            {correctionAmounts.map(({ key, label, unit }) => (
              <Form.Item
                key={key}
                name={key}
                label={label}
                extra={unit}
                rules={[{ required: true }, amountRule(0.01)]}
              >
                <Input
                  className="field-input"
                  inputMode="decimal"
                  readOnly={busy}
                />
              </Form.Item>
            ))}
            <Form.Item
              name="depositAmount"
              label="房租押金"
              rules={[{ required: true }, amountRule(0, 9999999999.99)]}
            >
              <Input
                className="field-input"
                inputMode="decimal"
                readOnly={busy}
              />
            </Form.Item>
            <Form.Item
              name="paymentDay"
              label="付款日（每月几号）"
              rules={[
                {
                  required: true,
                  pattern: /^(?:[1-9]|[12]\d|3[01])$/,
                  message: '请输入 1 到 31 的整数',
                },
              ]}
            >
              <Input
                className="field-input"
                inputMode="numeric"
                readOnly={busy}
              />
            </Form.Item>
            <Form.Item
              name="fees"
              label="合同内附加费"
              rules={[{ validator: validateLeaseFees }]}
            >
              <LeaseFeeFields />
            </Form.Item>
            <Form.Item name="note" label="合同备注">
              <TextArea
                className="field-textarea"
                maxLength={500}
                rows={3}
                showCount
                readOnly={busy}
              />
            </Form.Item>
          </>
        )}
        {mode === 'deposit' && (
          <>
            <p>
              当前约定 {formatMoney(lease.depositAmount)} · 实际持有{' '}
              {formatMoney(held)}
            </p>
            <Form.Item
              name="depositAmount"
              label="调整后房租押金（元）"
              rules={[required, amountRule(0)]}
            >
              <Input className="field-input" inputMode="decimal" />
            </Form.Item>
            <p className="meta-text" aria-live="polite">
              {amount &&
                Number.isFinite(difference) &&
                (difference === 0
                  ? '调整后两清'
                  : (difference > 0 ? '调整后待收 ' : '调整后待退 ') +
                    formatMoney(Math.abs(difference)))}
              。确认后更新应收，实际收退请在账单中登记。
            </p>
            {Number(amount) > Math.max(lease.depositAmount, held) &&
              hasPermission(user, 'payment:collect') &&
              hasPermission(user, 'bill:view') && (
                <label className="flex gap-2 items-center">
                  <Switch checked={collect} onChange={setCollect} />
                  保存后前往收取本次补差
                </label>
              )}
          </>
        )}
        {!editing && (
          <Form.Item
            name="reason"
            label="调整原因"
            rules={[{ required: true, whitespace: true }]}
          >
            <TextArea className="field-textarea" maxLength={500} />
          </Form.Item>
        )}
      </Form>
    </FullPageTaskLayout>
  );
}
