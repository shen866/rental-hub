import { roomCaption } from '../../components/business/Picker/roomSelection';
import { clsx } from 'clsx';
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
  type StepDefinition,
  useSuccess,
} from '../../components/ui';
import CashRecovery from '../bills/CashRecovery';
import RoomDetails from '../rooms/RoomDetails';
import type { ProspectTarget, ProspectRow } from './prospect/prospectData';
import { ProspectTask } from './prospect/ProspectTask';
import { taskTitles } from './prospect/prospectViews';
import { RecruitView, type RecruitTab } from './RecruitView';
import { useTaskDraft } from '../../components/business/useTaskDraft';
import { useRecruitSelection } from './useRecruitSelection';
import { RecruitRooms } from './RecruitRooms';
import { signingSteps } from './signingTerms';
import SignLease, { signDrawerClasses } from './SignLease';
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
  const draft = useTaskDraft(current?.tab);
  const selection = useRecruitSelection(draft);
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
  const scheduleDenied = !recruitment.hasScheduleAccess(visit);
  const emptySchedule = scheduleDenied
    ? visit
      ? '当前范围没有可查看带看安排的公寓，请核对房间和租约查看权限。'
      : '当前范围没有可查看预订的公寓，请核对房间和租约权限。'
    : visit
      ? '暂无待跟进带看'
      : '暂无待签约预订';
  const add = visit ? 'newVisit' : 'newBooking';
  const schedule = buildSchedule(units, visit, byApt, today);
  const push = (tab: Entry['tab'], row?: ProspectRow) =>
    setTrail((t) => [...t, { tab, row }]);
  const close = () => {
    selection.reset();
    setTrail([]);
    if (task?.view === 'sign') task.close();
    else if (intents[intent] && returnToDirectory) returnToDirectory();
    else if (intents[intent]) void navigate('/recruit', { replace: true });
  };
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

  const canChange =
    !!row && trail.at(-2)?.tab === current?.tab && !trail.at(-2)?.row;
  const choosing = !row || selection.choosing;
  const roomPicker =
    current && manage && choosing ? (
      <RecruitRooms
        mode={picker}
        previous={selection.previous}
        items={pool.filter(
          (u) =>
            can(u.apartmentId, 'lease:manage') &&
            (picker === 'visit' || u.vacant),
        )}
        pick={(unit, value) =>
          selection.pick(row, unit, value, () => {
            if (row)
              setTrail((t) => [
                ...t.slice(0, -1),
                { tab: current.tab, row: unit },
              ]);
            else push(current.tab, unit);
          })
        }
      />
    ) : null;
  const reselect = canChange
    ? {
        picker: roomPicker,
        change: () => selection.choose(true),
        contact: selection.contact,
        update: selection.update,
      }
    : undefined;
  function back() {
    if (draft.previous.current) return draft.previous.current();
    if (selection.choosing) return selection.choose(false);
    if (reselect) return reselect.change();
    if (trail.length === 1 && intents[intent]) draft.leave(close);
    else draft.leave(() => setTrail((t) => t.slice(0, -1)));
  }
  const exit = () => draft.leave(close);
  const formKey =
    current && row
      ? [current.tab, row.room.apartmentId, row.room.roomId].join(':')
      : undefined;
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
              <Notice message={emptySchedule} />
            ) : (
              <Card>
                {schedule.map(({ row, u, person, date, time }) => (
                  <ListRow
                    key={u.id + person.id}
                    icon={visit ? 'Visit' : 'Book'}
                    title={roomCaption(u.apartment, u.room)}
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
          {!recruitment.hasRoomsAccess ? (
            <Notice message="当前范围没有可查看房源的公寓，请核对公寓组合或岗位权限。" />
          ) : (
            <RecruitView
              tab={tab}
              select={selectTab}
              pool={pool}
              pick={(unit) => push('viewingRoom', unit)}
              sign={manage ? () => push('directSign') : undefined}
              schedule={
                scheduleDenied ? (
                  <div className="tw:mt-md">
                    <Notice message={emptySchedule} />
                  </div>
                ) : (
                  <RecruitSchedule
                    emptyMessage={emptySchedule}
                    schedule={schedule}
                    visit={visit}
                    byApt={byApt}
                    onSort={() => setByApartment(!byApt)}
                    onAdd={manage ? () => push(add) : undefined}
                    onOpen={openProspect}
                  />
                )
              }
            />
          )}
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
            key={formKey}
            onEdit={draft.edit}
            reselect={reselect}
            room={row.room}
            today={today}
            booking={row.booking}
            contact={row.booking ?? row.visit}
            visitId={row.visit?.id}
            onBack={back}
            onClose={exit}
            onSigned={() => finish('签约成功')}
          />
        ) : (
          <TaskDrawer
            className={clsx(
              signing && signDrawerClasses,
              choosing && 'tw:short:max-h-dvh',
            )}
            title={taskTitles[current.tab]}
            grouped={
              signing ||
              ['visitDetails', 'bookingDetails', 'viewingRoom'].includes(
                current.tab,
              )
            }
            onClose={exit}
            onBack={
              task || trail.length > 1 ? back : signing ? exit : undefined
            }
            progress={
              signing && manage
                ? { steps: signingSteps, current: 0 }
                : labels && manage
                  ? { steps: labels, current: choosing ? 0 : 1 }
                  : undefined
            }
          >
            {!manage && !row ? (
              <Notice message="当前公寓范围仅可查看房源，安排带看、预订和签约需要租约管理权限。" />
            ) : !row ? (
              roomPicker
            ) : (
              current.tab !== 'directSign' &&
              current.tab !== 'bookingSign' && (
                <ProspectTask
                  view={current.tab}
                  draft={draft}
                  reselect={reselect}
                  key={formKey}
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
