import { useState } from 'react';
import { HistogramOutline } from 'antd-mobile-icons';
import { useParams } from 'react-router-dom';
import {
  useDashboardControllerSummary,
  type StatementCountDto,
  type RoomCountDto,
  type LeaseCountDto,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import CompactTaskOverlay from '../../components/CompactTaskOverlay';
import MonthField from '../../components/MonthField';
import usePageState from '../../hooks/usePageState';
import DashboardRooms from './DashboardRooms';
import DashboardLeases, { type LeaseActivity } from './DashboardLeases';
import DashboardStatements from './DashboardStatements';

type Props =
  | { title: '房间'; onSelect: (status: RoomCountDto['status']) => void }
  | {
      title: '租约';
      onSelect: (
        status?: LeaseCountDto['status'],
        activity?: LeaseActivity,
      ) => void;
    }
  | {
      title: '账单';
      onSelect: (view: StatementCountDto['view'], month?: string) => void;
    };

/** 按需查看当前公寓的全量分布。选择某项后由所在列表应用条件，保持路由不变。 */
export default function ApartmentStatistics(props: Props) {
  const { propertyId } = useParams();
  const [open, setOpen] = useState(false);
  const [month, setMonth] = usePageState('statisticsMonth', '');
  const query = useDashboardControllerSummary(
    { apartmentId: propertyId, billingMonth: month || undefined },
    { query: { enabled: open } },
  );
  const { rooms, leases, statements } = query.data?.data ?? {};
  const label = props.title + '统计';

  return (
    <>
      <button
        type="button"
        className="page-header-tool"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <HistogramOutline aria-hidden="true" />
        统计
      </button>
      <CompactTaskOverlay
        label={label}
        visible={open}
        onClose={() => setOpen(false)}
      >
        {props.title === '账单' && (
          <div className="flex flex-wrap items-center justify-between mb-2">
            <span className="text-ui-secondary text-muted">交租月</span>
            {month && (
              <button
                type="button"
                className="min-h-11 ms-auto text-brand-ink bg-transparent border-0"
                onClick={() => setMonth('')}
              >
                全部月份
              </button>
            )}
            <MonthField
              appearance="borderless"
              label={month ? '交租月' : '全部月份'}
              value={month}
              onChange={setMonth}
            />
          </div>
        )}
        <AsyncContent
          loading={query.isLoading}
          error={query.error}
          onRetry={() => void query.refetch()}
        >
          {props.title === '房间' && rooms && (
            <DashboardRooms
              rooms={rooms}
              onSelect={(status) => {
                props.onSelect(status);
                setOpen(false);
              }}
            />
          )}
          {props.title === '租约' && leases && (
            <DashboardLeases
              leases={leases}
              onSelect={(status, activity) => {
                props.onSelect(status, activity);
                setOpen(false);
              }}
            />
          )}
          {props.title === '账单' && statements && (
            <DashboardStatements
              statements={statements}
              onSelect={(view) => {
                props.onSelect(view, month || undefined);
                setOpen(false);
              }}
            />
          )}
        </AsyncContent>
      </CompactTaskOverlay>
    </>
  );
}
