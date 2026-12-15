import { useEffect, useState } from 'react';
import { Button, Card, SearchBar, Toast } from 'antd-mobile';
import { AddOutline, AppstoreOutline } from 'antd-mobile-icons';
import { useParams, useSearchParams } from 'react-router-dom';
import { useIsMutating, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getRoomsControllerListQueryKey,
  roomsControllerList,
  useApartmentsControllerGetById,
  type Room,
} from '@rental-hub/api-client';
import { useAuth } from '../../../../../auth/AuthContext';
import DetailPageLayout from '../../../../../components/DetailPageLayout/DetailPageLayout';
import AsyncContent from '../../../../../components/AsyncContent/AsyncContent';
import usePageBack from '../../../../../hooks/usePageBack';
import { hasPermission } from '../../../../../lib/permissions';
import { useBusinessNavigate } from '../../../../../lib/businessRoutes';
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
const maxPriceRooms = 100;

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
  const { scopeId, id = scopeId ?? '' } = useParams();
  const [params] = useSearchParams();
  const { user, apartment: session } = useAuth();
  const cache = useQueryClient();
  const navigate = useBusinessNavigate();
  const goBack = usePageBack();
  const [task, setTask] = useState<keyof typeof taskLabels | null>(
    !scopeId ? 'batch' : params.get('action') === 'new' ? 'single' : null,
  );
  const [drawer, transition] = usePopupTarget(task);
  const [dirty, setDirty] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [uncertain, setUncertain] = useState(false);
  const busy = useIsMutating() > 0;
  const profile = hasPermission(user, 'apartment:view');
  const allowed =
    (profile || !!scopeId) &&
    hasPermission(user, 'room:view') &&
    hasPermission(user, 'room:manage');
  const apartment = useApartmentsControllerGetById(id, {
    query: { enabled: allowed && profile },
  });
  const status = (apartment.data?.data || null)?.status;
  const editable = allowed && (!profile || (!!status && status !== 'CLOSED'));
  const rooms = useQuery({
    queryKey: [
      ...getRoomsControllerListQueryKey({ apartmentId: id }),
      'matrix',
    ],
    queryFn: ({ signal }) => loadRooms(id, signal),
    enabled: editable,
  });
  const back = `/apartments/${id}?tab=rooms`;
  useEffect(() => {
    if (!scopeId) return;
    const warn = () => setUncertain(true);
    window.addEventListener('apartment-write-uncertain', warn);
    return () => window.removeEventListener('apartment-write-uncertain', warn);
  }, [scopeId]);

  const allRooms = rooms.data ?? [];
  const filter = keyword.trim().toLowerCase();
  const visible = allRooms.filter((room) =>
    room.roomNo.toLowerCase().includes(filter),
  );
  const chosen = allRooms.filter((room) => selected.includes(room.id));
  const allSelected =
    visible.length > 0 && visible.every((room) => selected.includes(room.id));
  const canEdit = editable && !!rooms.data && !uncertain && !rooms.error;

  /** 筛选只改变可见房号，跨楼层选择需要在定价前一起复核。 */
  function toggle(group: Room[]) {
    const ids = new Set(group.map((room) => room.id));
    const next = group.every((room) => selected.includes(room.id))
      ? selected.filter((id) => !ids.has(id))
      : [...new Set([...selected, ...ids])];
    if (next.length > maxPriceRooms) {
      Toast.show(`一次最多定价 ${maxPriceRooms} 间，请分批选择`);
      return;
    }
    setSelected(next);
  }

  function afterClose() {
    transition.afterClose();
    setDirty(false);
    if (!scopeId)
      void navigate(back, { replace: true, state: { returnToParent: true } });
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
      title={scopeId ? '房间管理' : '批量添加房间'}
      back={() => goBack(back)}
      footer={
        scopeId && canEdit && allRooms.length > 0 ? (
          <div className="flex items-center gap-2">
            <span className="mr-auto text-ui-secondary tabular-nums">
              已选 {chosen.length} / {allRooms.length} 间
            </span>
            {!!chosen.length && (
              <Button size="small" fill="none" onClick={() => setSelected([])}>
                清空
              </Button>
            )}
            <Button
              color="primary"
              disabled={!chosen.length || !session}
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
              {scopeId && (
                <>
                  <div className="flex gap-2 [&>button]:flex-1 lg:[&>button]:flex-none">
                    <Button color="primary" onClick={() => setTask('batch')}>
                      <AppstoreOutline aria-hidden="true" /> 批量建房
                    </Button>
                    <Button onClick={() => setTask('single')}>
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
                          {allSelected
                            ? '取消全选'
                            : filter
                              ? '全选结果'
                              : '全选'}
                        </Button>
                      </div>
                      <p className="supporting-text">
                        点选房间或整层，统一设置目标月租。
                      </p>
                    </>
                  )}
                  <AsyncContent
                    loading={false}
                    empty={!visible.length}
                    emptyDescription={
                      filter ? '没有匹配的房间' : '尚未添加房间'
                    }
                    emptyHint={
                      filter
                        ? undefined
                        : '按楼层批量建房，或单独新增自定义房号。'
                    }
                    onClear={filter ? () => setKeyword('') : undefined}
                  >
                    <RoomMatrixFloors
                      className="grid gap-4"
                      rooms={visible}
                      showListingInfo
                      action="select"
                      selectedIds={selected}
                      onOpen={(room) => toggle([room])}
                      onToggleFloor={toggle}
                    />
                  </AsyncContent>
                </>
              )}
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
                    <SingleRoomForm onSaved={saved} />
                  ) : drawer === 'pricing' ? (
                    session && (
                      <RoomPricingForm
                        rooms={chosen}
                        apartment={session}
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
