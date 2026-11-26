import { usePermission } from '../../auth/AuthContext';
import { useMemo } from 'react';
import { Select, Space, Typography } from 'antd';
import type { ReactNode } from 'react';
import { useApartmentsControllerListOptions } from '@rental-hub/api-client';
import { DICTIONARY_PAGE_SIZE } from '../../constants/pagination';

/** 出账窗口可选项：未来 N 天（N=1 表示明天出账） */
export const UPCOMING_DAY_OPTIONS = [1, 2, 3, 4, 5, 6, 7];

/** 默认展示未来 5 天内出账的任务 */
export const DEFAULT_UPCOMING_DAYS = 5;

interface MeterTaskFilterBarProps {
  /** 出账窗口天数，null 表示只看已到期/逾期任务 */
  upcomingDays: number | null;
  onUpcomingDaysChange: (days: number | null) => void;
  /** 公寓筛选，undefined 表示全部公寓 */
  apartmentId?: string;
  onApartmentIdChange: (apartmentId: string | undefined) => void;
  /** 右侧操作区（如分表 Tab 的批量录入读数按钮） */
  extra?: ReactNode;
}

/**
 * 抄表任务筛选栏：出账窗口 + 公寓，置于 Tab 栏之下、任务表格之上。
 * 分表/总表两个 Tab 页面级独立，各自持有筛选状态、互不共享。
 */
export function MeterTaskFilterBar({
  upcomingDays,
  onUpcomingDaysChange,
  apartmentId,
  onApartmentIdChange,
  extra,
}: MeterTaskFilterBarProps) {
  const canViewApartments = usePermission()('apartment:view');
  const { data: apartmentsData } = useApartmentsControllerListOptions(
    {
      pageSize: DICTIONARY_PAGE_SIZE,
    },
    { query: { enabled: canViewApartments } },
  );
  const apartmentOptions = useMemo(
    () =>
      (apartmentsData?.data?.items ?? []).map((apartment) => ({
        value: apartment.id,
        label: apartment.name,
      })),
    [apartmentsData],
  );

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        flexWrap: 'wrap',
      }}
    >
      <Space size={8}>
        <Typography.Text type="secondary">出账窗口</Typography.Text>
        <Select<number | null>
          value={upcomingDays}
          onChange={onUpcomingDaysChange}
          style={{ width: 132 }}
          options={[
            { value: null, label: '已到期' },
            ...UPCOMING_DAY_OPTIONS.map((days) => ({
              value: days,
              label: `未来 ${days} 天`,
            })),
          ]}
        />
      </Space>
      {canViewApartments && (
        <Select
          allowClear
          placeholder="请选择公寓"
          style={{ width: 160 }}
          options={apartmentOptions}
          value={apartmentId}
          onChange={onApartmentIdChange}
        />
      )}
      {extra && <Space style={{ marginLeft: 'auto' }}>{extra}</Space>}
    </div>
  );
}
