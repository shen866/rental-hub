import { Button, Form, Input, Popup, Selector, Toast } from 'antd-mobile';
import { useEffect, useState } from 'react';
import {
  useMasterLeasesControllerRenew,
  type EscalationStepDto,
  type MasterLease,
  type RenewMasterLeaseDto,
} from '@rental-hub/api-client';
import DateField from '../../components/DateField';
import { getErrorMessage } from '../../lib/format';
import MasterLeaseEscalationFields from './MasterLeaseEscalationFields';

const rentCycleOptions = [
  { label: '月付', value: 'MONTHLY' },
  { label: '季付', value: 'QUARTERLY' },
  { label: '年付', value: 'YEARLY' },
];
const utilityBillingOptions = [
  { label: '按总表读数', value: 'METERED' },
  { label: '按房东账单', value: 'LANDLORD_BILL' },
];

/** 移动端续租表单：提交完整接替合同条款和递增档位。 */
export default function MasterLeaseRenewPopup({
  lease,
  visible,
  onClose,
  onSuccess,
}: {
  lease: MasterLease;
  visible: boolean;
  onClose: () => void;
  onSuccess: () => Promise<void>;
}) {
  const [escalations, setEscalations] = useState<EscalationStepDto[]>([]);
  useEffect(() => {
    if (visible) setEscalations(lease.escalations ?? []);
  }, [lease, visible]);
  const renew = useMasterLeasesControllerRenew({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '续租成功，已生成接替合同' });
        onClose();
        await onSuccess();
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const submit = (values: {
    rentAmount: string;
    endDate: string;
    rentCycle: string[];
    paymentDay?: string;
    depositAmount?: string;
    utilityBillingMode: string[];
    waterUnitPrice?: string;
    powerUnitPrice?: string;
  }) => {
    const billingMode = values.utilityBillingMode[0] ?? 'METERED';
    if (
      billingMode === 'METERED' &&
      (!Number(values.waterUnitPrice) || !Number(values.powerUnitPrice))
    ) {
      Toast.show({ icon: 'fail', content: '按总表读数时必须填写水价和电价' });
      return;
    }
    const data: RenewMasterLeaseDto = {
      rentAmount: Number(values.rentAmount),
      endDate: values.endDate,
      rentCycle: values.rentCycle[0] as NonNullable<
        RenewMasterLeaseDto['rentCycle']
      >,
      utilityBillingMode: billingMode as NonNullable<
        RenewMasterLeaseDto['utilityBillingMode']
      >,
      escalations,
      ...(values.paymentDay ? { paymentDay: Number(values.paymentDay) } : {}),
      ...(values.depositAmount !== undefined
        ? { depositAmount: Number(values.depositAmount) }
        : {}),
      ...(values.waterUnitPrice
        ? { waterUnitPrice: Number(values.waterUnitPrice) }
        : {}),
      ...(values.powerUnitPrice
        ? { powerUnitPrice: Number(values.powerUnitPrice) }
        : {}),
    };
    renew.mutate({ id: lease.id, data });
  };

  return (
    <Popup
      visible={visible}
      onClose={onClose}
      onMaskClick={onClose}
      bodyClassName="bottom-sheet-body"
      showCloseButton
      destroyOnClose
    >
      <div className="form-popup">
        <h2 className="popup-title">续租拿房合同</h2>
        <p className="popup-subtitle">
          新合同从原合同结束次日起衔接；押金默认沿用，递增档位按新合同填写。
        </p>
        <Form
          key={lease.id}
          initialValues={{
            rentAmount: String(lease.rentAmount),
            rentCycle: [lease.rentCycle],
            paymentDay: String(lease.paymentDay),
            depositAmount: String(lease.depositAmount),
            utilityBillingMode: [lease.utilityBillingMode ?? 'METERED'],
            waterUnitPrice: String(lease.waterUnitPrice ?? ''),
            powerUnitPrice: String(lease.powerUnitPrice ?? ''),
          }}
          onFinish={submit}
          footer={
            <Button
              block
              color="primary"
              type="submit"
              loading={renew.isPending}
              disabled={renew.isPending}
            >
              确认续租
            </Button>
          }
        >
          <Form.Item
            name="endDate"
            label="新合同结束日期"
            rules={[{ required: true }]}
          >
            <DateField />
          </Form.Item>
          <Form.Item
            name="rentAmount"
            label="新周期租金"
            rules={[{ required: true }]}
          >
            <Input type="number" inputMode="decimal" min={1} />
          </Form.Item>
          <Form.Item name="rentCycle" label="新合同账期">
            <Selector
              className="mobile-selector"
              columns={3}
              options={rentCycleOptions}
            />
          </Form.Item>
          <Form.Item name="paymentDay" label="每月付款日（1–31）">
            <Input type="number" inputMode="numeric" min={1} max={31} />
          </Form.Item>
          <Form.Item name="depositAmount" label="新合同付房东押金">
            <Input type="number" inputMode="decimal" min={0} />
          </Form.Item>
          <Form.Item name="utilityBillingMode" label="水电结算方式">
            <Selector
              className="mobile-selector"
              columns={2}
              options={utilityBillingOptions}
            />
          </Form.Item>
          <Form.Item name="waterUnitPrice" label="总表水价（元/吨）">
            <Input type="number" inputMode="decimal" min={0.01} />
          </Form.Item>
          <Form.Item name="powerUnitPrice" label="总表电价（元/度）">
            <Input type="number" inputMode="decimal" min={0.01} />
          </Form.Item>
          <MasterLeaseEscalationFields
            value={escalations}
            onChange={setEscalations}
          />
        </Form>
      </div>
    </Popup>
  );
}
