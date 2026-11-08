import {
  Button,
  Form,
  Input,
  Picker,
  Popup,
  Selector,
  Toast,
} from 'antd-mobile';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  leaseTransferControllerTransfer,
  useRoomsControllerList,
} from '@rental-hub/api-client';
import type {
  LeaseDetailResponseDto,
  TransferLeaseDtoTerminationReason,
} from '@rental-hub/api-client';
import DateField from '../../components/DateField';
import { getErrorMessage, today } from '../../lib/format';

interface TransferForm {
  targetRoomId: string[];
  newEndDate: string;
  terminateDate: string;
  terminationReason: TransferLeaseDtoTerminationReason[];
  rentAmount: string;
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
  const rooms = useRoomsControllerList(
    { status: 'VACANT', pageSize: 100 },
    { query: { enabled: visible } },
  );
  const mutation = useMutation({
    mutationFn: (values: TransferForm) =>
      leaseTransferControllerTransfer(lease.id, {
        targetRoomId: values.targetRoomId[0],
        newEndDate: values.newEndDate,
        terminateDate: values.terminateDate,
        terminationReason: values.terminationReason[0],
        rentAmount: Number(values.rentAmount),
        finalWaterReading: values.finalWaterReading
          ? Number(values.finalWaterReading)
          : undefined,
        finalPowerReading: values.finalPowerReading
          ? Number(values.finalPowerReading)
          : undefined,
        inspectionNote: values.inspectionNote,
      }),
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
      label: `${room.apartment?.name ?? ''} ${room.roomNo} · ${room.layout}`,
      value: room.id,
    }));
  return (
    <Popup
      visible={visible}
      onMaskClick={onClose}
      onClose={onClose}
      bodyClassName="bottom-sheet-body"
      showCloseButton
      destroyOnClose
    >
      <div className="form-popup">
        <h2 className="popup-title">同租客换房</h2>
        <p className="popup-subtitle">
          将结算当前房间，并在目标空房创建新租约。
        </p>
        <Form
          initialValues={{
            terminateDate: today(),
            newEndDate: lease.endDate ?? '',
            terminationReason: ['MUTUAL'],
            rentAmount: String(lease.rentAmount),
          }}
          onFinish={(values: TransferForm) => void mutation.mutateAsync(values)}
          footer={
            <Button
              block
              color="primary"
              type="submit"
              loading={mutation.isPending}
            >
              确认换房
            </Button>
          }
        >
          <Form.Item
            name="targetRoomId"
            label="目标房间"
            rules={[{ required: true, message: '请选择空置房间' }]}
          >
            <Picker columns={[options]}>
              {(items) => (
                <Button block fill="outline" color="default">
                  {items[0]?.label ?? '请选择空置房间'}
                </Button>
              )}
            </Picker>
          </Form.Item>
          <Form.Item name="terminateDate" label="原房退租日">
            <DateField />
          </Form.Item>
          <Form.Item
            name="newEndDate"
            label="新租约结束日"
            rules={[{ required: true }]}
          >
            <DateField />
          </Form.Item>
          <Form.Item name="terminationReason" label="换房方式">
            <Selector
              className="mobile-selector"
              options={[
                { label: '双方协商', value: 'MUTUAL' },
                { label: '租客提出', value: 'TENANT' },
                { label: '房东提出', value: 'LANDLORD' },
              ]}
            />
          </Form.Item>
          <Form.Item name="rentAmount" label="新租约每期租金">
            <Input type="number" inputMode="decimal" />
          </Form.Item>
          <Form.Item name="finalWaterReading" label="原房终表水读数">
            <Input
              type="number"
              inputMode="decimal"
              placeholder="按表计情况填写"
            />
          </Form.Item>
          <Form.Item name="finalPowerReading" label="原房终表电读数">
            <Input
              type="number"
              inputMode="decimal"
              placeholder="按表计情况填写"
            />
          </Form.Item>
          <Form.Item name="inspectionNote" label="验收说明">
            <Input placeholder="可选" />
          </Form.Item>
        </Form>
      </div>
    </Popup>
  );
}
