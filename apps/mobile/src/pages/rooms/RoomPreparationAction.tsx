import { Button, Popup, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  getRoomsControllerGetByIdQueryKey,
  getRoomsControllerListQueryKey,
  useRoomsControllerUpdate,
} from '@rental-hub/api-client';
import { getErrorMessage } from '../../lib/format';

/** 将退租整备中的房间真实推进为空置，成功后才关闭确认弹层。 */
export default function RoomPreparationAction({ roomId }: { roomId: string }) {
  const [visible, setVisible] = useState(false);
  const queryClient = useQueryClient();
  const mutation = useRoomsControllerUpdate({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '整备已完成，房间已转为空置' });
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
        完成整备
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
          <h2 className="popup-title">完成退租整备</h2>
          <p className="popup-subtitle">
            请确认房间清扫、维修和验收均已完成。提交后房态将转为空置，可继续签约。
          </p>
          <Button
            block
            color="primary"
            loading={mutation.isPending}
            disabled={mutation.isPending}
            onClick={() =>
              mutation.mutate({ id: roomId, data: { status: 'VACANT' } })
            }
          >
            确认完成整备
          </Button>
        </div>
      </Popup>
    </>
  );
}
