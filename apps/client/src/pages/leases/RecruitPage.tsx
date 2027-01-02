import { visitsEnabled } from '../../features';
import { VisitScope } from './prospect/VisitScope';
import { useVisits } from './useVisits';
import { VisitForm } from './prospect/VisitForm';
import { VisitDetails } from './prospect/VisitDetails';
import { VisitFollowUp } from './prospect/VisitFollowUp';
import { VisitMatches } from './prospect/VisitMatches';
import { useDirectoryReturn } from '../../hooks/useDirectoryReturn';
import { useQueryClient } from '@tanstack/react-query';
import { Fragment, useState } from 'react';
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
  Empty,
} from '@rental-hub/ui';
import CashRecovery from '../bills/CashRecovery';
import RoomDetails from '../rooms/RoomDetails';
import type {
  Lead,
  VisitView,
  ProspectTarget,
  ProspectRow,
} from './prospect/prospectData';
import { ProspectTask } from './prospect/ProspectTask';
import { taskTitles } from './prospect/prospectViews';
import { useTaskDraft } from '../../components/business/useTaskDraft';
import { useRecruitSelection } from './useRecruitSelection';
import { RecruitRooms } from './RecruitRooms';
import { signingSteps } from './signingTerms';
import SignLease, { signDrawerClasses } from './SignLease';
import { useRecruitment } from './useRecruitment';
import { availableForViewing, buildSchedule } from './recruitmentRules';
import { RecruitSchedule } from './RecruitSchedule';

type Entry =
  { tab: ProspectTarget; row?: ProspectRow } | { tab: VisitView; lead?: Lead };
const visitTitles: Record<VisitView, string> = {
  newVisit: '预约带看',
  editVisit: '修改带看',
  visitDetails: '带看详情',
  followUp: '带看跟进',
  matches: '匹配房间',
};
function isVisit(entry: Entry): entry is Extract<Entry, { tab: VisitView }> {
  return entry.tab in visitTitles;
}

const intents: Record<string, 'directSign' | 'newBooking' | 'newVisit'> = {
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
};

/** 预约按账号登记，匹配房间后沿用来源联系人办理预订或签约。 */
export default function RecruitPage({
  task,
}: {
  task?: {
    view: 'visits' | 'sign';
    back: () => void;
    close: () => void;
  };
}) {
  const returnToDirectory = useDirectoryReturn();
  const { scope, can, refresh } = useScope();
  const location = useLocation();
  const navigate = useNavigate();
  const requestedView =
    task?.view ?? new URLSearchParams(location.search).get('view');
  const intent =
    !visitsEnabled && (requestedView === 'visit' || requestedView === 'visits')
      ? 'available'
      : requestedView;
  const client = useQueryClient();
  const success = useSuccess();
  const visit = intent === 'visit' || intent === 'visits';
  const [byApt, setByApartment] = useState(false);

  const [trail, setTrail] = useState<Entry[]>(() =>
    intents[intent] ? [{ tab: intents[intent] }] : [],
  );
  const current = trail.at(-1);
  const draft = useTaskDraft(current?.tab);
  const selection = useRecruitSelection(draft);

  const visits = useVisits(visit);
  const standaloneSign = trail[0]?.tab === 'directSign';
  const recruitment = useRecruitment(
    visit && !standaloneSign ? 'visits' : 'inventory',
  );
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
        size="large"
        title={task.view === 'sign' ? '创建租约' : '带看安排'}
        onClose={task.close}
        onBack={task.back}
      >
        {status}
      </Drawer>
    );
  }
  const { today, units } = recruitment;
  const pool = availableForViewing(units);
  if (visit && visits.isLoading)
    return <LoadingState>正在读取预约…</LoadingState>;
  if (visit && visits.error)
    return <Notice error={visits.error} retry={() => void visits.refetch()} />;
  const scheduleDenied = !visits.data?.access;
  const emptySchedule = scheduleDenied
    ? '当前范围没有可查看带看安排的公寓，请核对房间和租约查看权限。'
    : '暂无待跟进带看';
  const schedule = visit
    ? buildSchedule(
        (visits.data?.items ?? [])
          .filter((v) => !v.closedAt)
          .map((visit) => ({ visit })),
        byApt,
        today,
      )
    : [];
  const push = (tab: ProspectTarget, row?: ProspectRow) =>
    setTrail((t) => [...t, { tab, row }]);
  const showVisit = (tab: VisitView, lead?: Lead) =>
    setTrail((t) => [...t, { tab, lead }]);
  const createVisit = () => showVisit('newVisit');
  const close = () => {
    selection.reset();
    setTrail([]);
    if (task?.view === 'sign') task.close();
    else if (intents[intent] && returnToDirectory) returnToDirectory();
    else if (intents[intent])
      void navigate(
        visit ? '/recruit?view=visits' : '/rooms?filter=available',
        {
          replace: true,
        },
      );
  };
  const canSign = scope.apartments.some(
    (a) =>
      can(a.apartmentId, 'room:view') && can(a.apartmentId, 'lease:manage'),
  );
  const manage = visit && !standaloneSign ? visits.data?.manage : canSign;
  function finish(message: string) {
    success(message);
    close();
    void client.invalidateQueries({
      queryKey: visit ? ['operating'] : scope.queryKey,
    });
  }
  const openProspect = (row: Lead) => showVisit('visitDetails', row);
  const prior = trail.at(-2);
  const lead = current && isVisit(current) ? current.lead : undefined;
  const requested = new URLSearchParams(location.search).get('room');
  const row: ProspectRow | undefined =
    (current && !isVisit(current) ? current.row : undefined) ??
    (requested && current?.tab === 'directSign'
      ? pool.find(
          (u) =>
            u.room.roomId === requested &&
            u.vacant &&
            can(u.apartmentId, 'lease:manage'),
        )
      : undefined);

  const canChange =
    !!row &&
    trail.at(-2)?.tab === current?.tab &&
    prior &&
    !isVisit(prior) &&
    !prior.row;
  const choosing = !row || selection.choosing;
  const roomPicker =
    current && !isVisit(current) && manage && choosing ? (
      <RecruitRooms
        previous={selection.previous}
        items={pool.filter(
          (u) => can(u.apartmentId, 'lease:manage') && u.vacant,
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
    current && !isVisit(current) && (!row || prior?.tab === current.tab)
      ? steps[current.tab]
      : undefined;
  const MatchedRooms = trail.some((t) => t.tab === 'matches')
    ? VisitScope
    : Fragment;
  return (
    <>
      {task ? (
        !current && (
          <Drawer
            size="large"
            title="带看安排"
            footer={
              visit &&
              manage && (
                <Button appearance="soft" onClick={createVisit}>
                  预约带看
                </Button>
              )
            }
            onClose={task.close}
            onBack={task.back}
          >
            {scheduleDenied ? (
              <Notice message={emptySchedule} />
            ) : !schedule.length ? (
              <Empty icon="Visit">{emptySchedule}</Empty>
            ) : (
              <Card>
                {schedule.map(({ row, title, person, date, time }) => (
                  <ListRow
                    key={person.id}
                    icon="Visit"
                    title={title}
                    description={person.contactName + ' · ' + date + ' ' + time}
                    tail="带看"
                    onClick={() => openProspect(row)}
                  />
                ))}
              </Card>
            )}
          </Drawer>
        )
      ) : (
        <>
          {visit && canSign && (
            <Button icon="Sign" onClick={() => push('directSign')}>
              直接签约
            </Button>
          )}
          {visit &&
            (scheduleDenied ? (
              <Notice message={emptySchedule} />
            ) : (
              <RecruitSchedule
                emptyMessage={emptySchedule}
                schedule={schedule}
                byApt={byApt}
                onSort={() => setByApartment(!byApt)}
                onAdd={manage ? createVisit : undefined}
                onOpen={openProspect}
              />
            ))}
          {scope.apartments.map((a) => (
            <CashRecovery key={a.membershipId} member={a} />
          ))}
        </>
      )}
      <MatchedRooms>
        {current &&
          (isVisit(current) ? (
            <TaskDrawer
              title={visitTitles[current.tab]}
              grouped={current.tab === 'visitDetails'}
              onClose={exit}
              onBack={task || trail.length > 1 ? back : undefined}
            >
              {current.tab === 'newVisit' || current.tab === 'editVisit' ? (
                manage ? (
                  <VisitForm
                    lead={lead}
                    today={today}
                    finish={finish}
                    onEdit={draft.edit}
                  />
                ) : (
                  <Notice message="预约带看需要房间查看和租约管理权限。" />
                )
              ) : !lead ? (
                <Notice message="请重新选择带看记录。" />
              ) : current.tab === 'visitDetails' ? (
                <VisitDetails
                  lead={lead}
                  go={(view) => showVisit(view, lead)}
                  finish={finish}
                />
              ) : current.tab === 'followUp' ? (
                <VisitFollowUp
                  lead={lead}
                  finish={finish}
                  onEdit={draft.edit}
                />
              ) : (
                <VisitMatches
                  lead={lead}
                  pick={(unit) =>
                    push('viewingRoom', { ...unit, visit: lead.visit })
                  }
                />
              )}
            </TaskDrawer>
          ) : current.tab === 'roomDetails' || current.tab === 'editRoom' ? (
            <RoomDetails
              initialEdit={current.tab === 'editRoom'}
              room={row.room}
              today={today}
              close={back}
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
              closeSigned={close}
            />
          ) : (
            <TaskDrawer
              className={signing ? signDrawerClasses : undefined}
              title={taskTitles[current.tab]}
              grouped={
                signing ||
                ['bookingDetails', 'viewingRoom'].includes(current.tab)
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
                <Notice message="当前公寓范围仅可查看房源，预约带看、预订和签约需要租约管理权限。" />
              ) : !row && requested && current.tab === 'directSign' ? (
                <Notice message="所选房间当前不可签约，请返回房源核对房态和权限。" />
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
                    go={(name) => push(name, row)}
                    close={close}
                    finish={finish}
                  />
                )
              )}
            </TaskDrawer>
          ))}
      </MatchedRooms>
    </>
  );
}
