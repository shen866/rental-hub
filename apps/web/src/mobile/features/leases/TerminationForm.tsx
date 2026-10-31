import { Form, Input, Selector, Toast } from 'antd-mobile';
import { useNavigate } from 'react-router-dom';
import {
  useLeasesControllerTerminate,
  type LeaseDetailResponseDto,
  type TerminateLeaseDto,
  type TerminateLeaseResultDto,
} from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import { useRentalData } from '../../data/RentalDataContext';
import { errorMessage } from '../../lib/format';
import { required, selectorValueProps } from '../../lib/validation';
import TerminationSettlementFields from './TerminationSettlementFields';
import { toSettlementDto, type SettlementDraft } from './settlement-form';

const today = () => new Date().toISOString().slice(0, 10);

function createInitialDraft() {
  return {
    terminateDate: today(),
    terminationReason: '',
    rentSettlementMode: 'MONTHLY',
    dailyRent: null,
    dailyRentStartDate: '',
    initiateOnly: 'SETTLE',
    inspectionNote: '',
    damageDeduction: null,
    finalWaterReading: null,
    finalPowerReading: null,
    paymentAmount: null,
    paymentMethod: 'BANK_TRANSFER',
    refundMethod: 'BANK_TRANSFER',
  } satisfies SettlementDraft & {
    terminateDate: string;
    terminationReason: string;
    initiateOnly: string;
  };
}

type TerminationDraft = ReturnType<typeof createInitialDraft>;

function toTerminateLeaseDto(draft: TerminationDraft): TerminateLeaseDto {
  const initiateOnly = draft.initiateOnly === 'INITIATE';
  return {
    terminateDate: draft.terminateDate,
    terminationReason: (draft.terminationReason ||
      undefined) as TerminateLeaseDto['terminationReason'],
    initiateOnly,
    ...(initiateOnly
      ? {}
      : { ...toSettlementDto(draft), refundMethod: 'BANK_TRANSFER' }),
  };
}

export default function TerminationForm({
  lease,
  open,
  onClose,
  onSettled,
}: {
  lease: LeaseDetailResponseDto;
  open: boolean;
  onClose: () => void;
  onSettled: (result: TerminateLeaseResultDto) => void;
}) {
  const navigate = useNavigate();
  const { refresh } = useRentalData();
  const [form] = Form.useForm<TerminationDraft>();
  const terminateDate = Form.useWatch('terminateDate', form);
  const initiateOnly = Form.useWatch('initiateOnly', form);
  const terminate = useLeasesControllerTerminate({
    mutation: {
      async onSuccess(response, variables) {
        await refresh();
        if (variables.data.initiateOnly) {
          if (!response.data) {
            Toast.show('退租接口未返回验收单');
            return;
          }
          Toast.show('退租已发起，验收单已创建');
          form.resetFields();
          onClose();
          void navigate(`/checkouts/${response.data.checkoutId}`);
          return;
        }
        if (!response.data) {
          Toast.show('退租接口未返回结算结果');
          return;
        }
        Toast.show('退租结算已完成');
        onSettled(response.data);
        form.resetFields();
        onClose();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });

  const isEarly = Boolean(
    lease.endDate && terminateDate < lease.endDate.slice(0, 10),
  );
  const oneStep = initiateOnly !== 'INITIATE';

  return (
    <FormSheet
      open={open}
      form={form}
      title="发起退租"
      subtitle={`${lease.room.apartment.name} · ${lease.room.roomNo}`}
      submitText={oneStep ? '验收并完成结算' : '创建退租验收单'}
      loading={terminate.isPending}
      onClose={onClose}
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={createInitialDraft()}
        onFinish={(draft: TerminationDraft) =>
          terminate.mutate({ id: lease.id, data: toTerminateLeaseDto(draft) })
        }
      >
        <Form.Item
          name="terminateDate"
          label="退租日期"
          rules={[required('请选择退租日期')]}
        >
          <Input type="date" />
        </Form.Item>
        <Form.Item
          name="terminationReason"
          label="退租发起方式"
          required={isEarly}
          rules={isEarly ? [required('提前退租请选择退租发起方式')] : []}
          {...selectorValueProps}
        >
          <Selector
            className="soft-selector"
            options={[
              { value: 'TENANT', label: '租客单方' },
              { value: 'LANDLORD', label: '房东单方' },
              { value: 'MUTUAL', label: '双方协商' },
            ]}
          />
        </Form.Item>
        <Form.Item
          name="initiateOnly"
          label="办理方式"
          rules={[required('请选择办理方式')]}
          {...selectorValueProps}
        >
          <Selector
            className="soft-selector"
            options={[
              { value: 'INITIATE', label: '两阶段：稍后验收结算' },
              { value: 'SETTLE', label: '一步完成验收结算' },
            ]}
          />
        </Form.Item>
        {oneStep && <TerminationSettlementFields />}
      </Form>
    </FormSheet>
  );
}
