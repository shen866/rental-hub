import { Form, Input, NoticeBar, Selector, Switch, Toast } from 'antd-mobile';
import {
  useLeaseTransferControllerTransfer,
  type LeaseDetailResponseDto,
  type TransferLeaseDto,
} from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import NumberInput from '../../components/NumberInput';
import { useRentalData } from '../../data/RentalDataContext';
import { errorMessage } from '../../lib/format';
import {
  integerRule,
  nonNegativeNumber,
  positiveNumber,
  required,
  selectorValueProps,
} from '../../lib/validation';
import TerminationSettlementFields from './TerminationSettlementFields';
import { toSettlementDto, type SettlementDraft } from './settlement-form';

type TransferDraft = SettlementDraft & {
  targetRoomId: string;
  newEndDate: string;
  terminateDate: string;
  terminationReason: string;
  rentCycle: TransferLeaseDto['rentCycle'];
  rentAmount: number | null;
  managementFee: number | null;
  paymentDay: number | null;
  waterUnitPrice: number | null;
  powerUnitPrice: number | null;
  roomDepositAmount: number | null;
  keyDepositAmount: number | null;
  autoRenew: boolean;
};

/** 以原租约条款初始化换房表单，退租日默认为今天。 */
function createInitialDraft(lease: LeaseDetailResponseDto): TransferDraft {
  return {
    targetRoomId: '',
    newEndDate: '',
    terminateDate: new Date().toISOString().slice(0, 10),
    terminationReason: '',
    rentCycle: lease.rentCycle,
    rentAmount: lease.rentAmount,
    managementFee: lease.managementFee,
    paymentDay: lease.paymentDay,
    waterUnitPrice: lease.waterUnitPrice,
    powerUnitPrice: lease.powerUnitPrice,
    roomDepositAmount: lease.depositAmount,
    keyDepositAmount: lease.keyDepositAmount,
    autoRenew: lease.autoRenew,
    rentSettlementMode: 'MONTHLY',
    dailyRent: null,
    dailyRentStartDate: '',
    inspectionNote: '',
    damageDeduction: null,
    finalWaterReading: null,
    finalPowerReading: null,
    paymentAmount: null,
    paymentMethod: 'BANK_TRANSFER',
    refundMethod: 'BANK_TRANSFER',
  };
}

/** 同租客换房：原房现场结清后，在目标房创建待首款租约。 */
export default function TransferLeaseForm({
  lease,
  open,
  onClose,
  onSaved,
}: {
  lease: LeaseDetailResponseDto;
  open: boolean;
  onClose: () => void;
  onSaved: (id?: string) => void;
}) {
  const { vacantRooms, apartments, refresh } = useRentalData();
  const [form] = Form.useForm<TransferDraft>();
  const targetRoomId = Form.useWatch('targetRoomId', form);
  const terminateDate = Form.useWatch('terminateDate', form);
  const targetRoom = vacantRooms.find((room) => room.id === targetRoomId);
  const isManagementMode =
    apartments.find((apartment) => apartment.id === targetRoom?.apartmentId)
      ?.pricingMode === 'MANAGEMENT_FEE';
  const isEarly = Boolean(
    lease.endDate && terminateDate < lease.endDate.slice(0, 10),
  );
  const transfer = useLeaseTransferControllerTransfer({
    mutation: {
      async onSuccess(response) {
        await refresh();
        Toast.show('换房成功，押金已结转至目标房');
        onSaved(response.data?.renewal.leaseId);
        onClose();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });

  const submit = (values: TransferDraft) => {
    transfer.mutate({
      id: lease.id,
      data: {
        ...toSettlementDto(values),
        targetRoomId: values.targetRoomId,
        newEndDate: values.newEndDate,
        terminateDate: values.terminateDate,
        terminationReason: (values.terminationReason ||
          undefined) as TransferLeaseDto['terminationReason'],
        rentCycle: values.rentCycle,
        rentAmount: values.rentAmount ?? undefined,
        managementFee: isManagementMode ? (values.managementFee ?? 0) : 0,
        paymentDay: values.paymentDay ?? undefined,
        waterUnitPrice: isManagementMode
          ? undefined
          : (values.waterUnitPrice ?? undefined),
        powerUnitPrice: isManagementMode
          ? undefined
          : (values.powerUnitPrice ?? undefined),
        roomDepositAmount: values.roomDepositAmount ?? undefined,
        keyDepositAmount: values.keyDepositAmount ?? undefined,
        autoRenew: values.autoRenew,
      },
    });
  };

  return (
    <FormSheet
      open={open}
      form={form}
      title="同租客换房"
      subtitle="原房现场结算 · 目标房待首款签约"
      submitText="现场结清并换房"
      loading={transfer.isPending}
      onClose={onClose}
    >
      <NoticeBar
        color="info"
        content="原押金不退给租客，可用余额内部结转；新租期从退租次日开始。"
      />
      <Form
        form={form}
        layout="vertical"
        initialValues={createInitialDraft(lease)}
        onFinish={submit}
      >
        <Form.Item
          name="targetRoomId"
          label="目标房间"
          rules={[required('请选择目标房间')]}
          {...selectorValueProps}
        >
          <Selector
            className="soft-selector"
            options={vacantRooms.map((room) => ({
              value: room.id,
              label: `${room.apartmentName} · ${room.roomNo}`,
            }))}
          />
        </Form.Item>
        <div className="form-two">
          <Form.Item
            name="terminateDate"
            label="原房退租日"
            rules={[required('请选择退租日期')]}
          >
            <Input type="date" />
          </Form.Item>
          <Form.Item
            name="newEndDate"
            label="新租约结束日"
            rules={[required('请选择新租约结束日')]}
          >
            <Input type="date" />
          </Form.Item>
        </div>
        <Form.Item
          name="terminationReason"
          label="退租发起方式"
          required={isEarly}
          rules={isEarly ? [required('提前换房请选择退租发起方式')] : []}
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
          name="rentCycle"
          label="新租约付款方式"
          {...selectorValueProps}
        >
          <Selector
            className="soft-selector"
            options={[
              { label: '月付', value: 'MONTHLY' },
              { label: '季付', value: 'QUARTERLY' },
              { label: '年付', value: 'YEARLY' },
            ]}
          />
        </Form.Item>
        <div className="form-two">
          <Form.Item
            name="rentAmount"
            label="每期租金"
            rules={[positiveNumber('租金须大于 0')]}
          >
            <NumberInput ariaLabel="每期租金" />
          </Form.Item>
          <Form.Item
            name="managementFee"
            label="每期管理费"
            rules={[nonNegativeNumber('管理费不能小于 0')]}
          >
            <NumberInput ariaLabel="每期管理费" disabled={!isManagementMode} />
          </Form.Item>
          <Form.Item name="paymentDay" label="每期付款日" rules={[integerRule]}>
            <NumberInput ariaLabel="每期付款日" min={1} max={31} />
          </Form.Item>
          <Form.Item
            name="waterUnitPrice"
            label={isManagementMode ? '水费按上游结算价' : '水费单价'}
          >
            <NumberInput ariaLabel="水费单价" disabled={isManagementMode} />
          </Form.Item>
          <Form.Item
            name="powerUnitPrice"
            label={isManagementMode ? '电费按上游结算价' : '电费单价'}
          >
            <NumberInput ariaLabel="电费单价" disabled={isManagementMode} />
          </Form.Item>
          <Form.Item name="roomDepositAmount" label="房租押金">
            <NumberInput ariaLabel="房租押金" min={0} />
          </Form.Item>
          <Form.Item name="keyDepositAmount" label="钥匙押金">
            <NumberInput ariaLabel="钥匙押金" min={0} />
          </Form.Item>
        </div>
        <Form.Item
          name="autoRenew"
          label="到期自动续租"
          valuePropName="checked"
        >
          <Switch />
        </Form.Item>
        <TerminationSettlementFields showRefund />
      </Form>
    </FormSheet>
  );
}
