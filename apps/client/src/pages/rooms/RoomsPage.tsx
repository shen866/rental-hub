import { ViewSwitch } from '../../components/business/ViewSwitch';
import { FormChoice } from '../../components/ui/FormPanels';
import {
  LoadingState,
  FieldPair,
  CardGrid,
  Card,
} from '../../components/ui/Layout';
import { Button } from '../../components/ui/Controls';
import { SearchBar } from '../../components/ui/Inputs';
import { useEffect, useState, useRef, useLayoutEffect } from 'react';
import { RoomLegend } from '../../components/business/Housing';
import type { RoomDayDto, WorkspaceRoomDto } from '@rental-hub/api-client';
import Calendar from './Calendar';
import RoomProfile from './RoomProfile';
import AddRooms from './AddRooms';
import PriceRooms from './PriceRooms';
import { useIsMutating, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import { useScope } from '../../auth/useScope';
import Drawer from '../../components/ui/Drawer';
import Notice from '../../components/ui/Notice';
import SignLease from '../leases/SignLease';
import RoomMatrix from './RoomMatrix';
import { labels, status } from './status';
import { useRooms } from './useRooms';

const modes = ['matrix', 'calendar', 'list'];
/** 按公寓定位，游标失效时丢弃整批数据，避免跨版本拼接。 */
export default function RoomsPage() {
  const bar = useRef<HTMLDivElement>(null);
  const client = useQueryClient();
  const busy = useIsMutating() > 0;
  const navigate = useNavigate();
  const { hash, search } = useLocation();
  const { scope, refresh, selection, can, label } = useScope();
  const pendingHash = useRef(hash);
  const signed = useRef(false);
  const params = new URLSearchParams(search);
  const [view, setView] = useState(() =>
    params.get('view') === 'calendar'
      ? 'calendar'
      : params.get('view') === 'list'
        ? 'list'
        : 'matrix',
  );
  const requested = params.get('apt');
  const unavailable =
    !!requested && !scope.apartments.some((a) => a.apartmentId === requested);
  const [filter, choose] = useState(
    () =>
      scope.apartments.find((a) => a.apartmentId === params.get('apt'))
        ?.apartmentId ?? '',
  );
  const [task, setTask] = useState<'new' | 'price' | undefined>(() =>
    params.get('view') === 'new' ? 'new' : undefined,
  );
  const [keyword, setKeyword] = useState('');
  const [tone, setTone] = useState(
    params.get('tone') === 'vacant' ? 'vacant' : '',
  );
  const [selected, setSelected] = useState<{
    room: WorkspaceRoomDto;
    day: RoomDayDto;
  }>();
  const { last, byApartment, error, loading } = useRooms();
  const apt =
    filter || (view === 'calendar' ? scope.apartments[0]?.apartmentId : '');
  const buildings = Array.from(byApartment).filter(
    ([id]) => !apt || id === apt,
  );
  const rooms = buildings.flatMap(([, items]) => items);
  const matches = rooms.filter(
    (r) =>
      (r.apartmentName + ' ' + r.roomNo)
        .toLowerCase()
        .includes(keyword.trim().toLowerCase()) &&
      (!tone || tone === status(r.days[0])),
  );
  const room = selected?.room;
  const day = selected?.day;
  const managers = scope.apartments.filter(
    (a) => can(a.apartmentId, 'room:manage') && (!apt || a.apartmentId === apt),
  );
  const [target, setTarget] = useState('');
  const id =
    managers.find((a) => a.apartmentId === target)?.apartmentId ??
    managers[0]?.apartmentId;
  const canEdit = !!id && !loading && !last?.partial;
  function pick(room: WorkspaceRoomDto, day = room.days[0]) {
    setSelected({ room, day });
  }
  function closeTask() {
    setTask(undefined);
    setTarget('');
  }
  /** 保留当前筛选与日期，刷新同一授权范围下的摘要、矩阵、详情及日历。 */
  async function saved() {
    setSelected(undefined);
    closeTask();
    await client.invalidateQueries({ queryKey: scope.queryKey });
  }
  // 快捷入口只触发一次，保存或关闭后刷新不重复打开建房表单。
  useEffect(() => {
    const query = new URLSearchParams(search);
    if (query.get('view') !== 'new') return;
    query.delete('view');
    void navigate({ search: query.toString() }, { replace: true });
  }, [navigate, search]);
  const tones = new Set(rooms.map((r) => status(r.days[0])));
  const visible = Boolean(last?.scopeCount && !error);
  useLayoutEffect(() => {
    const el = bar.current;
    if (!el) return;
    const measure = () =>
      el.parentElement?.style.setProperty('--room-top', el.offsetHeight + 'px');
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [visible]);
  useEffect(() => {
    if (pendingHash.current && !loading && !error) {
      document.getElementById(pendingHash.current.slice(1))?.scrollIntoView();
      pendingHash.current = '';
    }
  }, [loading, error]);
  if (unavailable)
    return <Notice message="目标公寓已不在当前可查看范围，请切换经营范围。" />;
  if (error) return <Notice error={error} retry={refresh} />;
  if (!last) return <LoadingState>正在加载房态…</LoadingState>;
  if (!last.scopeCount)
    return (
      <Notice
        message={
          selection.type === 'GROUP'
            ? '当前组合为空或没有房源查看权限'
            : '暂无房源查看权限或可用公寓'
        }
      />
    );
  return (
    <div className="stack">
      <div ref={bar} className="roomBar">
        <div className="line">
          <FormChoice
            fieldTitle="筛选公寓"
            aria-label="筛选公寓"
            value={apt}
            onChange={(e) => choose(e.target.value)}
          >
            {view !== 'calendar' && <option value="">当前范围全部公寓</option>}
            {scope.apartments.map((a) => (
              <option key={a.apartmentId} value={a.apartmentId}>
                {label(a.apartmentId, a.name)}
              </option>
            ))}
          </FormChoice>
          {id && (
            <Button
              variant="compactAction"
              disabled={!canEdit}
              onClick={() => setTask('new')}
            >
              新增房间
            </Button>
          )}
        </div>
        <div className="line">
          <strong>
            {view === 'calendar' && '今日 · '}
            {apt ? rooms.length : last.total} 间 · 空置{' '}
            {apt
              ? rooms.filter(
                  (r) =>
                    r.days[0]?.operation === 'OPERATING' &&
                    r.days[0].occupancy === 'VACANT',
                ).length
              : last.vacant}
          </strong>
          <small>{last.businessDay}</small>
        </div>
        <div className="viewControls">
          <RoomLegend tones={view === 'calendar' ? undefined : tones} />
          <ViewSwitch
            index={modes.indexOf(view)}
            onSelect={(i) => setView(modes[i])}
          />
        </div>
      </div>
      {last.partial && (
        <Notice message="部分房态加载失败，结果不完整" retry={refresh} />
      )}
      {view !== 'calendar' && !loading && !last.partial && !rooms.length && (
        <Notice message="暂无房间" />
      )}
      {view === 'calendar' && apt && (
        <Calendar key={apt} id={apt} today={last.businessDay} onPick={pick} />
      )}
      {view === 'list' && (
        <>
          <FieldPair>
            <SearchBar
              type="search"
              aria-label="搜索公寓或房号"
              placeholder="公寓或房号"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
            />
            <FormChoice
              fieldTitle="筛选房态"
              aria-label="筛选房态"
              value={tone}
              onChange={(e) => setTone(e.target.value)}
            >
              <option value="">全部房态</option>
              {Object.entries(labels).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </FormChoice>
          </FieldPair>
          <div className="line">
            <small>匹配 {matches.length} 间</small>
            {id && (
              <Button
                variant="link"
                disabled={!canEdit}
                onClick={() => setTask('price')}
              >
                批量定价
              </Button>
            )}
          </div>
          <CardGrid>
            {matches.map((r) => (
              <Button variant="option" key={r.roomId} onClick={() => pick(r)}>
                <span>
                  {r.roomNo}
                  <small>
                    {label(r.apartmentId, r.apartmentName)} · {r.floor ?? '—'}{' '}
                    层
                  </small>
                </span>
                <span className="badge" data-tone={status(r.days[0])}>
                  {labels[status(r.days[0])]}
                </span>
              </Button>
            ))}
          </CardGrid>
        </>
      )}
      {task && canEdit && (
        <Drawer
          title={task === 'new' ? '新增房间' : '批量定价'}
          onClose={closeTask}
        >
          <div className="controlField">
            目标公寓
            <FormChoice
              fieldTitle="目标公寓"
              disabled={busy}
              value={id}
              onChange={(e) => setTarget(e.target.value)}
            >
              {managers.map((a) => (
                <option key={a.apartmentId} value={a.apartmentId}>
                  {label(a.apartmentId, a.name)}
                </option>
              ))}
            </FormChoice>
          </div>
          {task === 'new' ? (
            <AddRooms
              saved={saved}
              key={id}
              id={id}
              rooms={byApartment.get(id) ?? []}
            />
          ) : (
            <PriceRooms
              saved={saved}
              key={id}
              id={id}
              rooms={byApartment.get(id) ?? []}
            />
          )}
        </Drawer>
      )}
      {task && !id && (
        <Notice message="当前范围内没有可管理的房间，请切换公寓或确认权限" />
      )}
      {view === 'matrix' &&
        buildings.map(([id, items]) => (
          <section key={id} id={'apt-' + id} className="building">
            <h2>{label(items[0].apartmentId, items[0].apartmentName)}</h2>
            <RoomMatrix rooms={items} onPick={pick} />
          </section>
        ))}
      {loading && <small role="status">正在加载更多房间…</small>}
      {room && (
        <Drawer
          title="房间详情"
          onClose={() => {
            setSelected(undefined);
            if (signed.current) refresh();
          }}
        >
          <Card as="section">
            <h2>
              {label(room.apartmentId, room.apartmentName)} · {room.roomNo}
            </h2>
            <p>
              {day?.day} ·{' '}
              {day &&
                {
                  MISSING: '历史缺失',
                  CURRENT: '当前',
                  HISTORY: '历史日终',
                  PROJECTED: '未来推演',
                }[day.source]}{' '}
              · {labels[status(day)]}
            </p>
            {day && (
              <>
                <p>
                  占用状态 ·{' '}
                  {day.occupancy === 'OCCUPIED'
                    ? '在租'
                    : day.occupancy === 'VACANT'
                      ? '空置'
                      : '未知'}
                </p>
                {day.maintenance === 'BLOCKING' && <p>维修影响出租</p>}
                {day.fulfillment === 'PENDING_MOVE_IN' && <p>待入住</p>}
                {day.booking === 'RESERVED' && <p>已预订</p>}
                {day.plan !== 'NONE' && day.plan !== 'UNKNOWN' && (
                  <p>
                    {
                      {
                        CHECKOUT: '预约退房',
                        TRANSFER_IN: '计划换入',
                        TRANSFER_OUT: '计划换出',
                        HANDOVER: '待交接',
                      }[day.plan]
                    }{' '}
                    {day.planDate}
                  </p>
                )}
                {day.endDate && <p>租约到期 · {day.endDate}</p>}
              </>
            )}
          </Card>
          {day?.day === last.businessDay &&
            can(room.apartmentId, 'lease:view') &&
            (day.booking === 'RESERVED' || day.signing === 'DIRECT') && (
              <Button
                variant="link"
                onClick={() =>
                  void navigate('/recruit', {
                    state: {
                      apartmentId: room.apartmentId,
                      roomNo: room.roomNo,
                      booking: day.booking === 'RESERVED',
                    },
                  })
                }
              >
                {day.booking === 'RESERVED' ? '查看预订' : '带看与预订'}
              </Button>
            )}
          <RoomProfile
            saved={saved}
            current={day?.day === last.businessDay}
            room={room}
          />
          {day?.day === last.businessDay &&
            day.signing === 'DIRECT' &&
            can(room.apartmentId, 'lease:manage') && (
              <SignLease
                onSigned={() => {
                  signed.current = true;
                }}
                room={room}
                today={last.businessDay}
              />
            )}
        </Drawer>
      )}
    </div>
  );
}
