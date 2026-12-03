import { CheckOutline, LeftOutline, RightOutline } from 'antd-mobile-icons';
import dayjs from 'dayjs';
import { useState } from 'react';
import { Input, Button, Form, Popup, Toast } from 'antd-mobile';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  formatRoomLayout,
  leaseTransferControllerTransfer,
  useRoomsControllerList,
} from '@rental-hub/api-client';
import type {
  LeaseDetailResponseDto,
  TransferLeaseDto,
} from '@rental-hub/api-client';
import SheetFormLayout from '../../components/SheetFormLayout';
import SheetForm from '../../components/SheetForm';
import DateField from '../../components/DateField';
import EntityPicker from '../../components/EntityPicker';
import CheckoutSettlementFields from '../checkouts/CheckoutSettlementFields';
import {
  createCheckoutSettlementInitialValues,
  toCheckoutSettlementDto,
  type CheckoutSettlementFormValues,
} from '../checkouts/checkout-settlement';
import { getErrorMessage, today } from '../../lib/format';
import LeaseFeeFields from './LeaseFeeFields';
import {
  validateLeaseFees,
  toLeaseFeeInputs,
  toLeaseFeeFormValues,
  type LeaseFeeFormValue,
} from './lease-fees';
import { isRentalPeriodEnd, nextRentalPeriodEnd } from './rental-period';
import fieldStyles from '../../styles/fields.module.css';
import popupStyles from '../../styles/popup.module.css';
import workflowStyles from '../../styles/workflow.module.css';

interface TransferForm extends CheckoutSettlementFormValues {
  targetRoomId: string[];
  newEndDate: string;
  terminateDate: string;
  transferFeeAmount?: string;
  rentAmount: string;
  fees?: LeaseFeeFormValue[];
  finalWaterReading?: string;
  finalPowerReading?: string;
  inspectionNote?: string;
}

/** 同租客换房：结算原房间并创建衔接租约。 */
export default function LeaseTransferPopup({
  lease,
  visible,
  onClose,
}: {
  lease: LeaseDetailResponseDto;
  visible: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [form] = Form.useForm<TransferForm>();
  const transferDate = Form.useWatch('terminateDate', form);
  const newEndDate = Form.useWatch('newEndDate', form);
  const [step, setStep] = useState<0 | 1>(0);
  const rooms = useRoomsControllerList(
    {
      status: 'VACANT',
      pageSize: 100,
      availableFrom: dayjs(transferDate || today())
        .add(1, 'day')
        .format('YYYY-MM-DD'),
      availableTo: newEndDate || undefined,
    },
    { query: { enabled: visible } },
  );
  const mutation = useMutation({
    mutationFn: (data: TransferLeaseDto) =>
      leaseTransferControllerTransfer(lease.id, data),
    onSuccess: async ({ data }) => {
      Toast.show({ icon: 'success', content: '换房完成' });
      onClose();
      await queryClient.invalidateQueries();
      void navigate(`/leases/${data.renewal.leaseId}`, { replace: true });
    },
    onError: (error) => {
      Toast.show({ icon: 'fail', content: getErrorMessage(error) });
    },
  });
  const options = (rooms.data?.data.items ?? [])
    .filter((room) => room.id !== lease.roomId)
    .map((room) => ({
      label: `${room.apartment?.name ?? ''} ${room.roomNo} · ${formatRoomLayout(room)}`,
      value: room.id,
    }));
  const continueToSettlement = async () => {
    const rentMode = (
      form.getFieldValue('rentSettlementMode') as
        CheckoutSettlementFormValues['rentSettlementMode'] | undefined
    )?.[0];
    try {
      await form.validateFields([
        'terminateDate',
        'targetRoomId',
        'newEndDate',
        'rentAmount',
        'transferFeeAmount',
        'rentSettlementMode',
        ...(rentMode === 'DAILY' ? ['dailyRent'] : []),
      ]);
      setStep(1);
    } catch {
      return;
    }
  };
  /** 补收时把新房与结算条件交给收款页，一次提交换房事务。 */
  function submit(values: TransferForm) {
    const data = {
      ...toCheckoutSettlementDto(values),
      targetRoomId: values.targetRoomId[0],
      newEndDate: values.newEndDate,
      terminateDate: values.terminateDate,
      transferFeeAmount: values.transferFeeAmount?.trim()
        ? Number(values.transferFeeAmount)
        : undefined,
      rentCycle: lease.rentCycle,
      rentAmount: Number(values.rentAmount),
      fees: toLeaseFeeInputs(values.fees),
      paymentDay: lease.paymentDay,
      waterUnitPrice: lease.waterUnitPrice,
      powerUnitPrice: lease.powerUnitPrice,
      roomDepositAmount: lease.depositAmount,
    };
    if (values.settlementDirection?.[0] === 'COLLECT') {
      void navigate(`/leases/${lease.id}/collect?purpose=transfer`, {
        state: { leaseId: lease.id, kind: 'transfer', data },
      });
      return;
    }
    mutation.mutate(data);
  }
  return (
    <Popup
      visible={visible}
      onMaskClick={onClose}
      onClose={onClose}
      bodyClassName={`${popupStyles.bottomSheetBody}`}
      destroyOnClose
    >
      <SheetFormLayout title="同租客换房" onClose={onClose}>
        <p className={popupStyles.popupSubtitle}>
          将结算当前房间，并在目标空房创建新租约。
        </p>
        <div
          className={workflowStyles.workflowStepIndicator}
          aria-label="换房步骤"
        >
          <span
            className={`${workflowStyles.workflowStep}${step === 0 ? ` ${workflowStyles.isCurrent}` : ` ${workflowStyles.isComplete}`}`}
          >
            <span>1</span>新房与验收
          </span>
          <span
            className={`${workflowStyles.workflowStep}${step === 1 ? ` ${workflowStyles.isCurrent}` : ''}`}
          >
            <span>2</span>收付与确认
          </span>
        </div>
        <SheetForm
          form={form}
          initialValues={{
            ...createCheckoutSettlementInitialValues(),
            terminateDate: nextRentalPeriodEnd(lease.startDate, today()),
            newEndDate: lease.endDate ?? '',
            rentAmount: String(lease.rentAmount),
            fees: toLeaseFeeFormValues(lease.fees),
          }}
          onFinish={submit}
          submitAction={
            <Button
              size="small"
              color="primary"
              loading={mutation.isPending}
              disabled={mutation.isPending}
              onClick={() =>
                step === 0 ? void continueToSettlement() : form.submit()
              }
            >
              <span aria-hidden="true">
                {step === 0 ? <RightOutline /> : <CheckOutline />}
              </span>
              {step === 0 ? '下一步：结算方式' : '确认换房并结算'}
            </Button>
          }
          footer={
            step === 1 && (
              <Button
                size="small"
                fill="outline"
                disabled={mutation.isPending}
                onClick={() => setStep(0)}
              >
                <LeftOutline aria-hidden="true" />
                上一步
              </Button>
            )
          }
        >
          <div hidden={step !== 0}>
            <Form.Item
              name="targetRoomId"
              label="目标房间"
              rules={[{ required: true, message: '请选择空置房间' }]}
            >
              <EntityPicker
                title="选择空置房间"
                options={options}
                loading={rooms.isLoading}
                error={rooms.error}
                onRetry={() => void rooms.refetch()}
              />
            </Form.Item>
            <Form.Item
              name="terminateDate"
              label="原房退租日（周期结束日）"
              rules={[{ required: true }]}
            >
              <DateField
                minDate={lease.startDate.slice(0, 10)}
                filter={{
                  day: (value, { date }) =>
                    isRentalPeriodEnd(
                      lease.startDate,
                      dayjs(date).date(value).format('YYYY-MM-DD'),
                    ),
                }}
              />
            </Form.Item>
            <Form.Item
              name="newEndDate"
              label="新租约结束日"
              rules={[{ required: true }]}
            >
              <DateField />
            </Form.Item>
            <Form.Item
              name="transferFeeAmount"
              label="协商换房费（元）"
              extra="计入原房结算，无费用可留空。"
              rules={[
                {
                  pattern: /^\d+(\.\d{1,2})?$/,
                  message: '请输入非负金额，最多两位小数',
                },
              ]}
            >
              <Input
                className={fieldStyles.fieldInput}
                type="number"
                inputMode="decimal"
                min={0}
                step={0.01}
              />
            </Form.Item>
            <Form.Item
              name="rentAmount"
              label="新租约每期租金"
              rules={[{ required: true, message: '请输入新租约租金' }]}
            >
              <Input
                className={fieldStyles.fieldInput}
                type="number"
                inputMode="decimal"
              />
            </Form.Item>
            <CheckoutSettlementFields
              step={0}
              allowDaily={false}
              leaseId={lease.id}
            />
          </div>
          <CheckoutSettlementFields
            step={1}
            allowDaily={false}
            leaseId={lease.id}
          />
          <Form.Item
            name="fees"
            label="合同内附加费（选填）"
            rules={[{ validator: validateLeaseFees }]}
            validateTrigger="onBlur"
          >
            <LeaseFeeFields />
          </Form.Item>
        </SheetForm>
      </SheetFormLayout>
    </Popup>
  );
}
