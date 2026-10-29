import { Button, Form, Input, List, Selector, Toast } from 'antd-mobile';
import { useState } from 'react';
import {
  useMetersControllerCreate,
  useMetersControllerList,
  useMetersControllerRemove,
  type Apartment,
} from '@rental-hub/api-client';
import { Can, PERMISSIONS } from '../../auth/permissions';
import ConfirmSheet from '../../components/ConfirmSheet';
import FormSheet from '../../components/FormSheet';
import NumberInput from '../../components/NumberInput';
import { ListState } from '../../components/UI';
import { errorMessage } from '../../lib/format';

type MeterDraft = {
  scope: string[];
  type: string[];
  roomId?: string[];
  code: string;
  initialValue?: number | null;
};

/** 管理公寓表计档案，创建后重新读取服务端列表。 */
export default function MetersPanel({ apartment }: { apartment: Apartment }) {
  const [form] = Form.useForm<MeterDraft>();
  const [creating, setCreating] = useState(false);
  const [deletingId, setDeletingId] = useState('');
  const query = useMetersControllerList(apartment.id, { pageSize: 100 });
  const create = useMetersControllerCreate({
    mutation: {
      onSuccess() {
        Toast.show('表计已创建');
        setCreating(false);
        void query.refetch();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const remove = useMetersControllerRemove({
    mutation: {
      onSuccess() {
        Toast.show('表计已删除');
        setDeletingId('');
        void query.refetch();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const meters = query.data?.data.items ?? [];
  return (
    <section>
      <Can permission={PERMISSIONS.apartmentManage}>
        <Button block color="primary" onClick={() => setCreating(true)}>
          新增表计
        </Button>
      </Can>
      <ListState
        loading={query.isLoading}
        error={query.error}
        empty={!meters.length}
        onRetry={() => void query.refetch()}
      />
      <List>
        {meters.map((meter) => (
          <List.Item
            key={meter.id}
            description={`${meter.scope === 'ROOM' ? '房间' : '整栋'} · ${meter.type === 'WATER' ? '水表' : '电表'} · 初始读数 ${meter.initialValue}`}
            extra={
              <Can permission={PERMISSIONS.apartmentManage}>
                <Button
                  size="mini"
                  color="danger"
                  fill="none"
                  onClick={() => setDeletingId(meter.id)}
                >
                  删除
                </Button>
              </Can>
            }
          >
            {meter.code || meter.id.slice(0, 8)}
          </List.Item>
        ))}
      </List>
      <FormSheet
        open={creating}
        form={form}
        title="新增表计"
        submitText="创建"
        loading={create.isPending}
        onClose={() => setCreating(false)}
      >
        <Form
          form={form}
          layout="vertical"
          initialValues={{ scope: ['ROOM'], type: ['POWER'], code: '' }}
          onFinish={(values: MeterDraft) =>
            create.mutate({
              apartmentId: apartment.id,
              data: {
                scope: values.scope[0] as 'ROOM' | 'APARTMENT',
                type: values.type[0] as 'WATER' | 'POWER',
                roomId:
                  values.scope[0] === 'ROOM' ? values.roomId?.[0] : undefined,
                code: values.code.trim() || undefined,
                initialValue: values.initialValue ?? undefined,
              },
            })
          }
        >
          <Form.Item name="scope" label="范围" rules={[{ required: true }]}>
            <Selector
              options={[
                { label: '房间', value: 'ROOM' },
                { label: '整栋', value: 'APARTMENT' },
              ]}
            />
          </Form.Item>
          <Form.Item
            noStyle
            shouldUpdate={(a: MeterDraft, b: MeterDraft) =>
              a.scope?.[0] !== b.scope?.[0]
            }
          >
            {({ getFieldValue }) => {
              const scope = getFieldValue('scope') as string[] | undefined;
              return scope?.[0] === 'ROOM' ? (
                <Form.Item
                  name="roomId"
                  label="关联房间"
                  rules={[{ required: true }]}
                >
                  <Selector
                    options={apartment.rooms.map((room) => ({
                      label: room.roomNo,
                      value: room.id,
                    }))}
                  />
                </Form.Item>
              ) : null;
            }}
          </Form.Item>
          <Form.Item name="type" label="类型" rules={[{ required: true }]}>
            <Selector
              options={[
                { label: '水表', value: 'WATER' },
                { label: '电表', value: 'POWER' },
              ]}
            />
          </Form.Item>
          <Form.Item name="code" label="表号">
            <Input />
          </Form.Item>
          <Form.Item name="initialValue" label="初始读数">
            <NumberInput min={0} />
          </Form.Item>
        </Form>
      </FormSheet>
      <ConfirmSheet
        open={!!deletingId}
        title="删除表计"
        description="已有读数的表计不可删除，后端将执行最终校验。"
        loading={remove.isPending}
        onClose={() => setDeletingId('')}
        onConfirm={() =>
          remove.mutate({ apartmentId: apartment.id, meterId: deletingId })
        }
      />
    </section>
  );
}
