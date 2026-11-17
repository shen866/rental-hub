import { Popup } from 'antd-mobile';
import {
  getMeterReadingsControllerListQueryKey,
  meterReadingsControllerList,
} from '@rental-hub/api-client';
import EntityCard from '../../components/EntityCard';
import EntityMetrics from '../../components/EntityMetrics';
import AsyncContent from '../../components/AsyncContent';
import CardListLoader from '../../components/CardListLoader';
import useCardList from '../../hooks/useCardList';
import { formatDate, formatDateTime } from '../../lib/format';
import layoutStyles from '../../styles/layout.module.css';
import popupStyles from '../../styles/popup.module.css';
import recordStyles from '../../styles/record.module.css';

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
      bodyClassName={`${popupStyles.bottomSheetBody} ${popupStyles.bottomSheetBodyDetail}`}
    >
      <div className={popupStyles.formPopup}>
        <h2 className={popupStyles.popupTitle}>历史抄表记录</h2>
        <AsyncContent
          loading={history.isLoading}
          error={history.isFetchNextPageError ? null : history.error}
          empty={!readings.length}
          emptyDescription="该租约暂无历史抄表记录"
          onRetry={() => void history.refetch()}
        >
          <div className={layoutStyles.entityList}>
            {readings.map((reading) => (
              <EntityCard
                key={reading.id}
                title={`${formatDate(reading.month).slice(0, 7)} · ${reading.meterType === 'WATER' ? '水表' : '电表'}`}
                subtitle={`表号 ${reading.meterCode} · 记录于 ${formatDateTime(reading.createdAt)}`}
              >
                <EntityMetrics
                  items={[
                    {
                      label: '读数',
                      value: `${reading.value} ${reading.meterType === 'WATER' ? '吨' : '度'}`,
                    },
                  ]}
                />
                {reading.note && (
                  <div className={recordStyles.recordRowDescription}>
                    {reading.note}
                  </div>
                )}
                {reading.correctedAt && (
                  <div className={recordStyles.recordRowDescription}>
                    已更正 · {formatDateTime(reading.correctedAt)}
                    {reading.correctionNote
                      ? ` · ${reading.correctionNote}`
                      : ''}
                  </div>
                )}
              </EntityCard>
            ))}
          </div>
        </AsyncContent>
        <CardListLoader query={history} />
      </div>
    </Popup>
  );
}
