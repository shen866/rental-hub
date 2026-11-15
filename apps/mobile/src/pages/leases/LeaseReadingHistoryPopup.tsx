import { Popup } from 'antd-mobile';
import {
  getMeterReadingsControllerListQueryKey,
  meterReadingsControllerList,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import CardListLoader from '../../components/CardListLoader';
import useCardList from '../../hooks/useCardList';
import { formatDate, formatDateTime } from '../../lib/format';

/** 展示该租约全部历史读数及最近更正信息，按页滚动加载。 */
export default function LeaseReadingHistoryPopup({
  leaseId,
  onClose,
}: {
  leaseId: string;
  onClose: () => void;
}) {
  const history = useCardList(
    meterReadingsControllerList,
    getMeterReadingsControllerListQueryKey,
    { leaseId, pageSize: 20 },
  );
  const readings = history.data?.data.items ?? [];
  return (
    <Popup
      visible
      onClose={onClose}
      onMaskClick={onClose}
      showCloseButton
      destroyOnClose
      bodyClassName="bottom-sheet-body bottom-sheet-body-detail"
    >
      <div className="form-popup">
        <h2 className="popup-title">历史抄表记录</h2>
        <AsyncContent
          loading={history.isLoading}
          error={history.isFetchNextPageError ? null : history.error}
          empty={!readings.length}
          emptyDescription="该租约暂无历史抄表记录"
          onRetry={() => void history.refetch()}
        >
          <div className="record-list">
            {readings.map((reading) => (
              <article className="record-row" key={reading.id}>
                <div className="record-row-main">
                  <strong>
                    {formatDate(reading.month).slice(0, 7)} ·{' '}
                    {reading.meterType === 'WATER' ? '水表' : '电表'}
                  </strong>
                  <strong>
                    {reading.value}{' '}
                    {reading.meterType === 'WATER' ? '吨' : '度'}
                  </strong>
                </div>
                <div className="record-row-description">
                  表号 {reading.meterCode} · 记录于{' '}
                  {formatDateTime(reading.createdAt)}
                </div>
                {reading.note && (
                  <div className="record-row-description">{reading.note}</div>
                )}
                {reading.correctedAt && (
                  <div className="record-row-description">
                    已更正 · {formatDateTime(reading.correctedAt)}
                    {reading.correctionNote
                      ? ` · ${reading.correctionNote}`
                      : ''}
                  </div>
                )}
              </article>
            ))}
          </div>
        </AsyncContent>
        <CardListLoader query={history} />
      </div>
    </Popup>
  );
}
