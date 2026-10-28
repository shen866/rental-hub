import { Form, Input, Selector, Toast } from 'antd-mobile';
import { useNavigate } from 'react-router-dom';
import {
  useLeasesControllerTerminate,
  type LeaseDetailResponseDto,
  type TerminateLeaseDto,
  type TerminateLeaseResultDto,
} from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import NumberInput from '../../components/NumberInput';
import { useRentalData } from '../../data/RentalDataContext';
import { errorMessage } from '../../lib/format';
import {
  nonNegativeNumber,
  positiveNumber,
  required,
  selectorValueProps,
} from '../../lib/validation';

const today = () => new Date().toISOString().slice(0, 10);

function createInitialDraft() {
  return {
    terminateDate: today(),
    terminationReason: '',
    rentSettlementMode: 'MONTHLY' as TerminateLeaseDto['rentSettlementMode'],
    dailyRent: null as number | null,
    dailyRentStartDate: '',
    initiateOnly: 'SETTLE',
    inspectionNote: '',
    damageDeduction: null as number | null,
    finalWaterReading: null as number | null,
    finalPowerReading: null as number | null,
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
      : {
          rentSettlementMode: draft.rentSettlementMode,
          dailyRent:
            draft.rentSettlementMode === 'DAILY'
              ? (draft.dailyRent ?? undefined)
              : undefined,
          dailyRentStartDate:
            draft.rentSettlementMode === 'DAILY'
              ? draft.dailyRentStartDate || undefined
              : undefined,
          inspectionNote: draft.inspectionNote.trim() || undefined,
          damageDeduction: draft.damageDeduction ?? undefined,
          finalWaterReading: draft.finalWaterReading ?? undefined,
          finalPowerReading: draft.finalPowerReading ?? undefined,
          refundMethod: 'BANK_TRANSFER',
        }),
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
  const rentSettlementMode = Form.useWatch('rentSettlementMode', form);
  const terminate = useLeasesControllerTerminate({
    mutation: {
      async onSuccess(response, variables) {
        await refresh();
        if (variables.data.initiateOnly) {
          Toast.show('退租已发起，验收单已创建');
          form.resetFields();
          onClose();
          void navigate('/checkouts');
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
        {oneStep && (
          <>
            <Form.Item
              name="rentSettlementMode"
              label="租金结算方式"
              rules={[required('请选择租金结算方式')]}
              {...selectorValueProps}
            >
              <Selector
                className="soft-selector"
                options={[
                  { value: 'MONTHLY', label: '完整月租' },
                  { value: 'DAILY', label: '独立日租' },
                ]}
              />
            </Form.Item>
            {rentSettlementMode === 'DAILY' && (
              <div className="form-two">
                <Form.Item
                  name="dailyRent"
                  label="独立日租金"
                  rules={[
                    required('请输入独立日租金'),
                    positiveNumber('日租金须大于 0'),
                  ]}
                >
                  <NumberInput ariaLabel="独立日租金" />
                </Form.Item>
                <Form.Item name="dailyRentStartDate" label="转日租起始日">
                  <Input type="date" />
                </Form.Item>
              </div>
            )}
            <Form.Item
              name="damageDeduction"
              label="定损扣款"
              rules={[nonNegativeNumber('定损扣款不能小于 0')]}
            >
              <NumberInput ariaLabel="定损扣款" />
            </Form.Item>
            <div className="form-two">
              <Form.Item
                name="finalWaterReading"
                label="终表水表读数"
                rules={[nonNegativeNumber('读数不能小于 0')]}
              >
                <NumberInput ariaLabel="终表水表读数" />
              </Form.Item>
              <Form.Item
                name="finalPowerReading"
                label="终表电表读数"
                rules={[nonNegativeNumber('读数不能小于 0')]}
              >
                <NumberInput ariaLabel="终表电表读数" />
              </Form.Item>
            </div>
            <Form.Item name="inspectionNote" label="验收说明">
              <Input maxLength={500} placeholder="选填" />
            </Form.Item>
          </>
        )}
      </Form>
    </FormSheet>
  );
}
