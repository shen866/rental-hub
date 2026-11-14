import { Button, Popup, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  getRoomsControllerGetByIdQueryKey,
  getRoomsControllerListQueryKey,
  useRoomsControllerUpdate,
} from '@rental-hub/api-client';
import { getErrorMessage } from '../../lib/format';

/** 在房间可出租与装修/退租整备状态间执行明确的业务转换。 */
export default function RoomPreparationAction({
  roomId,
  status,
}: {
  roomId: string;
  status: string;
}) {
  const renovating = status === 'RENOVATING';
  const preparing = status === 'PREPARING';
  const unavailable = renovating || preparing;
  const [visible, setVisible] = useState(false);
  const queryClient = useQueryClient();
  const mutation = useRoomsControllerUpdate({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '房间状态已更新' });
        setVisible(false);
        await Promise.all([
          queryClient.invalidateQueries({
            queryKey: getRoomsControllerListQueryKey(),
          }),
          queryClient.invalidateQueries({
            queryKey: getRoomsControllerGetByIdQueryKey(roomId),
          }),
        ]);
      },
      onError: (error) => {
        Toast.show({ icon: 'fail', content: getErrorMessage(error) });
      },
    },
  });

  return (
    <>
      <Button
        block
        size="large"
        color="primary"
        onClick={() => setVisible(true)}
      >
        {unavailable
          ? renovating
            ? '装修完成'
            : '完成退租整备'
          : '设为装修中'}
      </Button>
      <Popup
        visible={visible}
        onMaskClick={() => setVisible(false)}
        onClose={() => setVisible(false)}
        bodyClassName="bottom-sheet-body"
        showCloseButton
        destroyOnClose
      >
        <div className="form-popup">
          <h2 className="popup-title">
            {unavailable
              ? renovating
                ? '确认装修完成'
                : '确认退租整备完成'
              : '将房间设为装修中'}
          </h2>
          <p className="popup-subtitle">
            {unavailable
              ? '确认房间已具备出租条件后，提交即可恢复为可出租。'
              : '装修期间该房间不可签约出租，其他房间不受影响。'}
          </p>
          <Button
            block
            color="primary"
            loading={mutation.isPending}
            disabled={mutation.isPending}
            onClick={() =>
              mutation.mutate({
                id: roomId,
                data: { status: unavailable ? 'VACANT' : 'RENOVATING' },
              })
            }
          >
            {unavailable ? '确认完成' : '确认设为装修中'}
          </Button>
        </div>
      </Popup>
    </>
  );
}
