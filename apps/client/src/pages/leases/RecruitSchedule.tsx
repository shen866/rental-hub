import { Button, Empty, Grid, Tag, StickyGroup } from '../../components/ui';
import { LeaseCard } from './LeaseCard';
import type { Lead, ProspectRow } from './prospect/prospectData';
import { ScheduleTools } from './ScheduleTools';
import type { buildSchedule } from './recruitmentRules';

export function RecruitSchedule({
  schedule,
  emptyMessage,
  visit,
  byApt,
  onSort,
  onAdd,
  onOpen,
}: {
  emptyMessage: string;
  schedule: ReturnType<typeof buildSchedule>;
  visit: boolean;
  byApt: boolean;
  onSort: () => void;
  onAdd?: () => void;
  onOpen: (row: Lead | ProspectRow) => void;
}) {
  if (!schedule.length)
    return (
      <Empty
        icon={visit ? 'Visit' : 'Book'}
        action={
          onAdd && (
            <div className="tw:mt-md">
              <Button appearance="soft" icon="Add" onClick={onAdd}>
                {visit ? '预约带看' : '新增预订'}
              </Button>
            </div>
          )
        }
      >
        <div>{emptyMessage}</div>
      </Empty>
    );
  return (
    <>
      <ScheduleTools byApt={byApt} visit={visit} sort={onSort} add={onAdd} />
      {Array.from(
        Map.groupBy(schedule, (s) => s.key),
        ([key, group]) => (
          <StickyGroup
            headingClassName="tw:[--group-top:var(--viewbar-height)]"
            key={key}
            title={key}
            count={group.length + (visit ? ' 组带看' : ' 间预订')}
          >
            <div className="tw:mb-card-gap tw:min-w-0">
              <Grid gap="lg">
                {group.map(({ row, title, rent, person, date, time }) => (
                  <LeaseCard
                    key={person.id}
                    title={title}
                    person={person.contactName}
                    term={date + ' ' + time}
                    rent={rent}
                    tag={
                      <Tag compact tone={visit ? 'info' : 'purple'}>
                        {visit ? '待带看' : '已预订'}
                      </Tag>
                    }
                    onClick={() => onOpen(row)}
                  />
                ))}
              </Grid>
            </div>
          </StickyGroup>
        ),
      )}
    </>
  );
}
