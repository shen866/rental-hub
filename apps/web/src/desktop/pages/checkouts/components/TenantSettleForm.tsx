import { Button, Form } from 'antd';
import dayjs from 'dayjs';
import type { SettleCheckoutDto } from '@rental-hub/api-client';
import TenantSettlementFields from './TenantSettlementFields';
import { toSettlementDto, type SettleFormValues } from './tenant-settlement';

interface TenantSettleFormProps {
  leaseStartDate: string;
  terminateDate: string | null | undefined;
  confirmLoading: boolean;
  onSubmit: (dto: SettleCheckoutDto) => void;
}

/** 现场验收并结清全部款项后才允许完成退租。 */
export default function TenantSettleForm({
  leaseStartDate,
  terminateDate,
  confirmLoading,
  onSubmit,
}: TenantSettleFormProps) {
  const [form] = Form.useForm<SettleFormValues>();

  return (
    <Form<SettleFormValues>
      form={form}
      layout="vertical"
      preserve={false}
      onFinish={(values) => onSubmit(toSettlementDto(values))}
    >
      <TenantSettlementFields
        leaseStartDate={leaseStartDate}
        terminateDate={terminateDate ? dayjs(terminateDate) : dayjs()}
      />
      <Form.Item style={{ marginBottom: 0 }}>
        <Button type="primary" htmlType="submit" loading={confirmLoading}>
          现场结清并完成退租
        </Button>
      </Form.Item>
    </Form>
  );
}
