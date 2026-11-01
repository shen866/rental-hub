import { Button, List, NoticeBar, SearchBar } from 'antd-mobile';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useMeterReadingsControllerList,
  type MeterReadingResponseDto,
} from '@rental-hub/api-client';
import { Can, PERMISSIONS } from '../../auth/permissions';
import { ListState } from '../../components/UI';
import { useUrlParam } from '../../hooks/useUrlParam';
import { date } from '../../lib/format';
import CorrectReadingForm from './CorrectReadingForm';

const meterText = {
  WATER: { label: '水表', unit: '吨' },
  POWER: { label: '电表', unit: '度' },
} as const;

export default function LeaseMeterReadings({
  leaseId,
  roomId,
}: {
  leaseId: string;
  roomId: string;
}) {
  const navigate = useNavigate();
  const [keyword, setKeyword] = useUrlParam('keyword');
  const [correcting, setCorrecting] = useState<MeterReadingResponseDto | null>(
    null,
  );
  const query = useMeterReadingsControllerList(
    { roomId, pageSize: 1000 },
    { query: { enabled: Boolean(roomId && leaseId) } },
  );
  const leaseReadings = useMemo(
    () =>
      (query.data?.data.items ?? []).filter(
        (reading) => reading.leaseId === leaseId,
      ),
    [leaseId, query.data],
  );
  const readings = useMemo(() => {
    const normalized = keyword.trim().toLowerCase();
    if (!normalized) return leaseReadings;
    return leaseReadings.filter((reading) => {
      const meter = meterText[reading.meterType];
      return `${reading.month}${reading.meterCode}${reading.value}${reading.note ?? ''}${meter.label}`
        .toLowerCase()
        .includes(normalized);
    });
  }, [keyword, leaseReadings]);

  return (
    <>
      <NoticeBar
        color="info"
        content="仅显示当前租约的读数，不包含同房间的其他租约。"
      />
      <div className="lease-meter-actions">
        <SearchBar
          className="soft-search-bar"
          placeholder="搜索月份 / 表号 / 读数"
          value={keyword}
          onChange={setKeyword}
        />
        <Button
          color="primary"
          onClick={() => void navigate(`/meter-readings?leaseId=${leaseId}`)}
        >
          去抄表 / 补录
        </Button>
      </div>
      <div className="list-caption">
        {readings.length} 条读数<span>当前租约</span>
      </div>
      <ListState
        loading={query.isLoading}
        error={query.error}
        empty={!readings.length}
        onRetry={() => void query.refetch()}
        emptyText={keyword ? '没有匹配的读数' : '当前租约暂无抄表记录'}
      />
      <List>
        {readings.map((reading) => {
          const meter = meterText[reading.meterType];
          return (
            <List.Item
              key={reading.id}
              title={`${meter.label} · ${reading.month.slice(0, 7)} · ${reading.value} ${meter.unit}`}
              description={`表计 ${reading.meterCode} · 登记于 ${date(reading.createdAt)}${reading.correctionNote ? ` · ${reading.correctionNote}` : ''}`}
              extra={
                <Can permission={PERMISSIONS.billManage}>
                  <Button size="mini" onClick={() => setCorrecting(reading)}>
                    更正
                  </Button>
                </Can>
              }
            />
          );
        })}
      </List>
      <CorrectReadingForm
        reading={correcting}
        master={false}
        onClose={() => setCorrecting(null)}
        onSaved={() => void query.refetch()}
      />
    </>
  );
}
