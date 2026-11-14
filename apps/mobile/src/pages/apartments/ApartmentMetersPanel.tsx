import {
  Button,
  Dialog,
  Form,
  Input,
  Popup,
  Selector,
  Toast,
} from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  getMetersControllerListQueryKey,
  useMetersControllerCreate,
  useMetersControllerList,
  useMetersControllerRemove,
  type Meter,
  type Room,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import Section from '../../components/Section';
import { getErrorMessage } from '../../lib/format';

type MeterFormValues = {
  type: string[];
  scope: string[];
  roomId?: string[];
  code?: string;
  initialValue?: string;
};

/** 管理公寓总表和房间分表档案。 */
export default function ApartmentMetersPanel({
  apartmentId,
  rooms,
  canView,
  canManage,
  canCreate,
}: {
  apartmentId: string;
  rooms: Room[];
  canView: boolean;
  canManage: boolean;
  canCreate: boolean;
}) {
  const queryClient = useQueryClient();
  const [visible, setVisible] = useState(false);
  const query = useMetersControllerList(
    apartmentId,
    { pageSize: 1000 },
    { query: { enabled: Boolean(apartmentId) && canView } },
  );
  const meters: Meter[] = query.data?.data.items ?? [];
  const onError = (error: unknown) =>
    Toast.show({ icon: 'fail', content: getErrorMessage(error) });
  const refresh = async () => {
    setVisible(false);
    await queryClient.invalidateQueries({
      queryKey: getMetersControllerListQueryKey(apartmentId),
    });
  };
  const create = useMetersControllerCreate({
    mutation: { onSuccess: refresh, onError },
  });
  const remove = useMetersControllerRemove({
    mutation: { onSuccess: refresh, onError },
  });
  const submit = (values: MeterFormValues) => {
    const scope = values.scope[0] as 'ROOM' | 'APARTMENT';
    const roomId = values.roomId?.[0];
    if (scope === 'ROOM' && !roomId) {
      Toast.show({ icon: 'fail', content: '请为分表选择所属房间' });
      return;
    }
    create.mutate({
      apartmentId,
      data: {
        scope,
        type: values.type[0] as 'WATER' | 'POWER',
        ...(scope === 'ROOM' && roomId ? { roomId } : {}),
        ...(values.code?.trim() ? { code: values.code.trim() } : {}),
        ...(values.initialValue
          ? { initialValue: Number(values.initialValue) }
          : {}),
      },
    });
  };
  const deleteMeter = async (meter: Meter) => {
    if (
      await Dialog.confirm({
        content: `删除${meter.scope === 'APARTMENT' ? '总表' : '分表'} ${meter.code}？`,
      })
    ) {
      remove.mutate({ apartmentId, meterId: meter.id });
    }
  };

  return (
    <Section
      title={canView ? `表计档案 · ${meters.length} 块` : '表计档案'}
      extra={
        canCreate && (
          <Button size="small" color="primary" onClick={() => setVisible(true)}>
            新增表计
          </Button>
        )
      }
    >
      {canView ? (
        <AsyncContent
          loading={query.isLoading}
          error={query.error}
          empty={!meters.length}
          onRetry={() => void query.refetch()}
        >
          <div className="record-list">
            {meters.map((meter) => (
              <article className="record-row" key={meter.id}>
                <div className="record-row-main">
                  <strong>
                    {meter.type === 'WATER' ? '水表' : '电表'} · {meter.code}
                  </strong>
                  <span>
                    {meter.scope === 'APARTMENT' ? '公寓总表' : '房间分表'}
                  </span>
                </div>
                <div className="record-row-description">
                  {meter.room?.roomNo ? `房间 ${meter.room.roomNo} · ` : ''}
                  初始读数 {meter.initialValue}
                </div>
                {canManage && (
                  <Button
                    size="small"
                    color="danger"
                    fill="outline"
                    loading={remove.isPending}
                    disabled={remove.isPending}
                    onClick={() => void deleteMeter(meter)}
                  >
                    删除表计
                  </Button>
                )}
              </article>
            ))}
          </div>
        </AsyncContent>
      ) : (
        <p className="empty-hint">当前账号没有查看表计档案的权限。</p>
      )}
      <Popup
        visible={visible}
        onClose={() => setVisible(false)}
        onMaskClick={() => setVisible(false)}
        bodyClassName="bottom-sheet-body"
        showCloseButton
        destroyOnClose
      >
        <div className="form-popup">
          <h2 className="popup-title">新增表计</h2>
          <Form
            initialValues={{ scope: ['APARTMENT'], type: ['WATER'] }}
            onFinish={submit}
            footer={
              <Button
                block
                color="primary"
                type="submit"
                loading={create.isPending}
                disabled={create.isPending}
              >
                建立表计档案
              </Button>
            }
          >
            <Form.Item
              name="scope"
              label="安装范围"
              rules={[{ required: true }]}
            >
              <Selector
                className="mobile-selector"
                options={[
                  { label: '公寓总表', value: 'APARTMENT' },
                  { label: '房间分表', value: 'ROOM' },
                ]}
              />
            </Form.Item>
            <Form.Item
              name="type"
              label="表计类型"
              rules={[{ required: true }]}
            >
              <Selector
                className="mobile-selector"
                options={[
                  { label: '水表', value: 'WATER' },
                  { label: '电表', value: 'POWER' },
                ]}
              />
            </Form.Item>
            <Form.Item name="roomId" label="所属房间（分表必选）">
              <Selector
                className="mobile-selector"
                options={rooms.map((room) => ({
                  label: room.roomNo,
                  value: room.id,
                }))}
              />
            </Form.Item>
            <Form.Item name="code" label="表号（可留空自动生成）">
              <Input maxLength={100} />
            </Form.Item>
            <Form.Item name="initialValue" label="初始读数">
              <Input type="number" inputMode="decimal" min={0} />
            </Form.Item>
          </Form>
        </div>
      </Popup>
    </Section>
  );
}
