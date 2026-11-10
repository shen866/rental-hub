import { DatePicker, Form, InputNumber, Modal, Select, Space } from 'antd';
import type { Dayjs } from 'dayjs';
import { useMasterLeasesControllerRenew } from '@rental-hub/api-client';
import type {
  EscalationStepDto,
  MasterLease,
  MasterLeaseUtilityBillingMode,
  RenewMasterLeaseDtoRentCycle,
} from '@rental-hub/api-client';
import {
  enumOptions,
  RENT_CYCLE,
  UTILITY_BILLING_MODE,
} from '../../constants/enums';
import { useMutationFeedback } from '../../hooks/useMutationFeedback';
import { EscalationFields } from './EscalationFields';

interface RenewFormValues {
  endDate: Dayjs;
  rentAmount: number;
  rentCycle?: RenewMasterLeaseDtoRentCycle;
  depositAmount?: number;
  utilityBillingMode: MasterLeaseUtilityBillingMode;
  /** METERED 时必填，LANDLORD_BILL 不提交 */
  waterUnitPrice?: number;
  powerUnitPrice?: number;
  freeRentDays?: number;
  escalations?: EscalationStepDto[];
}

/** 续租弹窗：以当前合同条款为初始值生成接替合同 */
export function RenewMasterLeaseModal({
  open,
  lease,
  onClose,
  onSaved,
}: {
  open: boolean;
  lease: MasterLease;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form] = Form.useForm<RenewFormValues>();
  const { onSuccess, onError } = useMutationFeedback();

  const renewMutation = useMasterLeasesControllerRenew({
    mutation: {
      onSuccess: onSuccess('续租成功，已生成接替合同', {
        closeModal: onClose,
        refetch: onSaved,
      }),
      onError: onError(),
    },
  });

  const onOk = async () => {
    const values = await form.validateFields();
    // 房东直缴无需单价，提交时不带单价字段
    const isMetered = values.utilityBillingMode === 'METERED';
    renewMutation.mutate({
      id: lease.id,
      data: {
        endDate: values.endDate.format('YYYY-MM-DD'),
        rentAmount: values.rentAmount,
        rentCycle: values.rentCycle,
        depositAmount: values.depositAmount,
        utilityBillingMode: values.utilityBillingMode,
        ...(isMetered
          ? {
              waterUnitPrice: values.waterUnitPrice,
              powerUnitPrice: values.powerUnitPrice,
            }
          : {}),
        freeRentDays: values.freeRentDays,
        escalations: values.escalations,
      },
    });
  };

  return (
    <Modal
      title="续租"
      open={open}
      onOk={() => void onOk()}
      confirmLoading={renewMutation.isPending}
      onCancel={onClose}
      destroyOnHidden
      width={640}
    >
      <Form
        form={form}
        layout="vertical"
        preserve={false}
        initialValues={{
          rentAmount: lease.rentAmount,
          rentCycle: lease.rentCycle,
          depositAmount: lease.depositAmount,
          utilityBillingMode: lease.utilityBillingMode ?? 'METERED',
          waterUnitPrice: lease.waterUnitPrice,
          powerUnitPrice: lease.powerUnitPrice,
          freeRentDays: lease.freeRentDays,
          escalations: lease.escalations,
        }}
      >
        <Form.Item
          name="endDate"
          label="新合同结束日期"
          rules={[{ required: true, message: '请选择结束日期' }]}
        >
          <DatePicker style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item
          name="rentAmount"
          label="整租租金"
          rules={[{ required: true, message: '请输入租金' }]}
        >
          <InputNumber min={0} precision={2} style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="rentCycle" label="账期">
          <Select allowClear options={enumOptions(RENT_CYCLE)} />
        </Form.Item>
        <Form.Item name="depositAmount" label="付房东押金">
          <InputNumber min={0} precision={2} style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item
          name="utilityBillingMode"
          label="水电结算方式"
          rules={[{ required: true, message: '请选择水电结算方式' }]}
        >
          <Select options={enumOptions(UTILITY_BILLING_MODE)} />
        </Form.Item>
        {/* 单价仅抄表结算时需要 */}
        <Form.Item noStyle shouldUpdate>
          {({ getFieldValue }) =>
            getFieldValue('utilityBillingMode') === 'METERED' && (
              <Space.Compact block>
                <Form.Item
                  name="waterUnitPrice"
                  label="水费单价"
                  style={{ width: '50%' }}
                  rules={[{ required: true, message: '请输入水费单价' }]}
                >
                  <InputNumber
                    min={0}
                    precision={2}
                    style={{ width: '100%' }}
                  />
                </Form.Item>
                <Form.Item
                  name="powerUnitPrice"
                  label="电费单价"
                  style={{ width: '50%' }}
                  rules={[{ required: true, message: '请输入电费单价' }]}
                >
                  <InputNumber
                    min={0}
                    precision={2}
                    style={{ width: '100%' }}
                  />
                </Form.Item>
              </Space.Compact>
            )
          }
        </Form.Item>
        <Form.Item
          name="freeRentDays"
          label="免租天数（仅记录展示，不参与计费）"
        >
          <InputNumber min={0} precision={0} style={{ width: '100%' }} />
        </Form.Item>
        <EscalationFields />
      </Form>
    </Modal>
  );
}
