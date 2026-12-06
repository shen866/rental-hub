import Form from '../../../../components/Form';
import type { PopupTransition } from '../../../../hooks/usePopupTarget';
import CompactTaskOverlay from '../../../../components/CompactTaskOverlay';
import FullPageTaskLayout from '../../../../components/FullPageTaskLayout';
import { CheckOutline } from 'antd-mobile-icons';
import { TextArea, Input, Toast } from 'antd-mobile';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  leaseChargesControllerChangePrice,
  type LeaseCharge,
  leaseChargesControllerCreate,
} from '@rental-hub/api-client';
import { amountRule } from '../../../../lib/amount-rule';
import DateField from '../../../../components/DateField';
import { getErrorMessage, today } from '../../../../lib/format';

type ChargeFormValues = {
  name: string;
  amount: string;
  date: string;
  note?: string;
};

/** 开通合同外月费或调整后续月费。 */
export default function LeaseChargeForm({
  leaseId,
  startDate,
  endDate,
  charge,
  transition,
  onClose,
}: {
  leaseId: string;
  startDate: string;
  endDate?: string;
  charge?: LeaseCharge;
  transition: PopupTransition;
  onClose: () => void;
}) {
  const Container = charge ? CompactTaskOverlay : FullPageTaskLayout;
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: async (values: ChargeFormValues) => {
      if (charge) {
        await leaseChargesControllerChangePrice(leaseId, charge.id, {
          monthlyAmount: Number(values.amount),
        });
        return;
      }
      await leaseChargesControllerCreate(leaseId, {
        name: values.name.trim(),
        monthlyAmount: Number(values.amount),
        startDate: values.date,
        note: values.note?.trim(),
      });
    },
    onSuccess: async () => {
      Toast.show({
        icon: 'success',
        content: charge ? '后续月费已调整' : '已保存开通日期',
      });
      onClose();
      await client.invalidateQueries();
    },
    onError: (error) => {
      Toast.show({ icon: 'fail', content: getErrorMessage(error) });
    },
  });
  return (
    <Container
      {...transition}
      {...(charge && { formLayout: true })}
      label={charge ? '调整后续月费' : '开通合同外月费'}
      onClose={!mutation.isPending ? onClose : undefined}
    >
      <p className="supporting-text form-hint">
        {charge
          ? '仅调整未出账月份，已有账单保持原金额。'
          : '从开通后的第一个完整账期随租约出账，账期首日开通则计入当期。零头费用请通过「临时收费」手动收取。'}
      </p>
      <Form
        initialValues={{
          name: charge?.name ?? '网费',
          amount: charge ? String(charge.monthlyAmount) : '',
          date:
            startDate.slice(0, 10) > today() ? startDate.slice(0, 10) : today(),
        }}
        onFinish={(values: ChargeFormValues) => mutation.mutate(values)}
        footer={
          <Form.Submit
            size={charge ? 'small' : 'large'}
            block={!charge}
            color="primary"

            loading={mutation.isPending}
            disabled={mutation.isPending}
          >
            {charge && <CheckOutline aria-hidden="true" />}
            {charge ? '保存后续月费' : '确认'}
          </Form.Submit>
        }
      >
        <div className="form-field-pair">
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
            label="每月金额（元）"
            rules={[amountRule(0.01), { required: true }]}
          >
            <Input className="field-input" inputMode="decimal" />
          </Form.Item>
        </div>
        {!charge && (
          <>
            <Form.Item
              name="date"
              label="开通日期"
              rules={[{ required: true }]}
            >
              <DateField minDate={startDate.slice(0, 10)} maxDate={endDate} />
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
      </Form>
    </Container>
  );
}
