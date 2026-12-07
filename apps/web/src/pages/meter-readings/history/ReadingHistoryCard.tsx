import { useState } from 'react';
import { Button, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import usePopupTarget from '../../../hooks/usePopupTarget';
import { useAuth } from '../../../auth/AuthContext';
import { hasPermission } from '../../../lib/permissions';
import CorrectReadingPopup from './CorrectReadingPopup';
import ActionCard from '../../../components/ActionCard';
import DescriptionList from '../../../components/DescriptionList/DescriptionList';
import RecordDetailOverlay from '../../../components/RecordDetailOverlay';
import {
  useMeterReadingsControllerRemove,
  type MeterReadingResponseDto,
} from '@rental-hub/api-client';
import type { ReadingPair } from './reading-history';
import { confirmDeletion } from '../../../lib/confirm-deletion';
import {
  formatDate,
  formatDateTime,
  getErrorMessage,
} from '../../../lib/format';

function correctionDetail(reading?: MeterReadingResponseDto) {
  if (!reading?.correctedAt) return null;
  return `已更正 ${formatDateTime(reading.correctedAt)}${reading.correctionNote ? ` · ${reading.correctionNote}` : ''}`;
}

/** 展示同一物业同一月份的一组成对水电读数。 */
export default function ReadingHistoryCard({ pair }: { pair: ReadingPair }) {
  const { user } = useAuth();
  const cache = useQueryClient();
  const [showDetails, setShowDetails] = useState(false);
  const [correcting, setCorrecting] = useState<MeterReadingResponseDto | null>(
    null,
  );
  const [readingToCorrect, correctionTransition] = usePopupTarget(correcting);
  const remove = useMeterReadingsControllerRemove({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '读数已删除' });
        await cache.invalidateQueries();
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const canDelete = hasPermission(user, 'data:purge');
  const canCorrect = hasPermission(user, 'bill:adjust');
  const utilities = [
    { key: 'water', label: '水表', unit: '吨', reading: pair.water },
    { key: 'power', label: '电表', unit: '度', reading: pair.power },
  ];
  const details = [
    pair.water?.note,
    pair.power?.note,
    correctionDetail(pair.water),
    correctionDetail(pair.power),
  ].filter((detail): detail is string => Boolean(detail));
  const month = formatDate(pair.month).slice(0, 7);

  async function handleDelete(label: string, reading: MeterReadingResponseDto) {
    if (remove.isPending) return;
    if (
      await confirmDeletion(
        `永久删除 ${pair.location} ${month} 的${label}读数？`,
        '读数及其换表或回零记录将一起删除。仅最新且未被后续记录使用的读数可删除。',
      )
    )
      remove.mutate({ id: reading.id });
  }

  return (
    <>
      <ActionCard
        aria-label={`${pair.location} ${month} 抄表记录的操作`}
        onView={() => setShowDetails(true)}
        actions={utilities.flatMap(({ key, label, reading }) =>
          canCorrect && reading?.meterScope === 'ROOM'
            ? [
                {
                  key,
                  text: `更正${label}`,
                  onClick: () => setCorrecting(reading),
                },
              ]
            : [],
        )}
        className="overflow-hidden card-frame"
        bodyClassName="py-2"
      >
        <article>
          <header className="flex flex-wrap items-baseline justify-between gap-x-2">
            <h3>{month}</h3>
            <time className="meta-text" dateTime={pair.recordedAt}>
              {formatDateTime(pair.recordedAt)}
            </time>
          </header>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {utilities.map(({ key, label, unit, reading }) => (
              <div
                className="flex flex-wrap items-baseline gap-x-1.5"
                key={key}
              >
                <span className="meta-text">{label}</span>
                <strong>{reading?.value ?? '—'}</strong>
                {reading && <span className="meta-text">{unit}</span>}
              </div>
            ))}
          </div>
        </article>
      </ActionCard>
      <RecordDetailOverlay
        compact
        label="抄表记录详情"
        visible={showDetails}
        onClose={() => setShowDetails(false)}
      >
        <DescriptionList
          items={[
            { label: '物业', value: pair.location },
            { label: '抄表月份', value: pair.month },
            { label: '记录时间', value: formatDateTime(pair.recordedAt) },
            ...utilities.map(({ label, unit, reading }) => ({
              label,
              value: reading
                ? `${reading.meterCode || '表号未知'} · ${reading.value} ${unit}`
                : '—',
            })),
            ...(details.length
              ? [
                  {
                    label: '备注与更正',
                    value: [...new Set(details)].join('；'),
                  },
                ]
              : []),
          ]}
        />
        {canDelete && (
          <div className="card-actions">
            {utilities.map(
              ({ key, label, reading }) =>
                reading && (
                  <Button
                    key={key}
                    size="small"
                    fill="solid"
                    color="danger"
                    disabled={remove.isPending}
                    loading={
                      remove.isPending && remove.variables?.id === reading.id
                    }
                    onClick={() => void handleDelete(label, reading)}
                  >
                    删除{label}读数
                  </Button>
                ),
            )}
          </div>
        )}
      </RecordDetailOverlay>
      {readingToCorrect && (
        <CorrectReadingPopup
          reading={readingToCorrect}
          transition={correctionTransition}
          onClose={() => setCorrecting(null)}
        />
      )}
    </>
  );
}
