import { useState } from 'react';
import {
  Button,
  Card,
  Choice,
  Drawer,
  Empty,
  FormItem,
  Pager,
} from '@rental-hub/ui';
import { ReferenceNumber } from '../../components/business/ReferenceNumber';
import { money } from '../../lib/money';
import { Evidence } from './Evidence';
import { Source, type Entry } from './Source';
import { columns } from './journalMetrics';

const size = 20;
export function JournalDetails({
  entries,
  category,
  select,
  disabled,
}: {
  entries: Entry[];
  category?: string;
  select?: (value: string) => void;
  disabled: boolean;
}) {
  const [page, go] = useState(1);
  const [entry, open] = useState<Entry>();
  const current = Math.min(page, Math.max(1, Math.ceil(entries.length / size)));
  return (
    <>
      {select && (
        <FormItem label="经营明细">
          <Choice
            label="经营明细"
            value={category}
            disabled={disabled}
            onChange={select}
            options={[
              { value: '', label: '全部明细' },
              ...['现金流水', ...Object.keys(columns)].map((k) => ({
                value: k,
                label: k,
              })),
            ]}
          />
        </FormItem>
      )}
      {entries.length ? (
        <>
          <Card flush className="tw:tabular-nums">
            {entries.slice((current - 1) * size, current * size).map((e, i) => (
              <div
                key={i}
                className="tw:grid tw:grid-cols-[minmax(0,1fr)_auto] tw:desktop:grid-cols-[1fr_2fr_auto] tw:gap-x-md tw:items-center tw:py-md tw:divider-b tw:wrap-anywhere"
              >
                <strong>
                  {e.category} · {money(e.amount)}
                </strong>
                <small className="tw:max-desktop:row-start-2">
                  <span className="tw:block tw:text-text">
                    {[e.name, e.subject].filter(Boolean).join(' · ')}
                  </span>
                  {e.day}
                </small>
                {(e.sourceId || e.evidenceId) && (
                  <Button
                    appearance="link"
                    disabled={disabled}
                    className="tw:max-desktop:row-start-1 tw:max-desktop:col-start-2 tw:max-desktop:row-span-2"
                    onClick={() => open(e)}
                  >
                    {e.evidenceId ? '查看依据' : '查看原单'}
                  </Button>
                )}
              </div>
            ))}
          </Card>
          <Pager
            page={current}
            size={size}
            total={entries.length}
            onPageChange={go}
          />
        </>
      ) : (
        <Empty
          action={
            category &&
            select && (
              <Button
                appearance="link"
                disabled={disabled}
                onClick={() => select('')}
              >
                查看全部明细
              </Button>
            )
          }
        >
          <p>本账期暂无{category || '经营'}明细</p>
        </Empty>
      )}
      {entry && (
        <Drawer
          title={entry.name + ' · ' + entry.category}
          onClose={() => open(undefined)}
        >
          <div className="tw:mb-md tw:pb-md tw:divider-b tw:tabular-nums tw:wrap-anywhere">
            <strong>
              {entry.subject && entry.subject + ' · '}
              {entry.day} · 计入月报 {money(entry.amount)}
            </strong>
            {entry.transactionId &&
              (entry.transactionId !== entry.sourceId ||
                entry.sourceType === 'bill') && (
                <ReferenceNumber
                  label="流水或单据编号"
                  value={entry.transactionId}
                />
              )}
          </div>
          {entry.evidenceId && entry.sourceType ? (
            <Evidence
              id={entry.id}
              item={entry.evidenceId}
              kind={entry.sourceType}
            />
          ) : (
            <Source entry={entry} />
          )}
        </Drawer>
      )}
    </>
  );
}
