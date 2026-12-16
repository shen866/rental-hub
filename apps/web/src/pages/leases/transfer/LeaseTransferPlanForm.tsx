import { Button, Toast, TextArea } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useState, type ReactNode } from 'react';
import usePageBack from '../../../hooks/usePageBack';
import {
  getRoomsControllerListOptionsQueryKey,
  roomsControllerListOptions,
  useLeaseTransferControllerSchedule,
  type LeaseDetailResponseDto,
} from '@rental-hub/api-client';
import Form from '../../../components/Form';
import DateField from '../../../components/DateField';
import useCardList from '../../../hooks/useCardList';
import { businessToday, getErrorMessage } from '../../../lib/format';
import RoomPicker from '../../rooms/RoomPicker';

type PlanFormValues = {
  planNote?: string;
  handoverDate: string;
  targetRoomId: string[];
};

/** 登记日期和目标房间，现场验收及收付在约定日另行办理。 */
export default function LeaseTransferPlanForm({
  lease,
  sourceField,
  onSaved,
}: {
  lease: LeaseDetailResponseDto;
  sourceField: ReactNode;
  onSaved: () => void;
}) {
  const goBack = usePageBack();
  const client = useQueryClient();
  const [form] = Form.useForm<PlanFormValues>();
  const [targetKeyword, setTargetKeyword] = useState('');
  const [selectedRoom, setSelectedRoom] = useState<{
    value: string;
    label: string;
  }>();
  const date = Form.useWatch('handoverDate', form);
  const earliest = dayjs(lease.startDate).add(1, 'day').format('YYYY-MM-DD');
  const minDate = [
    businessToday(),
    dayjs(lease.startDate).add(1, 'day').format('YYYY-MM-DD'),
  ].sort()[1];
  const rooms = useCardList(
    roomsControllerListOptions,
    getRoomsControllerListOptionsQueryKey,
    {
      status: 'VACANT',
      transferLeaseId: lease.id,
      availableFrom: date || minDate,
      keyword: targetKeyword || undefined,
      pageSize: 50,
    },
  );
  const schedule = useLeaseTransferControllerSchedule({
    mutation: {
      onSuccess: async (_, variables) => {
        await client.invalidateQueries();
        onSaved();
        if (variables.data.handoverDate <= businessToday()) return;
        Toast.show({ icon: 'success', content: '已登记待换房' });
        goBack(`/leases/${lease.id}`);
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
          label: [room.roomNo].filter(Boolean).join(' '),
        });
    }
  }

  function submitPlan({
    handoverDate,
    targetRoomId,
    planNote,
  }: PlanFormValues) {
    if (!schedule.isPending)
      schedule.mutate({
        id: lease.id,
        data: {
          handoverDate,
          targetRoomId: targetRoomId[0],
          planNote,
          previousRoomId: lease.plannedTransferRoomId ?? undefined,
          previousDate: lease.plannedTransferDate ?? undefined,
        },
      });
  }

  return (
    <section className="task-form-card card-frame">
      <Form
        form={form}
        initialValues={{
          handoverDate: lease.plannedTransferDate ?? minDate,
          planNote: lease.planNote,
        }}
        onValuesChange={changePlan}
        onFinish={submitPlan}
        footer={
          <Form.Submit
            block
            size="middle"

            color="primary"
            disabled={schedule.isPending}
            loading={schedule.isPending}
          >
            {(date ?? minDate) <= businessToday()
              ? '预留并立即办理换房'
              : '确认预留换房'}
          </Form.Submit>
        }
      >
        <div className="review-summary mx-4">
          {(date ?? minDate) <= businessToday()
            ? '登记后立即进入换房办理，请核对原房间和目标房间。'
            : '本次只预留新房，交接时再办理换房。'}
        </div>
        {sourceField}
        <Form.Item
          name="handoverDate"
          label="约定换房日"
          rules={[{ required: true }]}
          description="取消计划会释放预留房间。可按实际交接日期补办。"
        >
          <DateField minDate={earliest} />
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
        <Form.Item name="planNote" label="换房备注">
          <TextArea className="field-textarea" maxLength={500} />
        </Form.Item>
      </Form>
    </section>
  );
}
