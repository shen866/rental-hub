import { useDirectoryReturn } from '../../hooks/useDirectoryReturn';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useScope } from '../../auth/useScope';
import { Notice, TaskDrawer } from '../../components/business';
import {
  Button,
  Card,
  Drawer,
  ListRow,
  LoadingState,
  Steps,
  type StepDefinition,
  useSuccess,
} from '../../components/ui';
import CashRecovery from '../bills/CashRecovery';
import RoomDetails from '../rooms/RoomDetails';
import type { ProspectTarget, ProspectRow } from './prospect/prospectData';
import { ProspectTask } from './prospect/ProspectTask';
import { taskTitles } from './prospect/prospectViews';
import { RecruitView, type RecruitTab } from './RecruitView';
import { RentalPicker } from './RentalPicker';
import { signingSteps } from './signingTerms';
import SignLease, { signDrawerClasses, signFooterClasses } from './SignLease';
import { ViewingPicker } from './ViewingPicker';
import { useRecruitment } from './useRecruitment';
import { availableForViewing, buildSchedule } from './recruitmentRules';
import { RecruitSchedule } from './RecruitSchedule';

type Entry = { tab: ProspectTarget; row?: ProspectRow };

const intents: Record<string, Entry['tab']> = {
  sign: 'directSign',
  reserve: 'newBooking',
  visit: 'newVisit',
};
const steps: Partial<Record<ProspectTarget, StepDefinition[]>> = {
  newBooking: [
    { id: 'room', label: '选择房间' },
    { id: 'booking', label: '预订信息' },
    { id: 'review', label: '核对预订' },
  ],
  newVisit: [
    { id: 'room', label: '选择房间' },
    { id: 'visit', label: '带看信息' },
  ],
};

/** 以公寓和房间共同定位，带看可包含即将到期的在租房，预订与签约只选可出租房。 */
export default function RecruitPage({
  task,
}: {
  task?: {
    view: 'visits' | 'bookings' | 'sign';
    back: () => void;
    close: () => void;
  };
}) {
  const returnToDirectory = useDirectoryReturn();
  const { scope, can, refresh } = useScope();
  const location = useLocation();
  const navigate = useNavigate();
  const intent = task?.view ?? new URLSearchParams(location.search).get('view');
  const client = useQueryClient();
  const success = useSuccess();
  const [tab, select] = useState<RecruitTab>(
    intent === 'visits' || intent === 'bookings' ? intent : 'available',
  );
  const [byApt, setByApartment] = useState(false);
  const [trail, setTrail] = useState<Entry[]>(() =>
    intents[intent] ? [{ tab: intents[intent] }] : [],
  );
  const current = trail.at(-1);
  const recruitment = useRecruitment();
  if (recruitment.status === 'waiting') {
    const { incomplete, error } = recruitment;
    const status = incomplete ? (
      <Notice message="房态不完整" error={error} retry={refresh} />
    ) : (
      <LoadingState>
        {task ? '正在读取任务…' : '正在加载招租房源…'}
      </LoadingState>
    );
    if (!task) return status;
    return (
      <Drawer
        title={
          task.view === 'sign'
            ? '创建租约'
            : task.view === 'visits'
              ? '带看安排'
              : '意向签约'
        }
        onClose={task.close}
        onBack={task.back}
      >
        {status}
      </Drawer>
    );
  }
  const { today, units } = recruitment;
  const pool = availableForViewing(units);
  const visit = tab === 'visits';
  const add = visit ? 'newVisit' : 'newBooking';
  const schedule = buildSchedule(units, visit, byApt, today);
  const push = (tab: Entry['tab'], row?: ProspectRow) =>
    setTrail((t) => [...t, { tab, row }]);
  const close = () => {
    setTrail([]);
    if (task?.view === 'sign') task.close();
    else if (intents[intent] && returnToDirectory) returnToDirectory();
    else if (intents[intent]) void navigate('/recruit', { replace: true });
  };
  const back = () =>
    task?.view === 'sign' && trail.length === 1
      ? close()
      : setTrail((t) => t.slice(0, -1));
  const manage = scope.apartments.some(
    (a) =>
      can(a.apartmentId, 'room:view') && can(a.apartmentId, 'lease:manage'),
  );
  function finish(message: string) {
    success(message);
    close();
    void client.invalidateQueries({ queryKey: scope.queryKey });
  }
  function selectTab(next: RecruitTab) {
    select(next);
    setByApartment(false);
  }
  function openProspect(row: ProspectRow) {
    push(visit ? 'visitDetails' : 'bookingDetails', row);
  }
  const picker =
    current?.tab === 'newVisit'
      ? 'visit'
      : current?.tab === 'newBooking'
        ? 'reserve'
        : 'sign';
  /** 打开选房面板时才计算可办理的候选集合。 */
  function roomSelection(tab: Entry['tab']) {
    return {
      today,
      selected: [],
      items: pool.filter(
        (u) =>
          can(u.apartmentId, 'lease:manage') &&
          (picker === 'visit' || u.vacant),
      ),
      onSelect: ([id]: string[]) =>
        push(
          tab,
          pool.find((r) => r.id === id),
        ),
    };
  }
  const requested = new URLSearchParams(location.search).get('room');
  const row: ProspectRow | undefined =
    current?.row ??
    (requested && current?.tab === 'directSign'
      ? pool.find(
          (u) =>
            u.room.roomId === requested &&
            u.vacant &&
            can(u.apartmentId, 'lease:manage'),
        )
      : undefined);

  const signing = ['directSign', 'bookingSign'].includes(current?.tab);
  const labels =
    row && trail.at(-2)?.tab !== current?.tab ? undefined : steps[current?.tab];
  return (
    <>
      {task ? (
        !current && (
          <Drawer
            title={visit ? '带看安排' : '意向签约'}
            footer={
              visit &&
              manage && (
                <Button appearance="soft" onClick={() => push(add)}>
                  安排带看
                </Button>
              )
            }
            onClose={task.close}
            onBack={task.back}
          >
            {!schedule.length ? (
              <Notice message={visit ? '暂无待跟进带看' : '暂无待签约预订'} />
            ) : (
              <Card>
                {schedule.map(({ row, u, person, date, time }) => (
                  <ListRow
                    key={u.id + person.id}
                    icon={visit ? 'Visit' : 'Book'}
                    title={u.apartment + ' · ' + u.no}
                    description={person.contactName + ' · ' + date + ' ' + time}
                    tail={visit ? '带看' : '预订'}
                    onClick={() => openProspect(row)}
                  />
                ))}
              </Card>
            )}
          </Drawer>
        )
      ) : (
        <>
          <RecruitView
            today={today}
            tab={tab}
            select={selectTab}
            pool={pool}
            pick={(id) =>
              push(
                'viewingRoom',
                pool.find((r) => r.id === id),
              )
            }
            sign={manage ? () => push('directSign') : undefined}
            schedule={
              <RecruitSchedule
                schedule={schedule}
                visit={visit}
                byApt={byApt}
                onSort={() => setByApartment(!byApt)}
                onAdd={manage ? () => push(add) : undefined}
                onOpen={openProspect}
              />
            }
          />
          {scope.apartments.map((a) => (
            <CashRecovery key={a.membershipId} member={a} />
          ))}
        </>
      )}
      {current &&
        (current.tab === 'roomDetails' || current.tab === 'editRoom' ? (
          <RoomDetails
            initialEdit={current.tab === 'editRoom'}
            room={row.room}
            today={today}
            close={back}
            calendar={() =>
              void navigate('/rooms?view=calendar&apt=' + row.room.apartmentId)
            }
          />
        ) : (current.tab === 'directSign' || current.tab === 'bookingSign') &&
          row ? (
          <SignLease
            canChangeRoom={
              current.tab === 'directSign' && trail.at(-2)?.tab === 'directSign'
            }
            room={row.room}
            today={today}
            booking={row.booking}
            contact={row.booking ?? row.visit}
            visitId={row.visit?.id}
            onBack={back}
            onClose={close}
            onSigned={() => finish('签约成功')}
          />
        ) : (
          <TaskDrawer
            className={signing ? signDrawerClasses : undefined}
            footerClassName={signing ? signFooterClasses : undefined}
            footer={
              signing &&
              manage && <small>仅显示可签约房间，点选后填写租客信息。</small>
            }
            title={taskTitles[current.tab]}
            grouped={
              signing ||
              ['visitDetails', 'bookingDetails', 'viewingRoom'].includes(
                current.tab,
              )
            }
            onClose={close}
            onBack={
              task || trail.length > 1 ? back : signing ? close : undefined
            }
            progress={
              labels && manage
                ? { steps: labels, current: row ? 1 : 0 }
                : undefined
            }
          >
            {signing && manage && <Steps items={signingSteps} current={0} />}
            {!manage && !row ? (
              <Notice message="当前公寓范围仅可查看房源，安排带看、预订和签约需要租约管理权限。" />
            ) : !row ? (
              picker === 'visit' ? (
                <ViewingPicker {...roomSelection(current.tab)} />
              ) : (
                <RentalPicker key={picker} {...roomSelection(current.tab)} />
              )
            ) : (
              current.tab !== 'directSign' &&
              current.tab !== 'bookingSign' && (
                <ProspectTask
                  view={current.tab}
                  key={current.tab}
                  {...row}
                  today={today}
                  go={(name, visit) =>
                    push(name, visit ? { ...row, visit } : row)
                  }
                  close={close}
                  finish={finish}
                />
              )
            )}
          </TaskDrawer>
        ))}
    </>
  );
}
