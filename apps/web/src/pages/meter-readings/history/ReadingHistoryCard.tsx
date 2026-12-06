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

  async function handleDelete(label: string, reading: MeterReadingResponseDto) {
    if (remove.isPending) return;
    if (
      await confirmDeletion(
        `永久删除 ${pair.location} ${formatDate(pair.month).slice(0, 7)} 的${label}读数？`,
        '读数及其换表或回零记录将一起删除。仅最新且未被后续记录使用的读数可删除。',
      )
    )
      remove.mutate({ id: reading.id });
  }

  return (
    <>
      <ActionCard
        aria-label={`${pair.location} ${pair.month} 抄表记录的操作`}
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
        className="@container overflow-hidden card-frame"
        bodyClassName="py-4"
      >
        <article>
          <header className="flex items-start justify-between gap-3 [@container(max-width:280px)]:grid [@container(max-width:280px)]:gap-1">
            <div className="flex flex-wrap items-baseline gap-y-1 gap-x-2 min-w-0">
              <h3>{formatDate(pair.month).slice(0, 7)}</h3>
              <span className="text-ink text-ui-meta font-normal leading-ui-body">
                {pair.location}
              </span>
            </div>
            <time
              className="shrink-0 text-muted text-ui-caption leading-ui-body whitespace-nowrap"
              dateTime={pair.recordedAt}
            >
              {formatDateTime(pair.recordedAt)}
            </time>
          </header>
          <div
            className="grid grid-cols-2 gap-4 mt-3 p-3 rounded-field [background:var(--adm-color-fill-content)]
          [@container(max-width:280px)]:gap-2"
          >
            {utilities.map(({ key, label, unit, reading }) => (
              <div className="min-w-0" key={key}>
                <div className="flex flex-wrap items-baseline gap-1">
                  <span className="shrink-0 meta-text">{label}</span>
                  <span className="min-w-0 text-muted text-ui-caption leading-ui-body [overflow-wrap:anywhere]">
                    {reading?.meterCode ?? '—'}
                  </span>
                </div>
                <strong className="block mt-0.5 text-ui-metric font-semibold leading-ui-display [@container(max-width:280px)]:text-ui-title">
                  {reading?.value ?? '—'}
                  {reading && (
                    <small className="ml-1 text-muted text-ui-caption font-normal">
                      {unit}
                    </small>
                  )}
                </strong>
              </div>
            ))}
          </div>
          {[...new Set(details)].map((detail) => (
            <p className="mt-2 meta-text" key={detail}>
              {detail}
            </p>
          ))}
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
