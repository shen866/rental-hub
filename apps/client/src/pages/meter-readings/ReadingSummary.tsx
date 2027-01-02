import {
  meterReadingsControllerRemove,
  meterReadingsControllerCorrect,
  type MeterReadingResponseDto,
} from '@rental-hub/api-client';
import { useState } from 'react';
import { useScope } from '../../auth/useScope';
import {
  DeleteRecord,
  OperatingAction,
  Reason,
} from '../../components/business';
import { Button, Drawer, Flex, TextInput } from '@rental-hub/ui';
import { read } from '@rental-hub/frontend/read';

type Reading = MeterReadingResponseDto & {
  usage: number | null;
  latest: boolean;
};

/** 单条表计展示和更正共用同一条原始记录。 */
export function ReadingSummary({
  id,
  reading: m,
}: {
  id: string;
  reading: Reading;
}) {
  const { can, label } = useScope();
  const [editing, edit] = useState(false);
  const allowed = can(id, 'bill:adjust') && !m.transition;
  const water = m.meterType === 'WATER';
  const name = water ? '水表' : '电表';
  const unit = water ? '吨' : '度';
  return (
    <section className="tw:divider-t tw:py-xs tw:wrap-anywhere">
      <div className="tw:grid tw:grid-cols-[1fr_1fr_1fr_2.5rem] tw:items-center tw:gap-xs tw:text-label">
        <div className="tw:min-w-0">
          <strong className="tw:text-label">{name}</strong>
          {m.correctedAt && (
            <span className="tw:block tw:text-caption tw:text-secondary">
              已更正
            </span>
          )}
        </div>
        <span className="tw:text-right">
          <span className="tw:sr-only">读数 </span>
          {m.value} {unit}
        </span>

        <strong className="tw:text-right">
          <span className="tw:sr-only">用量 </span>{' '}
          <span
            className={
              m.usage == null
                ? 'tw:text-secondary'
                : m.usage < 0
                  ? 'tw:text-error-fg'
                  : 'tw:text-accent'
            }
          >
            {m.usage == null
              ? '—'
              : m.usage < 0
                ? '读数倒退'
                : m.usage + ' ' + unit}
          </span>
        </strong>
        {allowed && (
          <Button
            appearance="link"
            className="tw:shrink-0 tw:justify-self-end"
            aria-label={'更正' + name + '读数'}
            onClick={() => edit(true)}
          >
            更正
          </Button>
        )}
      </div>
      {m.transition && (
        <p>
          {m.transition.kind === 'RESET' ? '回零' : '换表'} ·{' '}
          {m.transition.oldFinalValue} → {m.transition.newInitialValue} ·{' '}
          {m.transition.reason}。衔接记录不支持直接更正。
        </p>
      )}
      {m.note && <p>{m.note}</p>}
      {m.correctionNote && <p>更正原因 {m.correctionNote}</p>}

      {m.latest && (
        <DeleteRecord
          standalone
          apartmentId={id}
          title={'删除' + name + '读数'}
          subject={[
            m.roomNo,
            m.month.slice(0, 7),
            name,
            m.meterCode,
            m.value + unit,
          ].join(' · ')}
          target={m.id}
          impact="仅可删除最新且未用于出账、结算或导入交接的读数。"
          remove={(r) => meterReadingsControllerRemove(m.id, r)}
        />
      )}
      {allowed && editing && (
        <Drawer
          title="更正读数"
          grouped
          onClose={() => edit(false)}
          onBack={() => edit(false)}
        >
          <Flex direction="column" gap="card-gap" className="tw:tabular-nums">
            <strong>
              {label(id, m.apartmentName ?? undefined)} · {m.roomNo} ·{' '}
              {m.month.slice(0, 7)}
            </strong>
            <p>
              {name} {m.meterCode} · 原读数 {m.value} {unit}
            </p>
            <OperatingAction
              key={m.id}
              id={id}
              title="确认更正"
              done={() => edit(false)}
              run={(f, r) =>
                meterReadingsControllerCorrect(
                  m.id,
                  {
                    value: Number(read(f, 'value')),
                    reason: read(f, 'reason'),
                  },
                  r,
                )
              }
            >
              <TextInput
                decimal
                required
                label="正确示数"
                name="value"
                defaultValue={m.value}
                min={0}
              />
              <Reason />
              <small className="tw:text-secondary">
                更正后将重新计算受影响的账单。
              </small>
            </OperatingAction>
          </Flex>
        </Drawer>
      )}
    </section>
  );
}
