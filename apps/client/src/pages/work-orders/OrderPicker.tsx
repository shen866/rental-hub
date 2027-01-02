import { useTaskDraft } from '../../components/business/useTaskDraft';
import { roomsControllerListOptions } from '@rental-hub/api-client';
import { useQueries } from '@tanstack/react-query';
import { useState } from 'react';
import { useScope } from '../../auth/useScope';
import { Notice, Picker, TaskDrawer, toggle } from '../../components/business';
import { DrawerFooter, Button, Note } from '@rental-hub/ui';
import { allPages } from '../../lib/allPages';
import { NewOrder } from './NewOrder';

/** 允许同栋多选，跨栋报修需要分单，切换搜索不清空已选房间。 */
export function OrderPicker({
  close,
  done,
}: {
  close: () => void;
  done: (id: string, completed: boolean) => void;
}) {
  const { scope, label, can, refresh } = useScope();
  const draft = useTaskDraft();
  const [ids, select] = useState<string[]>([]);
  const [draftApartment, setDraftApartment] = useState<string>();
  const [next, proceed] = useState(false);
  const [mixed, warn] = useState(false);
  const queries = useQueries({
    queries: scope.apartments
      .filter((a) => can(a.apartmentId, 'work_order:manage'))
      .map(({ apartmentId: id, name }) => ({
        queryKey: [...scope.queryKey, id, 'orderCandidates'],
        queryFn: async () => {
          const { request } = await scope.enter(id);
          const rows = await allPages((page, pageSize) =>
            roomsControllerListOptions({ page, pageSize }, request),
          );
          return rows.map((r) => ({
            id: id + ':' + r.id,
            roomId: r.id,
            roomNo: r.roomNo,
            no: r.roomNo,
            apartmentId: id,
            apartment: label(id, name),
            floor: String(r.floor ?? '未分层'),
          }));
        },
      })),
  });
  const items = queries.flatMap((q) => q.data ?? []);
  const chosen = items.filter((i) => ids.includes(i.id));
  const apt = chosen[0];
  const writing =
    next &&
    !!apt &&
    apt.apartmentId === draftApartment &&
    chosen.length === ids.length;
  return (
    <TaskDrawer
      title="创建工单"
      progress={{
        steps: [
          { id: 'room', label: '选择房间' },
          { id: 'order', label: '工单信息' },
        ],
        current: writing ? 1 : 0,
      }}
      onClose={() => draft.leave(close)}
      onBack={writing ? () => proceed(false) : undefined}
    >
      {queries.some((q) => q.error) && (
        <Notice message="部分公寓未加载" retry={refresh} />
      )}
      {writing && (
        <h3 className="tw:mb-md tw:wrap-anywhere">{apt.apartment}</h3>
      )}
      {draftApartment && (
        <NewOrder
          onEdit={draft.edit}
          key={draftApartment}
          hidden={!writing}
          id={draftApartment}
          rooms={writing ? chosen : []}
          done={(completed) => done(draftApartment, completed)}
        />
      )}
      <Picker
        filterFloors
        hidden={writing}
        items={items}
        selected={ids}
        onApartmentChange={(id) => {
          warn(false);
          if (id && id !== apt?.apartmentId) select([]);
        }}
        onSelect={(id) => {
          const result = toggle(ids, id);
          const conflict =
            new Set(
              items
                .filter((i) => result.includes(i.id))
                .map((i) => i.apartmentId),
            ).size > 1;
          warn(conflict);
          if (!conflict) select(result);
        }}
      />
      {!writing && (
        <>
          {mixed && <Note>每张工单限同一公寓，请取消原选择或分单办理</Note>}
          <small className="tw:px-(--panel-x) tw:py-sm tw:wrap-anywhere tw:max-h-18 tw:overflow-auto tw:shrink-0">
            已选 {chosen.length} 间 · {apt?.apartment}{' '}
            {chosen.map((r) => r.roomNo).join('、')}
          </small>
          <DrawerFooter>
            <Button
              disabled={!chosen.length || chosen.length !== ids.length}
              onClick={() => {
                const open = () => {
                  setDraftApartment(apt.apartmentId);
                  proceed(true);
                };
                if (draftApartment && draftApartment !== apt.apartmentId)
                  draft.discard(
                    open,
                    '切换公寓？',
                    '将清空原公寓的工单内容，请为新公寓重新填写。',
                    '切换公寓',
                  );
                else open();
              }}
            >
              下一步
            </Button>
          </DrawerFooter>
        </>
      )}
    </TaskDrawer>
  );
}
