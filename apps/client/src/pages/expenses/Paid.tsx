import {
  disbursementsControllerReverse,
  type Disbursement,
} from '@rental-hub/api-client';
import { ReferenceNumber } from '../../components/business/ReferenceNumber';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useScope } from '../../auth/useScope';
import { methods, OperatingAction, Reason } from '../../components/business';
import { ActionGrid, Drawer, ListRow } from '../../components/ui';
import { money } from '../../lib/money';
import { read } from '../../lib/read';

/** 原流水和反向流水都保留，禁止二次冲正。 */
export function Paid({
  id,
  row,
  detail = false,
  inspect,
}: {
  detail?: boolean;
  inspect?: () => void;
  id: string;
  row: Disbursement;
}) {
  const { can, label } = useScope();
  const [view, setView] = useState<'summary' | 'detail' | 'reverse'>('summary');
  const date = new Date(row.paidAt).toLocaleDateString('zh-CN', {
    timeZone: 'Asia/Shanghai',
  });
  const summary = (
    <section className="tw:[main_&]:divider-b tw:[main_&]:py-md tw:[main_&:last-child]:border-0">
      <strong className="tw:tabular-nums">
        {money(row.amount)} · {methods[row.method]} · {date}
      </strong>
      <p>
        {row.note} {row.reversedAt ? '已冲正' : ''}
      </p>
      <ReferenceNumber label="付款流水编号" value={row.id} />
      {row.reversalOfId && (
        <ReferenceNumber label="原流水编号" value={row.reversalOfId} />
      )}
    </section>
  );
  const reversible =
    row.amount > 0 &&
    !row.reversalOfId &&
    !row.reversedAt &&
    can(id, 'disbursement:correct');
  const reverseSubject = (
    <>
      {label(id)} · 付款 {money(row.amount)} · {methods[row.method]} · 流水{' '}
      {row.id}
    </>
  );
  const subject =
    row.expense?.expenseCategory || row.expense?.expenseType || '付款流水';
  const detailSubject = [label(id), subject, row.expense?.payee]
    .filter(Boolean)
    .join(' · ');
  const closeDetail = () => {
    setView('summary');
  };
  const back = () => setView('detail');
  const content = (
    <>
      {summary}
      {inspect && (
        <ListRow
          icon="Outgo"
          title="查看原应付"
          onClick={() => {
            closeDetail();
            inspect();
          }}
        />
      )}
      {reversible && (
        <>
          <ActionGrid
            items={[
              {
                id: 'reverse',
                icon: 'Reset',
                label: '冲正付款',
                onClick: () => setView('reverse'),
              },
            ]}
          />
          {view === 'reverse' &&
            createPortal(
              <Drawer title="冲正付款" onBack={back} onClose={back}>
                <div className="tw:grid tw:gap-md tw:wrap-anywhere">
                  <div className="tw:text-caption tw:text-secondary">
                    {reverseSubject}
                  </div>
                  <OperatingAction
                    done={back}
                    id={id}
                    posting={['冲正付款', row.id, row.amount]}
                    title="确认冲正付款"
                    confirm="确认整笔冲正？原付款会保留。"
                    run={(f, r) =>
                      disbursementsControllerReverse(
                        row.id,
                        { note: read(f, 'reason') },
                        r,
                      )
                    }
                  >
                    <Reason />
                  </OperatingAction>
                </div>
              </Drawer>,
              document.body,
            )}
        </>
      )}
    </>
  );

  return detail ? (
    content
  ) : (
    <>
      <ListRow
        title={subject}
        description={[
          date,
          methods[row.method],
          row.reversedAt ? '已冲正' : row.reversalOfId ? '冲正流水' : '',
        ]
          .filter(Boolean)
          .join(' · ')}
        tail={<span className="tw:tabular-nums">{money(row.amount)}</span>}
        onClick={() => setView('detail')}
      />
      {view !== 'summary' &&
        createPortal(
          <Drawer title="付款详情" onBack={closeDetail} onClose={closeDetail}>
            <div className="tw:grid tw:gap-md tw:wrap-anywhere">
              <div className="tw:text-caption tw:text-secondary">
                {detailSubject}
              </div>
              {content}
            </div>
          </Drawer>,
          document.body,
        )}
    </>
  );
}
