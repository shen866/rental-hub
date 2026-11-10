import { Button, List, Popup } from 'antd-mobile';
import { useState } from 'react';
import {
  useMeterReadingsControllerList,
  type MeterReadingResponseDto,
} from '@rental-hub/api-client';
import { Can, PERMISSIONS } from '../../auth/permissions';
import { ListState } from '../../components/UI';
import { date } from '../../lib/format';
import CorrectReadingForm from './CorrectReadingForm';

/** 按房间或拿房合同读取历史读数，并提供单条更正入口。 */
export default function MeterHistorySheet({
  roomId,
  masterLeaseId,
  open,
  onClose,
  onChanged,
}: {
  roomId?: string;
  masterLeaseId?: string;
  open: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [correcting, setCorrecting] = useState<MeterReadingResponseDto | null>(
    null,
  );
  const query = useMeterReadingsControllerList(
    { roomId, masterLeaseId, pageSize: 100 },
    { query: { enabled: open && !!(roomId || masterLeaseId) } },
  );
  const readings = query.data?.data.items ?? [];
  return (
    <Popup
      visible={open}
      onMaskClick={onClose}
      className="form-popup"
      bodyClassName="form-popup-body"
    >
      <div className="popup-title">
        <div>
          <span>HISTORY</span>
          <h2>历史读数</h2>
        </div>
        <Button fill="none" onClick={onClose}>
          关闭
        </Button>
      </div>
      <ListState
        loading={query.isLoading}
        error={query.error}
        empty={!readings.length}
        onRetry={() => void query.refetch()}
      />
      <List>
        {readings.map((reading) => (
          <List.Item
            key={reading.id}
            description={`${reading.meterType === 'WATER' ? '水表' : '电表'} · 读数 ${reading.value} · ${date(reading.createdAt)}${reading.correctionNote ? ` · ${reading.correctionNote}` : ''}`}
            extra={
              <Can
                permission={
                  masterLeaseId
                    ? PERMISSIONS.masterLeaseManage
                    : PERMISSIONS.billManage
                }
              >
                <Button size="mini" onClick={() => setCorrecting(reading)}>
                  更正
                </Button>
              </Can>
            }
          >
            {reading.month.slice(0, 7)}
          </List.Item>
        ))}
      </List>
      <CorrectReadingForm
        reading={correcting}
        master={!!masterLeaseId}
        onClose={() => setCorrecting(null)}
        onSaved={() => {
          void query.refetch();
          onChanged();
        }}
      />
    </Popup>
  );
}
