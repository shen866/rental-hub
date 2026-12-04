import { useState } from 'react';
import usePopupTarget from '../../../hooks/usePopupTarget';
import { useAuth } from '../../../auth/AuthContext';
import { hasPermission } from '../../../lib/permissions';
import CorrectReadingPopup from './CorrectReadingPopup';
import { Button, Card } from 'antd-mobile';
import type { MeterReadingResponseDto } from '@rental-hub/api-client';
import type { ReadingPair } from './reading-history';
import { formatDate, formatDateTime } from '../../../lib/format';
import styles from './ReadingHistoryCard.module.css';

function correctionDetail(reading?: MeterReadingResponseDto) {
  if (!reading?.correctedAt) return null;
  return `已更正 ${formatDateTime(reading.correctedAt)}${reading.correctionNote ? ` · ${reading.correctionNote}` : ''}`;
}

/** 展示同一物业同一月份的一组成对水电读数。 */
export default function ReadingHistoryCard({ pair }: { pair: ReadingPair }) {
  const { user } = useAuth();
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
    <Card className={styles.readingCard} bodyClassName={styles.readingCardBody}>
      <article>
        <header className={styles.readingHeader}>
          <div className={styles.readingIdentity}>
            <h3>{formatDate(pair.month).slice(0, 7)}</h3>
            <span className={styles.readingLocation}>{pair.location}</span>
          </div>
          <time className={styles.readingTime} dateTime={pair.recordedAt}>
            {formatDateTime(pair.recordedAt)}
          </time>
        </header>
        <div className={styles.readingValues}>
          {utilities.map(({ key, label, unit, reading }) => (
            <div className={styles.utility} key={key}>
              <div className={styles.utilityHeading}>
                <span className={styles.utilityType}>{label}</span>
                <span className={styles.meterCode}>
                  {reading?.meterCode ?? '—'}
                </span>
              </div>
              <strong className={styles.utilityValue}>
                {reading?.value ?? '—'}
                {reading && (
                  <small className={styles.utilityUnit}>{unit}</small>
                )}
              </strong>
              {canCorrect && reading?.meterScope === 'ROOM' && (
                <Button
                  size="small"
                  fill="none"
                  color="primary"
                  onClick={() => setCorrecting(reading)}
                >
                  更正{label}
                </Button>
              )}
            </div>
          ))}
        </div>
        {[...new Set(details)].map((detail) => (
          <p className={styles.readingDetail} key={detail}>
            {detail}
          </p>
        ))}
      </article>
      {readingToCorrect && (
        <CorrectReadingPopup
          reading={readingToCorrect}
          transition={correctionTransition}
          onClose={() => setCorrecting(null)}
        />
      )}
    </Card>
  );
}
