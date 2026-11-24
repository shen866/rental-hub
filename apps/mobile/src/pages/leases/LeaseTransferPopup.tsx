import { CheckOutline, LeftOutline, RightOutline } from 'antd-mobile-icons';
import ActionButton from '../../components/ActionButton';
import LeaseFeeFields from '../../components/LeaseFeeFields';
import {
  toLeaseFeeInputs,
  toLeaseFeeFormValues,
  type LeaseFeeFormValue,
} from '../../lib/lease-fees';
import {
  isRentalPeriodEnd,
  nextRentalPeriodEnd,
} from '../../lib/rental-period';
import dayjs from 'dayjs';
import { useState } from 'react';
import { Form, Popup, Toast } from 'antd-mobile';
import { Input } from '../../components/FieldControls';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  formatRoomLayout,
  leaseTransferControllerTransfer,
  useRoomsControllerList,
} from '@rental-hub/api-client';
import type { LeaseDetailResponseDto } from '@rental-hub/api-client';
import DateField from '../../components/DateField';
import EntityPicker from '../../components/EntityPicker';
import CheckoutSettlementFields from '../../components/CheckoutSettlementFields';
import {
  createCheckoutSettlementInitialValues,
  toCheckoutSettlementDto,
  type CheckoutSettlementFormValues,
} from '../../lib/checkout-settlement';
import { getErrorMessage, today } from '../../lib/format';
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
    mutationFn: (values: TransferForm) => {
      return leaseTransferControllerTransfer(lease.id, {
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
      });
    },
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
  return (
    <Popup
      visible={visible}
      onMaskClick={onClose}
      onClose={onClose}
      bodyClassName={`${popupStyles.bottomSheetBody}`}
      showCloseButton
      destroyOnClose
    >
      <div className={popupStyles.formPopup}>
        <h2 className={popupStyles.popupTitle}>同租客换房</h2>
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
        <Form
          form={form}
          initialValues={{
            ...createCheckoutSettlementInitialValues(),
            terminateDate: nextRentalPeriodEnd(lease.startDate, today()),
            newEndDate: lease.endDate ?? '',
            rentAmount: String(lease.rentAmount),
            fees: toLeaseFeeFormValues(lease.fees),
          }}
          onFinish={(values: TransferForm) => void mutation.mutateAsync(values)}
          footer={
            <div className={workflowStyles.workflowFooter}>
              {step === 1 && (
                <ActionButton
                  icon={<LeftOutline />}
                  fill="outline"
                  disabled={mutation.isPending}
                  onClick={() => setStep(0)}
                >
                  上一步
                </ActionButton>
              )}
              <ActionButton
                icon={step === 0 ? <RightOutline /> : <CheckOutline />}
                block
                color="primary"
                loading={mutation.isPending}
                disabled={mutation.isPending}
                onClick={() =>
                  step === 0 ? void continueToSettlement() : form.submit()
                }
              >
                {step === 0 ? '下一步：结算方式' : '确认换房并结算'}
              </ActionButton>
            </div>
          }
        >
          <div style={{ display: step === 0 ? 'block' : 'none' }}>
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
              <Input type="number" inputMode="decimal" min={0} step={0.01} />
            </Form.Item>
            <Form.Item
              name="rentAmount"
              label="新租约每期租金"
              rules={[{ required: true, message: '请输入新租约租金' }]}
            >
              <Input type="number" inputMode="decimal" />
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
          <LeaseFeeFields />
        </Form>
      </div>
    </Popup>
  );
}
