import { leaseLiabilityEndDate } from '../../lib/checkout';
import { useState } from 'react';
import {
  Alert,
  App,
  Button,
  DatePicker,
  Form,
  InputNumber,
  Modal,
  Select,
  Space,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import {
  useApartmentsControllerList,
  useLeaseTransferControllerTransfer,
  useRoomsControllerListOptions,
  type LeaseDetailResponseDto,
  type TransferLeaseDto,
} from '@rental-hub/api-client';
import { DICTIONARY_PAGE_SIZE } from '../../constants/pagination';
import { enumOptions, RENT_CYCLE } from '../../constants/enums';
import { TERMINATION_REASON_OPTIONS } from '../../lib/checkout';
import { useErrorMessage } from '../../lib/http';
import TenantSettlementFields from '../checkouts/components/TenantSettlementFields';
import {
  toSettlementDto,
  type SettleFormValues,
} from '../checkouts/components/tenant-settlement';

interface TransferForm extends SettleFormValues {
  targetRoomId: string;
  newEndDate: Dayjs;
  terminateDate: Dayjs;
  terminationReason?: TransferLeaseDto['terminationReason'];
  rentCycle?: TransferLeaseDto['rentCycle'];
  rentAmount?: number;
  managementFee?: number;
  paymentDay?: number;
  waterUnitPrice?: number;
  powerUnitPrice?: number;
  roomDepositAmount?: number;
  keyDepositAmount?: number;
}

/** 同一租客换房：原房现场结算与目标房生效合同在同一请求完成。 */
export default function TransferLeaseButton({
  lease,
  onSuccess,
}: {
  lease: LeaseDetailResponseDto;
  onSuccess: () => void;
}) {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm<TransferForm>();
  const terminateDate = Form.useWatch('terminateDate', form) ?? dayjs();
  const targetRoomId = Form.useWatch('targetRoomId', form);
  const newEndDate = Form.useWatch('newEndDate', form);
  const isEarly = Boolean(
    leaseLiabilityEndDate(lease) &&
    terminateDate.isBefore(dayjs(leaseLiabilityEndDate(lease)), 'day'),
  );
  const roomsQuery = useRoomsControllerListOptions(
    {
      pageSize: DICTIONARY_PAGE_SIZE,
      status: 'VACANT',
      availableFrom: terminateDate.add(1, 'day').format('YYYY-MM-DD'),
      availableTo: newEndDate?.format('YYYY-MM-DD'),
    },
    { query: { enabled: open } },
  );
  const apartmentsQuery = useApartmentsControllerList(
    { pageSize: DICTIONARY_PAGE_SIZE },
    { query: { enabled: open } },
  );
  const targetRoom = roomsQuery.data?.data.items.find(
    (room) => room.id === targetRoomId,
  );
  const pricingMode =
    apartmentsQuery.data?.data.items.find(
      (apartment) => apartment.id === targetRoom?.apartmentId,
    )?.pricingMode ?? 'UTILITY_MARGIN_AND_MANAGEMENT_FEE';
  const hasManagementFee = pricingMode !== 'UTILITY_MARGIN';
  const hasUtilityRates = pricingMode !== 'MANAGEMENT_FEE';
  const transfer = useLeaseTransferControllerTransfer({
    mutation: {
      onSuccess: () => {
        message.success('换房成功，目标房合同已生效，原押金已内部结转');
        setOpen(false);
        onSuccess();
      },
      onError: showError,
    },
  });

  const openTransfer = () => {
    form.setFieldsValue({
      terminateDate: dayjs(),
      rentCycle: lease.rentCycle,
      rentAmount: lease.rentAmount,
      managementFee: lease.managementFee,
      paymentDay: lease.paymentDay,
      waterUnitPrice: lease.waterUnitPrice,
      powerUnitPrice: lease.powerUnitPrice,
      roomDepositAmount: lease.depositAmount,
      keyDepositAmount: lease.keyDepositAmount,
    });
    setOpen(true);
  };

  const submit = (values: TransferForm) => {
    transfer.mutate({
      id: lease.id,
      data: {
        ...toSettlementDto(values),
        targetRoomId: values.targetRoomId,
        newEndDate: values.newEndDate.format('YYYY-MM-DD'),
        terminateDate: values.terminateDate.format('YYYY-MM-DD'),
        terminationReason: values.terminationReason,
        rentCycle: values.rentCycle,
        rentAmount: values.rentAmount,
        ...(hasManagementFee ? { managementFee: values.managementFee } : {}),
        paymentDay: values.paymentDay,
        ...(hasUtilityRates
          ? {
              waterUnitPrice: values.waterUnitPrice,
              powerUnitPrice: values.powerUnitPrice,
            }
          : {}),
        roomDepositAmount: values.roomDepositAmount,
        keyDepositAmount: values.keyDepositAmount,
      },
    });
  };

  return (
    <>
      <Button onClick={openTransfer}>换房</Button>
      <Modal
        title="同租客换房"
        open={open}
        onCancel={() => setOpen(false)}
        onOk={() => form.submit()}
        confirmLoading={transfer.isPending}
        okText="现场结清并换房"
        destroyOnHidden
        width={760}
      >
        <Alert
          type="info"
          showIcon
          message="原房结算与新租约创建将一起成功或一起回滚"
          description="原押金不退给租客，可用余额直接结转至目标房；新租期从退租次日开始。"
          style={{ marginBottom: 16 }}
        />
        <Form<TransferForm>
          form={form}
          layout="vertical"
          preserve={false}
          onFinish={submit}
        >
          <Space size={16} wrap>
            <Form.Item
              name="targetRoomId"
              label="目标房间"
              rules={[{ required: true, message: '请选择目标房间' }]}
            >
              <Select
                showSearch
                optionFilterProp="label"
                loading={roomsQuery.isLoading}
                style={{ width: 240 }}
                options={(roomsQuery.data?.data.items ?? []).map((room) => ({
                  value: room.id,
                  label: `${room.apartmentName} · ${room.roomNo}`,
                }))}
              />
            </Form.Item>
            <Form.Item
              name="terminateDate"
              label="原房退租日"
              rules={[{ required: true, message: '请选择退租日期' }]}
            >
              <DatePicker style={{ width: 180 }} />
            </Form.Item>
            <Form.Item
              name="newEndDate"
              label="新租约结束日"
              rules={[{ required: true, message: '请选择新租约结束日' }]}
            >
              <DatePicker style={{ width: 180 }} />
            </Form.Item>
          </Space>
          <Form.Item
            name="terminationReason"
            label="退租发起方式"
            rules={[
              { required: isEarly, message: '提前换房请选择退租发起方式' },
            ]}
          >
            <Select
              allowClear
              options={TERMINATION_REASON_OPTIONS}
              style={{ width: 240 }}
            />
          </Form.Item>
          <Space size={16} wrap>
            <Form.Item name="rentCycle" label="新租约付款周期">
              <Select
                options={enumOptions(RENT_CYCLE)}
                style={{ width: 160 }}
              />
            </Form.Item>
            <Form.Item name="rentAmount" label="每期租金">
              <InputNumber min={0} precision={2} style={{ width: 140 }} />
            </Form.Item>
            {hasManagementFee && (
              <Form.Item name="managementFee" label="每期管理费">
                <InputNumber min={0} precision={2} style={{ width: 140 }} />
              </Form.Item>
            )}
            <Form.Item name="paymentDay" label="每期付款日">
              <InputNumber min={1} max={31} style={{ width: 140 }} />
            </Form.Item>
            {hasUtilityRates && (
              <>
                <Form.Item name="waterUnitPrice" label="水费单价">
                  <InputNumber
                    min={0.01}
                    precision={2}
                    style={{ width: 140 }}
                  />
                </Form.Item>
                <Form.Item name="powerUnitPrice" label="电费单价">
                  <InputNumber
                    min={0.01}
                    precision={2}
                    style={{ width: 140 }}
                  />
                </Form.Item>
              </>
            )}
            <Form.Item name="roomDepositAmount" label="房租押金">
              <InputNumber min={0} precision={2} style={{ width: 140 }} />
            </Form.Item>
            <Form.Item name="keyDepositAmount" label="钥匙押金">
              <InputNumber min={0} precision={2} style={{ width: 140 }} />
            </Form.Item>
          </Space>
          <TenantSettlementFields
            leaseStartDate={lease.startDate}
            terminateDate={terminateDate}
            refundLabel="结算净退付方式（不含押金）"
          />
        </Form>
      </Modal>
    </>
  );
}
