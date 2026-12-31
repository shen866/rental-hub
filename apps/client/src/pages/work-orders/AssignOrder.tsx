import {
  workOrdersControllerTransfer,
  usersControllerListOptions,
} from '@rental-hub/api-client';
import { OperatingAction, Notice } from '../../components/business';
import { FormItem, Choice, Empty, LoadingState } from '@rental-hub/ui';
import { read } from '@rental-hub/frontend/read';
import { useRead } from '../../auth/useRead';

export function AssignOrder({
  id,
  close,
  onEdit,
  orderId,
  assigneeId,
}: {
  id: string;
  close: () => void;
  onEdit: () => void;
  orderId: string;
  assigneeId: string | null;
}) {
  const people = useRead(id, ['assignees'], usersControllerListOptions);
  if (people.error)
    return <Notice error={people.error} retry={() => void people.refetch()} />;
  if (!people.data) return <LoadingState>正在读取成员…</LoadingState>;
  if (!people.data.length) return <Empty>暂无可派工成员</Empty>;
  return (
    <OperatingAction
      done={close}
      onChange={onEdit}
      id={id}
      title="确认派工"
      run={(f, r) =>
        workOrdersControllerTransfer(
          orderId,
          { assigneeId: read(f, 'person') },
          r,
        )
      }
    >
      <FormItem label="负责人">
        <Choice
          label="负责人"
          name="person"
          required
          defaultValue={assigneeId ?? ''}
          options={[
            { value: '', label: '请选择成员' },
            ...people.data.map((u) => ({
              value: u.id,
              label: u.username,
            })),
          ]}
        />
      </FormItem>
    </OperatingAction>
  );
}
