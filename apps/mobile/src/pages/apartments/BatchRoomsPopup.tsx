import { Button, Form, Popup, TextArea, Toast } from 'antd-mobile';
import { useApartmentsControllerBatchCreateRooms } from '@rental-hub/api-client';
import { getErrorMessage } from '../../lib/format';

/** 按房间号批量建立公寓房间档案。 */
export default function BatchRoomsPopup({
  apartmentId,
  visible,
  onClose,
  onSaved,
}: {
  apartmentId: string;
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const mutation = useApartmentsControllerBatchCreateRooms({
    mutation: {
      onSuccess: () => {
        Toast.show({ icon: 'success', content: '房间已批量建立' });
        onSaved();
        onClose();
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });

  return (
    <Popup
      visible={visible}
      onClose={onClose}
      onMaskClick={onClose}
      bodyClassName="bottom-sheet-body"
      showCloseButton
      destroyOnClose
    >
      <div className="form-popup">
        <h2 className="popup-title">批量建房间</h2>
        <p className="popup-subtitle">每行一个房间号，户型默认“单间”。</p>
        <Form
          onFinish={(values: { roomNos: string }) => {
            const rooms = values.roomNos
              .split(/[\n,，\s]+/)
              .map((roomNo: string) => roomNo.trim())
              .filter(Boolean)
              .map((roomNo: string) => ({ roomNo }));
            if (!rooms.length) return;
            mutation.mutate({ id: apartmentId, data: { rooms } });
          }}
          footer={
            <Button
              block
              color="primary"
              type="submit"
              loading={mutation.isPending}
              disabled={mutation.isPending}
            >
              创建房间
            </Button>
          }
        >
          <Form.Item
            name="roomNos"
            label="房间号"
            rules={[{ required: true, message: '请输入房间号' }]}
          >
            <TextArea rows={5} placeholder={'例如：101\n102\n103'} />
          </Form.Item>
        </Form>
      </div>
    </Popup>
  );
}
