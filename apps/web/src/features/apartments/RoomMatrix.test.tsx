import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Lease } from '@rental-hub/api-client';
import RoomMatrix, { type RoomRecord } from './RoomMatrix';

const room = {
  id: 'room-1',
  roomNo: '201',
  floor: 2,
  layout: '一室一厅',
  status: 'VACANT',
  targetRent: 1800,
} as RoomRecord;

describe('房间矩阵', () => {
  it('按楼层展示房态并响应房间操作', async () => {
    const user = userEvent.setup();
    const onRoomSelect = vi.fn();

    render(
      <RoomMatrix rooms={[room]} leases={[]} onRoomSelect={onRoomSelect} />,
    );

    expect(screen.getByRole('heading', { name: '2 层' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: /201/ }));
    expect(onRoomSelect).toHaveBeenCalledWith(room, undefined);
  });

  it('退租中的租约优先显示退租状态', () => {
    const lease = {
      id: 'lease-1',
      status: 'TERMINATING',
      room: { id: room.id },
    } as Lease;

    render(
      <RoomMatrix
        rooms={[{ ...room, status: 'OCCUPIED' }]}
        leases={[lease]}
        onRoomSelect={vi.fn()}
      />,
    );

    expect(screen.getAllByText('退租中')).not.toHaveLength(0);
  });
});
