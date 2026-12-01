import { useState } from 'react';
import { Alert, App, Button, DatePicker, Form, Modal, Select } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import {
  useLeasesControllerScheduleCheckout,
  type LeaseCheckoutPlanDto,
  type LeaseDetailResponseDto,
} from '@rental-hub/api-client';
import { useErrorMessage } from '../../lib/http';
import {
  leaseLiabilityEndDate,
  TERMINATION_REASON_OPTIONS,
  terminationLiabilityDescription,
} from '../checkouts/checkout';

type PlanForm = Omit<LeaseCheckoutPlanDto, 'terminateDate'> & {
  terminateDate: Dayjs;
};

/** 记录约定退租日和发起方式，供现场结算使用。 */
export default function TerminateLeaseButton({
  lease,
  onSuccess,
}: {
  lease: LeaseDetailResponseDto;
  onSuccess: () => void;
}) {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm<PlanForm>();
  const date = Form.useWatch('terminateDate', form);
  const reason = Form.useWatch('terminationReason', form);
  const liabilityEnd = leaseLiabilityEndDate(lease);
  const early = Boolean(
    liabilityEnd && (date ?? dayjs()).isBefore(dayjs(liabilityEnd), 'day'),
  );
  const mutation = useLeasesControllerScheduleCheckout({
    mutation: {
      onSuccess: () => {
        setOpen(false);
        message.success('退租已发起');
        onSuccess();
      },
      onError: showError,
    },
  });

  return (
    <>
      <Button onClick={() => setOpen(true)}>发起退租</Button>
      <Modal
        title="发起退租"
        open={open}
        onCancel={() => setOpen(false)}
        onOk={() => form.submit()}
        confirmLoading={mutation.isPending}
        destroyOnHidden
        okText="确认发起退租"
      >
        <p>登记约定退租日，届时在租约详情办理验收和结算。期间正常出账。</p>
        {early && (
          <Alert
            type="warning"
            showIcon
            message="提前退租责任"
            description={terminationLiabilityDescription(
              early,
              reason ?? undefined,
              lease.depositAmount,
            )}
            style={{ marginBottom: 16 }}
          />
        )}
        <Form<PlanForm>
          form={form}
          layout="vertical"
          preserve={false}
          initialValues={{
            terminateDate: dayjs(),
            terminationReason: 'MUTUAL',
          }}
          onFinish={({ terminateDate, terminationReason }) =>
            mutation.mutate({
              id: lease.id,
              data: {
                terminateDate: terminateDate.format('YYYY-MM-DD'),
                terminationReason,
              },
            })
          }
        >
          <Form.Item
            name="terminateDate"
            label="约定退租日"
            rules={[{ required: true }]}
          >
            <DatePicker style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="terminationReason"
            label="退租发起方式"
            rules={[{ required: early, message: '提前退租请选择退租发起方式' }]}
          >
            <Select options={TERMINATION_REASON_OPTIONS} />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
