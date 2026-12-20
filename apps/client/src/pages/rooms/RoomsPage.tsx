import { useEffect, useState, useRef, useLayoutEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useScope } from '../../auth/useScope';
import Drawer from '../../components/Drawer';
import Notice from '../../components/Notice';
import SignLease from '../leases/SignLease';
import RoomMatrix from './RoomMatrix';
import { labels, status } from './status';
import { useRooms } from './useRooms';

/** 按公寓定位，游标失效时丢弃整批数据，避免跨版本拼接。 */
export default function RoomsPage() {
  const bar = useRef<HTMLDivElement>(null);
  const { hash } = useLocation();
  const { refresh, selection, can, label } = useScope();
  const pendingHash = useRef(hash);
  const signed = useRef(false);
  const [selected, setSelected] = useState<string>();
  const { last, byApartment, error, loading } = useRooms();
  const rooms = Array.from(byApartment.values()).flat();
  const room = rooms.find((r) => r.roomId === selected);
  const day = room?.days[0];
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
  if (error) return <Notice error={error} retry={refresh} />;
  if (!last) return <Notice message="正在加载房态…" />;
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
          <strong>
            {last.total} 间 · 空置 {last.vacant}
          </strong>
          <small>{last.businessDay}</small>
        </div>
        <div className="legend">
          {Object.entries(labels)
            .filter(([tone]) => tones.has(tone as keyof typeof labels))
            .map(([tone, label]) => (
              <span key={tone}>
                <i data-tone={tone} />
                {label}
              </span>
            ))}
        </div>
      </div>
      {last.partial && (
        <Notice message="部分房态加载失败，结果不完整" retry={refresh} />
      )}
      {!last.partial && !rooms.length && <Notice message="暂无房间" />}
      {Array.from(byApartment, ([id, items]) => (
        <section key={id} id={'apt-' + id} className="building">
          <h2>{label(items[0].apartmentId, items[0].apartmentName)}</h2>
          <RoomMatrix rooms={items} onPick={(r) => setSelected(r.roomId)} />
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
          <section className="card">
            <h2>
              {label(room.apartmentId, room.apartmentName)} · {room.roomNo}
            </h2>
            <p>
              {day?.day} · {labels[status(day)]}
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
          </section>
          {day?.signing === 'DIRECT' &&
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
