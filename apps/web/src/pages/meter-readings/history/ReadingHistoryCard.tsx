import { useState } from 'react';
import usePopupTarget from '../../../hooks/usePopupTarget';
import { useAuth } from '../../../auth/AuthContext';
import { hasPermission } from '../../../lib/permissions';
import CorrectReadingPopup from './CorrectReadingPopup';
import ActionCard from '../../../components/ActionCard';
import DescriptionList from '../../../components/DescriptionList/DescriptionList';
import ResponsivePopup from '../../../components/ResponsivePopup/ResponsivePopup';
import type { MeterReadingResponseDto } from '@rental-hub/api-client';
import type { ReadingPair } from './reading-history';
import { formatDate, formatDateTime } from '../../../lib/format';

function correctionDetail(reading?: MeterReadingResponseDto) {
  if (!reading?.correctedAt) return null;
  return `已更正 ${formatDateTime(reading.correctedAt)}${reading.correctionNote ? ` · ${reading.correctionNote}` : ''}`;
}

/** 展示同一物业同一月份的一组成对水电读数。 */
export default function ReadingHistoryCard({ pair }: { pair: ReadingPair }) {
  const { user } = useAuth();
  const [showDetails, setShowDetails] = useState(false);
  const [correcting, setCorrecting] = useState<MeterReadingResponseDto | null>(
    null,
  );
  const [readingToCorrect, correctionTransition] = usePopupTarget(correcting);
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
        className="@container overflow-hidden card-frame border border-solid border-line rounded-ui-card shadow-ui-card"
        bodyClassName="py-4 px-4"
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
                  <span className="shrink-0 text-muted text-ui-meta leading-ui-body">
                    {label}
                  </span>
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
            <p
              className="mt-2 text-muted text-ui-meta leading-ui-body"
              key={detail}
            >
              {detail}
            </p>
          ))}
        </article>
      </ActionCard>
      <ResponsivePopup
        detail
        formLayout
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
      </ResponsivePopup>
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
