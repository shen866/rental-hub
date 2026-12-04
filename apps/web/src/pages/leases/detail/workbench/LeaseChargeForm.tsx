import type { PopupTransition } from '../../../../hooks/usePopupTarget';
import ResponsivePopup from '../../../../components/ResponsivePopup/ResponsivePopup';
import { CheckOutline } from 'antd-mobile-icons';
import { useNavigate } from 'react-router-dom';
import { useRef } from 'react';
import { TextArea, Input, Button, Form, Toast } from 'antd-mobile';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  leaseChargesControllerChangePrice,
  type LeaseCharge,
  leaseChargesControllerCreate,
  leaseChargesControllerIncidental,
} from '@rental-hub/api-client';
import { useAuth } from '../../../../auth/AuthContext';
import { hasPermission } from '../../../../lib/permissions';
import { amountRule } from '../../../../lib/amount-rule';
import SheetForm from '../../../../components/SheetForm';
import DateField from '../../../../components/DateField';
import { getErrorMessage, today } from '../../../../lib/format';

type ChargeFormValues = {
  name: string;
  amount: string;
  date: string;
  note?: string;
};

/** 周期服务与一次性费用使用独立表单，提交后刷新租约账单。 */
export default function LeaseChargeForm({
  leaseId,
  startDate,
  endDate,
  recurring,
  charge,
  transition,
  onClose,
}: {
  leaseId: string;
  startDate: string;
  endDate?: string;
  recurring: boolean;
  charge?: LeaseCharge;
  transition: PopupTransition;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const canCollect =
    hasPermission(user, 'payment:collect') && hasPermission(user, 'bill:view');
  const openingService = recurring && !charge;
  const requestId = useRef(crypto.randomUUID());
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: async (values: ChargeFormValues) => {
      if (charge) {
        await leaseChargesControllerChangePrice(leaseId, charge.id, {
          monthlyAmount: Number(values.amount),
        });
        return;
      }
      if (recurring) {
        await leaseChargesControllerCreate(leaseId, {
          name: values.name.trim(),
          monthlyAmount: Number(values.amount),
          startDate: values.date,
          note: values.note?.trim(),
        });
        return;
      }
      return leaseChargesControllerIncidental(leaseId, {
        requestId: requestId.current,
        name: values.name.trim(),
        amount: Number(values.amount),
        date: values.date,
        note: values.note?.trim(),
      });
    },
    onSuccess: async (result) => {
      Toast.show({
        icon: 'success',
        content: charge
          ? '后续月费已调整'
          : recurring
            ? '已保存开通日期'
            : '已生成账单',
      });
      onClose();
      const statementId = result?.data.statementId;
      if (canCollect && statementId)
        void navigate(`/leases/${leaseId}/collect?statementId=${statementId}`);
      await client.invalidateQueries();
    },
    onError: (error) => {
      Toast.show({ icon: 'fail', content: getErrorMessage(error) });
    },
  });
  return (
    <ResponsivePopup
      {...transition}
      formLayout
      label={
        charge ? '调整后续月费' : recurring ? '开通合同外月费' : '新增临时费用'
      }
      onClose={!mutation.isPending ? onClose : undefined}
    >
      {recurring && (
        <p className="text-muted text-ui-secondary leading-ui-body [margin:-4px_0_var(--space-16)]">
          {charge
            ? '仅调整未出账月份，已有账单保持原金额。'
            : '从开通日计费，首个租赁月按剩余天数折算，之后按月收取。'}
        </p>
      )}
      <SheetForm
        initialValues={{
          name: charge?.name ?? (recurring ? '网费' : ''),
          amount: charge ? String(charge.monthlyAmount) : '',
          date:
            recurring && startDate.slice(0, 10) > today()
              ? startDate.slice(0, 10)
              : today(),
        }}
        onFinish={(values: ChargeFormValues) => mutation.mutate(values)}
        submitAction={
          <Button
            size="small"
            color="primary"
            fill={openingService ? 'none' : 'solid'}
            type="submit"
            loading={mutation.isPending}
            disabled={mutation.isPending}
          >
            {!openingService && <CheckOutline aria-hidden="true" />}
            {charge
              ? '保存后续月费'
              : openingService
                ? '确认'
                : '确认并生成账单'}
          </Button>
        }
      >
        <Form.Item
          name="name"
          label="费用名称"
          rules={[{ required: true, whitespace: true }]}
        >
          <Input
            className="field-input"
            maxLength={50}
            readOnly={Boolean(charge)}
          />
        </Form.Item>
        <Form.Item
          name="amount"
          label={recurring ? '每月金额（元）' : '金额（元）'}
          rules={[amountRule(0.01), { required: true }]}
        >
          <Input className="field-input" inputMode="decimal" />
        </Form.Item>
        {!charge && (
          <>
            <Form.Item
              name="date"
              label={recurring ? '开通日期' : '发生日期'}
              rules={[{ required: true }]}
            >
              <DateField
                minDate={startDate.slice(0, 10)}
                maxDate={recurring ? endDate : today()}
              />
            </Form.Item>
            <Form.Item name="note" label="说明">
              <TextArea
                rows={3}
                showCount
                className="field-textarea"
                maxLength={500}
              />
            </Form.Item>
          </>
        )}
      </SheetForm>
    </ResponsivePopup>
  );
}
