import { Button, Form, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  getRoomsControllerListOptionsQueryKey,
  roomsControllerListOptions,
  useLeaseTransferControllerSchedule,
  type LeaseDetailResponseDto,
} from '@rental-hub/api-client';
import DateField from '../../../components/DateField';
import useCardList from '../../../hooks/useCardList';
import { businessToday, getErrorMessage } from '../../../lib/format';
import RoomPicker from '../../rooms/RoomPicker';
import styles from './LeaseTransfer.module.css';

type PlanFormValues = { handoverDate: string; targetRoomId: string[] };

/** 登记日期和目标房间，现场验收及收付在约定日另行办理。 */
export default function LeaseTransferPlanForm({
  lease,
  sourceField,
}: {
  lease: LeaseDetailResponseDto;
  sourceField: ReactNode;
}) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const [form] = Form.useForm<PlanFormValues>();
  const [targetKeyword, setTargetKeyword] = useState('');
  const [selectedRoom, setSelectedRoom] = useState<{
    value: string;
    label: string;
  }>();
  const date = Form.useWatch('handoverDate', form);
  const minDate = [
    businessToday(),
    dayjs(lease.startDate).add(1, 'day').format('YYYY-MM-DD'),
  ].sort()[1];
  const rooms = useCardList(
    roomsControllerListOptions,
    getRoomsControllerListOptionsQueryKey,
    {
      status: 'VACANT',
      availableFrom: date || minDate,
      keyword: targetKeyword || undefined,
      pageSize: 50,
    },
  );
  const schedule = useLeaseTransferControllerSchedule({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '已登记待换房' });
        void navigate(`/leases/${lease.id}`, { replace: true });
        await client.invalidateQueries();
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const targetRooms = (rooms.data?.data.items ?? []).filter(
    (room) => room.id !== lease.roomId,
  );
  /** 改期时清空选房，切换搜索词时保留本次选中的房号。 */
  function changePlan(changes: Partial<PlanFormValues>) {
    if (changes.handoverDate) {
      form.setFieldValue('targetRoomId', []);
      setSelectedRoom(undefined);
    }
    if (changes.targetRoomId) {
      const room = targetRooms.find(
        (item) => item.id === changes.targetRoomId?.[0],
      );
      if (room)
        setSelectedRoom({
          value: room.id,
          label: [room.apartmentName, room.roomNo].filter(Boolean).join(' '),
        });
    }
  }

  function submitPlan({ handoverDate, targetRoomId }: PlanFormValues) {
    if (!schedule.isPending)
      schedule.mutate({
        id: lease.id,
        data: { handoverDate, targetRoomId: targetRoomId[0] },
      });
  }

  return (
    <section className={`card-frame ${styles.panel}`}>
      <Form
        form={form}
        layout="vertical"
        initialValues={{ handoverDate: minDate }}
        onValuesChange={changePlan}
        onFinish={submitPlan}
        footer={
          <Button
            block
            size="middle"
            type="submit"
            color="primary"
            disabled={schedule.isPending}
            loading={schedule.isPending}
          >
            登记待换房
          </Button>
        }
      >
        {sourceField}
        <Form.Item
          name="handoverDate"
          label="约定换房日"
          rules={[{ required: true }]}
          description="换房日到达后办理现场结算，办结时重新核对目标房间。"
        >
          <DateField minDate={minDate} />
        </Form.Item>
        <Form.Item
          name="targetRoomId"
          label="新房间"
          rules={[
            {
              required: true,
              type: 'array',
              min: 1,
              message: '请选择空置房间',
            },
          ]}
        >
          <RoomPicker
            title="选择空置房间"
            onSearch={setTargetKeyword}
            selectedOption={selectedRoom}
            listFooter={
              rooms.hasNextPage && (
                <Button
                  type="button"
                  size="small"
                  fill="none"
                  loading={rooms.isFetchingNextPage}
                  onClick={() => void rooms.fetchNextPage()}
                >
                  加载更多
                </Button>
              )
            }
            placeholder="选择新租期内的空房"
            rooms={targetRooms}
            loading={rooms.isLoading}
            error={rooms.error}
            onRetry={() => void rooms.refetch()}
          />
        </Form.Item>
      </Form>
    </section>
  );
}
