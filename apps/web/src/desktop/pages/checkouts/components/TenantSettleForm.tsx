import { Button, Form } from 'antd';
import dayjs from 'dayjs';
import type {
  SettleCheckoutDto,
  CheckoutInspectionDto,
} from '@rental-hub/api-client';
import TenantSettlementFields from './TenantSettlementFields';
import { toSettlementDto, type SettleFormValues } from './tenant-settlement';

interface TenantSettleFormProps {
  leaseStartDate: string;
  terminateDate: string | null | undefined;
  canSettle: boolean;
  confirmLoading: boolean;
  inspection?: CheckoutInspectionDto;
  saving: boolean;
  onSaveInspection: (dto: CheckoutInspectionDto) => void;
  onSubmit: (dto: SettleCheckoutDto) => void;
}

/** 现场验收并结清全部款项后才允许完成退租。 */
export default function TenantSettleForm({
  leaseStartDate,
  terminateDate,
  canSettle,
  confirmLoading,
  inspection,
  saving,
  onSaveInspection,
  onSubmit,
}: TenantSettleFormProps) {
  const [form] = Form.useForm<SettleFormValues>();

  return (
    <Form<SettleFormValues>
      form={form}
      initialValues={inspection}
      layout="vertical"
      preserve={false}
      onFinish={(values) => {
        if (canSettle) onSubmit(toSettlementDto(values));
      }}
    >
      <TenantSettlementFields
        leaseStartDate={leaseStartDate}
        terminateDate={terminateDate ? dayjs(terminateDate) : dayjs()}
      />
      <Form.Item style={{ marginBottom: 0 }}>
        <Button
          loading={saving}
          onClick={() => {
            void form
              .validateFields([
                'inspectionNote',
                'finalWaterReading',
                'finalPowerReading',
                'damageDeduction',
              ])
              .then((values) => onSaveInspection(values))
              .catch(() => undefined);
          }}
        >
          保存验收
        </Button>
        <Button
          type="primary"
          disabled={!canSettle}
          htmlType="submit"
          loading={confirmLoading}
        >
          确认结算并完成退租
        </Button>
      </Form.Item>
    </Form>
  );
}
