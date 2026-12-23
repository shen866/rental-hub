import { useEffect, useState } from 'react';
import { Button, Card, SearchBar, Toast } from 'antd-mobile';
import { AddOutline, AppstoreOutline } from 'antd-mobile-icons';
import { useParams, useSearchParams } from 'react-router-dom';
import { useIsMutating, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getRoomsControllerListQueryKey,
  roomsControllerList,
  useApartmentsControllerGetById,
  useRoomsControllerRemoveBatch,
  type Room,
} from '@rental-hub/api-client';
import { useAuth } from '../../../../../auth/AuthContext';
import DetailPageLayout from '../../../../../components/DetailPageLayout/DetailPageLayout';
import AsyncContent from '../../../../../components/AsyncContent/AsyncContent';
import usePageBack from '../../../../../hooks/usePageBack';
import { confirmDeletion } from '../../../../../lib/confirm-deletion';
import { getErrorMessage } from '../../../../../lib/format';
import { hasPermission } from '../../../../../lib/permissions';
import BatchRoomsEditor from './BatchRoomsEditor';
import SingleRoomForm from './SingleRoomForm';
import RoomPricingForm from './RoomPricingForm';
import ResponsiveOverlay from '../../../../../components/ResponsiveOverlay/ResponsiveOverlay';
import usePopupTarget from '../../../../../hooks/usePopupTarget';
import RoomMatrixFloors from '../../../../rooms/RoomMatrixFloors';

const taskLabels = {
  batch: '批量建房',
  single: '新增单间',
  pricing: '批量定价',
};
const maxSelectedRooms = 100;

/** 矩阵查重与按层选择都要基于完整房间集合，不能只读取第一页。 */
async function loadRooms(apartmentId: string, signal: AbortSignal) {
  const items: Room[] = [];
  for (let page = 1; ; page++) {
    const { data } = await roomsControllerList(
      { apartmentId, page, pageSize: 1000 },
      { signal },
    );
    items.push(...data.items);
    if (items.length >= data.total || !data.items.length) return items;
  }
}

/** 保留公寓的楼层视图与选房条件，写入操作在独立抽屉中办理。 */
export default function BatchRoomsPage() {
  const { scopeId } = useParams();
  const id = scopeId ?? '';
  const [params] = useSearchParams();
  const { user, apartment: session } = useAuth();
  const cache = useQueryClient();
  const goBack = usePageBack();
  const [task, setTask] = useState<keyof typeof taskLabels | null>(
    params.get('action') === 'new' ? 'single' : null,
  );
  const [drawer, transition] = usePopupTarget(task);
  const [dirty, setDirty] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [uncertain, setUncertain] = useState(false);
  const busy = useIsMutating() > 0;
  const profile = hasPermission(user, 'apartment:view');
  const allowed =
    hasPermission(user, 'room:view') && hasPermission(user, 'room:manage');
  const apartment = useApartmentsControllerGetById(id, {
    query: { enabled: allowed && profile },
  });
  const property = session;
  const status = (apartment.data?.data || undefined)?.status;
  const editable = allowed && (!profile || (!!status && status !== 'CLOSED'));
  const rooms = useQuery({
    queryKey: [
      ...getRoomsControllerListQueryKey({ apartmentId: id }),
      'matrix',
    ],
    queryFn: ({ signal }) => loadRooms(id, signal),
    enabled: editable,
  });
  const remove = useRoomsControllerRemoveBatch({
    mutation: {
      onSuccess: async (_, { data }) => {
        setSelected([]);
        await cache.invalidateQueries();
        Toast.show('已删除 ' + data.roomIds.length + ' 间房');
      },
      onError: (error) => Toast.show(getErrorMessage(error)),
    },
  });
  const back = `/apartments/${id}/rooms`;
  useEffect(() => {
    const warn = () => setUncertain(true);
    window.addEventListener('apartment-write-uncertain', warn);
    return () => window.removeEventListener('apartment-write-uncertain', warn);
  }, []);

  const allRooms = rooms.data ?? [];
  const filter = keyword.trim().toLowerCase();
  const visible = allRooms.filter((room) =>
    room.roomNo.toLowerCase().includes(filter),
  );
  const chosen = allRooms.filter((room) => selected.includes(room.id));
  const allSelected =
    visible.length > 0 && visible.every((room) => selected.includes(room.id));
  const canEdit = editable && !!rooms.data && !uncertain && !rooms.error;

  const canDelete = hasPermission(user, 'data:purge');

  /** 列出跨筛选选择的全部房号，确认后按同一份清单提交。 */
  async function deleteSelected() {
    if (!canEdit || !canDelete || !property || busy || !chosen.length) return;
    const confirmed = await confirmDeletion(
      `永久删除 ${chosen.length} 间房？`,
      <div className="text-left break-all">
        <p>
          {property.name} · {property.address}
        </p>
        <p className="my-2 max-h-36 overflow-y-auto font-semibold">
          {chosen.map((room) => room.roomNo).join('、')}
        </p>
        <p>
          所选房间的预订、仪表、抄表、专属工单、租约及续租换房后续合同、账单和资金记录将一起删除，无法恢复。
        </p>
      </div>,
    );
    if (confirmed)
      remove.mutate({ data: { roomIds: chosen.map((room) => room.id) } });
  }

  /** 筛选只改变可见房号，跨楼层选择需要一起复核。 */
  function toggle(group: Room[]) {
    if (remove.isPending) return;
    const ids = new Set(group.map((room) => room.id));
    const next = group.every((room) => selected.includes(room.id))
      ? selected.filter((id) => !ids.has(id))
      : [...new Set([...selected, ...ids])];
    if (next.length > maxSelectedRooms) {
      Toast.show(`一次最多选择 ${maxSelectedRooms} 间，请分批选择`);
      return;
    }
    setSelected(next);
  }

  function afterClose() {
    transition.afterClose();
    setDirty(false);
  }

  async function saved() {
    await cache.invalidateQueries();
    if (task === 'pricing') setSelected([]);
    else setKeyword('');
    setTask(null);
  }

  return (
    <DetailPageLayout
      inShell
      title="房间管理"
      back={() => goBack(back)}
      footer={
        canEdit && allRooms.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center mr-auto max-sm:basis-full">
              <span className="mr-auto text-brand-ink font-semibold tabular-nums">
                已选 {chosen.length} / {allRooms.length} 间
              </span>
              {!!chosen.length && (
                <Button
                  size="small"
                  fill="none"
                  disabled={busy}
                  onClick={() => setSelected([])}
                >
                  清空
                </Button>
              )}
            </div>
            {canDelete && (
              <Button
                className="max-sm:flex-1"
                color="danger"
                fill="outline"
                loading={remove.isPending}
                disabled={busy || !chosen.length || !property}
                onClick={() => void deleteSelected()}
              >
                批量删除
              </Button>
            )}
            <Button
              className="max-sm:flex-1"
              color="primary"
              disabled={busy || !chosen.length || !property}
              onClick={() => setTask('pricing')}
            >
              批量定价
            </Button>
          </div>
        ) : undefined
      }
    >
      {uncertain ? (
        <Card className="card-frame" title="提交结果待核对">
          <p className="supporting-text">
            请先刷新并核对房号和租金，避免重复提交。
          </p>
          <Button
            size="small"
            className="mt-3"
            onClick={() => window.location.reload()}
          >
            刷新核对
          </Button>
        </Card>
      ) : (
        <AsyncContent
          loading={apartment.isLoading || rooms.isLoading}
          error={apartment.error ?? rooms.error}
          onRetry={() =>
            void (apartment.isError ? apartment.refetch() : rooms.refetch())
          }
        >
          {!canEdit ? (
            <p>当前公寓或账号无法管理房间。</p>
          ) : (
            <>
              <div className="flex gap-2 [&>button]:flex-1 lg:[&>button]:flex-none">
                <Button
                  color="primary"
                  disabled={busy}
                  onClick={() => setTask('batch')}
                >
                  <AppstoreOutline aria-hidden="true" /> 批量建房
                </Button>
                <Button disabled={busy} onClick={() => setTask('single')}>
                  <AddOutline aria-hidden="true" /> 新增单间
                </Button>
              </div>
              {allRooms.length > 0 && (
                <>
                  <div className="list-toolbar">
                    <SearchBar
                      className="list-search"
                      placeholder="搜索房间号"
                      aria-label="搜索房间号"
                      value={keyword}
                      onChange={setKeyword}
                    />
                    <Button
                      className="brand-foreground"
                      color="primary"
                      size="small"
                      fill="none"
                      disabled={!visible.length}
                      onClick={() => toggle(visible)}
                    >
                      {allSelected ? '取消全选' : filter ? '全选结果' : '全选'}
                    </Button>
                  </div>
                  <p className="supporting-text">
                    选择房间后可批量定价{canDelete && '或删除'}
                    ，也可点「选中本层」整层选择。
                  </p>
                </>
              )}
              <AsyncContent
                loading={false}
                empty={!visible.length}
                emptyDescription={filter ? '没有匹配的房间' : '尚未添加房间'}
                emptyHint={
                  filter ? undefined : '按楼层批量建房，或单独新增自定义房号。'
                }
                onClear={filter ? () => setKeyword('') : undefined}
              >
                <RoomMatrixFloors
                  className="grid gap-4"
                  rooms={visible}
                  showListingInfo
                  selectedIds={selected}
                  onOpen={(room) => toggle([room])}
                  onToggleFloor={toggle}
                />
              </AsyncContent>
              {drawer && (
                <ResponsiveOverlay
                  presentation="drawer"
                  label={taskLabels[drawer]}
                  visible={transition.visible}
                  afterClose={afterClose}
                  onClose={busy ? undefined : () => setTask(null)}
                  hasChanges={dirty}
                >
                  {drawer === 'single' ? (
                    <SingleRoomForm apartmentId={id} onSaved={saved} />
                  ) : drawer === 'pricing' ? (
                    property && (
                      <RoomPricingForm
                        rooms={chosen}
                        apartmentId={id}
                        apartment={property}
                        onSaved={saved}
                      />
                    )
                  ) : (
                    <BatchRoomsEditor
                      key={id}
                      apartmentId={id}
                      existingRooms={allRooms}
                      onEdit={setDirty}
                      onSaved={saved}
                    />
                  )}
                </ResponsiveOverlay>
              )}
            </>
          )}
        </AsyncContent>
      )}
    </DetailPageLayout>
  );
}
