import { CheckOutline } from 'antd-mobile-icons';
import { useRef } from 'react';
import { Input, Button, Form, Popup, Toast } from 'antd-mobile';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  leaseChargesControllerChangePrice,
  type LeaseCharge,
  leaseChargesControllerCreate,
  leaseChargesControllerIncidental,
} from '@rental-hub/api-client';
import SheetFormLayout from '../../components/SheetFormLayout';
import SheetForm from '../../components/SheetForm';
import DateField from '../../components/DateField';
import { getErrorMessage, today } from '../../lib/format';
import fieldStyles from '../../styles/fields.module.css';
import popupStyles from '../../styles/popup.module.css';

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
  recurring,
  charge,
  onClose,
}: {
  leaseId: string;
  startDate: string;
  recurring: boolean;
  charge?: LeaseCharge;
  onClose: () => void;
}) {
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
      if (recurring)
        await leaseChargesControllerCreate(leaseId, {
          name: values.name.trim(),
          monthlyAmount: Number(values.amount),
          startDate: values.date,
          note: values.note?.trim(),
        });
      else
        await leaseChargesControllerIncidental(leaseId, {
          requestId: requestId.current,
          name: values.name.trim(),
          amount: Number(values.amount),
          date: values.date,
          note: values.note?.trim(),
        });
    },
    onSuccess: async () => {
      Toast.show({
        icon: 'success',
        content: charge
          ? '后续月费已调整'
          : recurring
            ? '已开通并生成首月账单'
            : '已生成账单',
      });
      onClose();
      await client.invalidateQueries();
    },
    onError: (error) => {
      Toast.show({ icon: 'fail', content: getErrorMessage(error) });
    },
  });
  return (
    <Popup
      visible
      onClose={onClose}
      onMaskClick={mutation.isPending ? undefined : onClose}
      bodyClassName={`${popupStyles.bottomSheetBody}`}
    >
      <SheetFormLayout
        title={
          charge ? '调整后续月费' : recurring ? '开通周期服务' : '新增临时费用'
        }
        onClose={!mutation.isPending ? onClose : undefined}
      >
        {recurring && (
          <p className={popupStyles.popupSubtitle}>
            {charge
              ? '仅调整未出账月份，已有账单保持原金额。'
              : '首月按租赁月实际天数计算，后续每月随房租收取；已收不退。'}
          </p>
        )}
        <SheetForm
          initialValues={{
            name: charge?.name ?? (recurring ? '网费' : ''),
            amount: charge ? String(charge.monthlyAmount) : '',
            date: today(),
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
              className={fieldStyles.fieldInput}
              maxLength={50}
              readOnly={Boolean(charge)}
            />
          </Form.Item>
          <Form.Item
            name="amount"
            label={recurring ? '每月金额（元）' : '金额（元）'}
            rules={[{ required: true }]}
          >
            <Input
              className={fieldStyles.fieldInput}
              type="number"
              min={0.01}
              step={0.01}
              inputMode="decimal"
            />
          </Form.Item>
          {!charge && (
            <>
              <Form.Item
                name="date"
                label={recurring ? '开通日期' : '发生日期'}
                rules={[{ required: true }]}
              >
                <DateField minDate={startDate.slice(0, 10)} maxDate={today()} />
              </Form.Item>
              <Form.Item name="note" label="说明">
                <Input className={fieldStyles.fieldInput} maxLength={500} />
              </Form.Item>
            </>
          )}
        </SheetForm>
      </SheetFormLayout>
    </Popup>
  );
}
