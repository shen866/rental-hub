import { useDirectoryReturn } from '../../hooks/useDirectoryReturn';
import { clsx } from 'clsx';
import {
  useAccountAccessControllerChoices,
  type WorkspaceRoomDto,
} from '@rental-hub/api-client';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useScope } from '../../auth/useScope';
import { Notice, TaskDrawer } from '../../components/business';
import { Card, ListRow, LoadingState, useSuccess } from '../../components/ui';
import { adminDrawerClasses } from '../../styles/drawerLayouts';
import AddRooms from './AddRooms';
import { ApartmentDetail } from '../apartments/ApartmentDetail';
import Calendar from './Calendar';
import { InventoryView } from './InventoryView';
import ManageRooms from './ManageRooms';
import RoomDetails from './RoomDetails';
import { useInventory } from './useInventory';
import { useRooms } from './useRooms';

const taskTitles = {
  create: '新增房间',
  manage: '房间管理',
  apartment: '公寓详情',
  batch: '批量设置',
};

/** 每次路由进入时读取快捷操作，页内切换视图保留当前公寓与筛选。 */
export default function RoomsPage() {
  const returnToDirectory = useDirectoryReturn();
  const { scope, can, refresh, label } = useScope();
  const client = useQueryClient();
  const success = useSuccess();
  const { hash, search } = useLocation();
  const navigate = useNavigate();
  const params = new URLSearchParams(search);
  const view = params.get('view');
  const entry =
    view === 'initialize' || view === 'new'
      ? 'create'
      : view === 'manage'
        ? 'manage'
        : '';
  const mode = view === 'calendar' ? 1 : view === 'list' ? 2 : 0;
  const apt = params.get('apt') || 'all';
  const fromDetail = apt !== 'all' && params.get('from') === 'apartment';
  /** 将视图和所选公寓同步到地址，清除上一视图的专用筛选。 */
  function changeMode(next: number, building = apt) {
    const search = new URLSearchParams();
    if (next === 1) search.set('view', 'calendar');
    if (next === 2) search.set('view', 'list');
    if (building !== 'all') search.set('apt', building);
    if (fromDetail) search.set('from', 'apartment');
    if (next === 2 && mode === 2 && params.has('tone'))
      search.set('tone', params.get('tone'));
    void navigate({ search: search.toString() }, { replace: true });
  }
  const [chosen, pick] = useState<WorkspaceRoomDto>();
  const [task, setTask] = useState<keyof typeof taskTitles | ''>(entry);
  const [fromManagement, setFromManagement] = useState(false);
  const [ids, setIds] = useState<string[]>([]);
  const [target, setTarget] = useState('');
  const { last, byApartment, error, loading } = useRooms();
  const selected =
    chosen ??
    byApartment.get(apt)?.find((r) => r.roomId === params.get('room'));
  const room =
    selected &&
    byApartment
      .get(selected.apartmentId)
      ?.find((r) => r.roomId === selected.roomId);
  const apartments = new Map(
    scope.apartments.map((a) => [a.apartmentId, label(a.apartmentId, a.name)]),
  );
  const buildings = Array.from(byApartment).filter(
    ([id]) => apt === 'all' || id === apt,
  );
  const { rows, byId, failed } = useInventory(buildings, mode === 2);
  const managers = Array.from(apartments).filter(
    ([id]) => can(id, 'room:manage') && (apt === 'all' || apt === id),
  );
  const id =
    managers.find(([id]) => id === target)?.[0] ??
    (!target && managers.length === 1 ? managers[0][0] : undefined);
  const selecting = !id && !target && managers.length > 1;
  const choices = useAccountAccessControllerChoices({
    query: { enabled: selecting && !!task && task !== 'apartment' },
  });
  /** 关闭目录快捷任务时清理地址，页内任务只清理本地状态。 */
  function closeTask() {
    if (entry && returnToDirectory) return returnToDirectory();
    if (entry) {
      params.delete('view');
      void navigate({ search: params.toString() }, { replace: true });
    } else {
      setTask('');
      setTarget('');
      setFromManagement(false);
    }
  }
  function backToManagement() {
    setFromManagement(false);
    setTask('manage');
  }
  async function saved(message = '已更新房间资料') {
    success(message);
    closeTask();
    await client.invalidateQueries({ queryKey: scope.queryKey });
  }
  if (error) return <Notice error={error} retry={refresh} />;
  if (!last) return <LoadingState>正在加载房态…</LoadingState>;
  if (!last.scopeCount || (apt !== 'all' && !apartments.has(apt)))
    return <Notice message="当前公寓组合没有可查看的公寓" />;
  return (
    <>
      <InventoryView
        rooms={rows}
        apartments={apartments}
        focus={hash.startsWith('#apt-') ? hash.slice(5) : null}
        mode={mode}
        select={changeMode}
        apt={apt}
        choose={fromDetail ? undefined : (id) => changeMode(mode, id)}
        onlyVacant={params.get('tone') === 'vacant'}
        pick={(id) => pick(byId.get(id))}
        openApartment={(id) => {
          setTarget(id);
          setTask('apartment');
        }}
        manage={
          managers.length > 0 && !loading && !last.partial
            ? () => setTask('manage')
            : undefined
        }
        calendar={
          mode === 1 && (
            <Calendar
              buildings={buildings}
              today={last.businessDay}
              onPick={pick}
            />
          )
        }
      />
      {last.partial && (
        <Notice message="部分房态加载失败，结果不完整" retry={refresh} />
      )}
      {failed && (
        <Notice
          error={failed.error}
          busy={failed.isFetching}
          retry={() => void failed.refetch()}
        />
      )}
      {loading && <small role="status">正在加载更多房间…</small>}
      {!loading && !rows.length && mode !== 2 && <Notice message="暂无房间" />}
      {task === 'apartment' && (
        <ApartmentDetail
          id={target}
          name={apartments.get(target)}
          close={closeTask}
          manage={() => setTask('manage')}
          overview={() => {
            changeMode(0, target);
          }}
        />
      )}
      {task &&
        task !== 'apartment' &&
        !room &&
        (loading ? (
          <LoadingState>正在加载房间…</LoadingState>
        ) : last.partial ? null : (
          <TaskDrawer
            bodyClassName={
              task === 'manage' && id
                ? 'tw:flex tw:flex-col tw:flex-1 tw:gap-2.5 tw:py-2.5 tw:px-md'
                : undefined
            }
            title={view === 'initialize' ? '新建公寓' : taskTitles[task]}
            className={
              view === 'initialize' || task === 'create'
                ? adminDrawerClasses
                : task === 'manage' && id
                  ? matrixDrawerClasses
                  : undefined
            }
            grouped={
              view === 'initialize' ||
              task === 'create' ||
              (task === 'manage' && !!id)
            }
            progress={
              view === 'initialize'
                ? {
                    steps: [
                      { id: 'apartment', label: '公寓信息' },
                      { id: 'rooms', label: '房间初始化' },
                    ],
                    current: 1,
                  }
                : task === 'create' && managers.length > 1 && !fromManagement
                  ? {
                      steps: [
                        { id: 'apartment', label: '选择公寓' },
                        { id: 'rooms', label: '设置房间' },
                      ],
                      current: selecting ? 0 : 1,
                    }
                  : undefined
            }
            onClose={closeTask}
            onBack={
              task === 'batch' || fromManagement
                ? backToManagement
                : target && managers.length > 1
                  ? () => setTarget('')
                  : undefined
            }
          >
            {selecting ? (
              <Card>
                <h3>选择公寓</h3>
                {managers.map(([value, name]) => (
                  <ListRow
                    key={value}
                    icon={task === 'create' ? 'NewDoor' : 'Manage'}
                    description={
                      choices.data?.data.find((a) => a.apartmentId === value)
                        ?.address
                    }
                    title={name}
                    tail={(byApartment.get(value)?.length ?? 0) + ' 间'}
                    onClick={() => setTarget(value)}
                  />
                ))}
              </Card>
            ) : !id ? (
              <Notice message="当前范围没有房间管理权限，请切换公寓或联系管理员。" />
            ) : task === 'create' ? (
              <>
                {view === 'initialize' && (
                  <>
                    <h3>{apartments.get(id)} · 公寓已创建</h3>
                    <small>可立即新增房间，也可关闭后从房间管理继续。</small>
                  </>
                )}
                <AddRooms
                  initialize={view === 'initialize'}
                  key={id}
                  id={id}
                  rooms={byApartment.get(id) ?? []}
                  saved={saved}
                />
              </>
            ) : (
              <ManageRooms
                key={id}
                id={id}
                name={apartments.get(id)}
                rooms={byApartment.get(id) ?? []}
                saved={() => saved()}
                add={() => {
                  setFromManagement(true);
                  setTask('create');
                }}
                ids={task === 'batch' ? ids : undefined}
                apply={(ids) => {
                  setIds(ids);
                  setTask('batch');
                }}
                pick={pick}
              />
            )}
          </TaskDrawer>
        ))}
      {room && (
        <RoomDetails
          room={room}
          today={last.businessDay}
          close={() => {
            pick(undefined);
            if (params.has('room')) {
              params.delete('room');
              void navigate({ search: params.toString() }, { replace: true });
            }
          }}
          calendar={() => {
            if (entry) {
              void navigate('/rooms?view=calendar&apt=' + room.apartmentId, {
                replace: true,
              });
              return;
            }
            changeMode(1, room.apartmentId);
          }}
        />
      )}
    </>
  );
}

const matrixDrawerClasses = clsx(
  'tw:[--drawer-width:min(var(--room-manager-width),100%)]',
  'tw:max-w-full tw:h-[var(--room-manager-height)]',
  'tw:overflow-hidden',
  'tw:max-drawer:h-dvh',
  'tw:max-sheet:[--drawer-radius:0] tw:max-sheet:[--drawer-head-top:var(--bar-top)]',
);
