import {
  disbursementsControllerReverse,
  type Disbursement,
} from '@rental-hub/api-client';
import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useScope } from '../../auth/useScope';
import { methods, OperatingAction, Reason } from '../../components/business';
import { ActionGrid, type Action, Drawer } from '../../components/ui';
import { money } from '../../lib/money';
import { read } from '../../lib/operations';

type Task = Pick<Action, 'icon' | 'label'> & {
  render: (close: () => void) => ReactNode;
};

/** 原流水和反向流水都保留，禁止二次冲正。 */
export function Paid({
  id,
  row,
  detail = false,
}: {
  detail?: boolean;
  id: string;
  row: Disbursement;
}) {
  const { can, label } = useScope();
  const [detailOpen, setDetailOpen] = useState(false);
  const [reversing, setReversing] = useState(false);
  const summary = (
    <section className="tw:[main_&]:divider-b tw:[main_&]:py-md tw:[main_&:last-child]:border-0">
      <strong className="tw:tabular-nums">
        {money(row.amount)} · {methods[row.method]} ·{' '}
        {new Date(row.paidAt).toLocaleDateString('zh-CN', {
          timeZone: 'Asia/Shanghai',
        })}
      </strong>
      <p>
        {row.note} {row.reversedAt ? '已冲正' : ''}
      </p>
      <small>
        流水 {row.id}
        {row.reversalOfId && ' · 原流水 ' + row.reversalOfId}
      </small>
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
  const detailSubject =
    row.expense?.payee ?? row.expense?.expenseType ?? '付款流水';
  const closeDetail = () => {
    setDetailOpen(false);
    setReversing(false);
  };
  const tasks: Task[] = reversible
    ? [
        {
          label: '冲正付款',
          icon: 'Reset',
          render: (close) => (
            <OperatingAction
              done={close}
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
          ),
        },
      ]
    : [];
  const content = (
    <>
      {summary}
      {reversible && (
        <>
          <ActionGrid
            items={tasks.map(({ icon, label }) => ({
              id: label,
              icon,
              label,
              onClick: () => setReversing(true),
            }))}
          />
          {reversing &&
            createPortal(
              <Drawer
                title="冲正付款"
                onBack={() => setReversing(false)}
                onClose={() => setReversing(false)}
              >
                <div className="tw:grid tw:gap-md tw:wrap-anywhere">
                  <div className="tw:text-caption tw:text-secondary">
                    {reverseSubject}
                  </div>
                  {tasks[0]?.render(() => setReversing(false))}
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
      {summary}
      <ActionGrid
        items={[
          {
            id: 'detail',
            label: '付款详情',
            icon: 'Flow',
            onClick: () => setDetailOpen(true),
          },
        ]}
      />
      {detailOpen &&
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
