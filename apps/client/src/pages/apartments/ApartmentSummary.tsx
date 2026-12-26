import type { ReactNode } from 'react';
import type { Apartment } from '@rental-hub/api-client';
import { DetailSummary } from '../../components/business';
import { Tag } from '../../components/ui';

const states = {
  OPERATING: { label: '运营中', tone: 'success' },
  PREPARING: { label: '筹备中', tone: 'warning' },
  CLOSED: { label: '已关闭', tone: 'neutral' },
} as const;

/** 在租和空置分别取自当日房态，筹备、停运等房间不能通过差额算作空置。 */
export function ApartmentSummary({
  name,
  address,
  status,
  actions,
  total,
  occupied,
  vacant,
  floors,
}: {
  name: string;
  address?: string;
  status?: Apartment['status'];
  actions?: ReactNode;
  total?: number;
  occupied?: number;
  vacant?: number;
  floors?: number;
}) {
  const state = status && states[status];
  const rate =
    total && occupied != null
      ? ((occupied / total) * 100).toFixed(1) + '%'
      : undefined;
  return (
    <DetailSummary
      kind="apt"
      icon="Building"
      title={name}
      description={address}
      actions={actions}
      tag={state && <Tag tone={state.tone}>{state.label}</Tag>}
    >
      {total != null && occupied != null && vacant != null && (
        <>
          <div className="tw:mt-lg tw:grid tw:grid-cols-3 tw:text-center tw:tabular-nums">
            {['总房间', '在租', '空置'].map((label, i) => (
              <div
                key={label}
                className="tw:not-first:border-l tw:border-inverse/20"
              >
                <small>{label}</small>
                <strong className="tw:block tw:text-stat tw:leading-[1.25] tw:mt-xs">
                  {[total, occupied, vacant][i]}
                </strong>
              </div>
            ))}
          </div>
          <div className="tw:flex tw:items-center tw:gap-md tw:mt-lg tw:tabular-nums">
            {floors != null && <small>{floors} 个楼层</small>}
            <div className="tw:h-1.5 tw:flex-1 tw:bg-inverse/20 tw:rounded-meter tw:overflow-hidden">
              <i
                className="tw:block tw:bg-inverse tw:h-full"
                style={{ width: rate ?? 0 }}
              />
            </div>
            <small>出租率 {rate ?? '—'}</small>
          </div>
        </>
      )}
    </DetailSummary>
  );
}
