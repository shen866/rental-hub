import type { MeterReadingTaskDto } from '@rental-hub/api-client';
import { useState } from 'react';
import { Button, Card } from '@rental-hub/ui';
import { TaskDrawer } from '../../components/business';
import { Batch } from './Batch';

const order = new Intl.Collator('zh-CN', { numeric: true });
type Task = MeterReadingTaskDto;
export function ReadingWalk({
  rows,
  close,
  back,
}: {
  rows: Task[];
  close: () => void;
  back: () => void;
}) {
  const [queue, setQueue] = useState(() =>
    rows.toSorted(
      (a, b) =>
        a.apartmentId.localeCompare(b.apartmentId) ||
        order.compare(String(a.floor ?? ''), String(b.floor ?? '')) ||
        order.compare(a.roomNo, b.roomNo) ||
        a.month.localeCompare(b.month),
    ),
  );
  const [skipped, skip] = useState<Task[]>([]);
  const [unknown, check] = useState<Task[]>([]);
  const [saved, save] = useState(0);
  const current = queue[0];
  function advance(result: 'saved' | 'skip' | 'unknown') {
    if (result === 'saved') save((n) => n + 1);
    else if (result === 'skip') skip((items) => [...items, current]);
    else check((items) => [...items, current]);
    setQueue((items) => items.slice(1));
  }
  return (
    <TaskDrawer grouped title="连续抄表" onClose={close}>
      <Card stack>
        <strong>
          已保存 {saved} / {rows.length} · 跳过 {skipped.length} · 待核对{' '}
          {unknown.length}
        </strong>
        {current ? (
          <small>
            {current.floor == null ? '未分层' : current.floor + ' 楼'} ·
            跳过不保存输入，退出后可从剩余待抄任务继续。
          </small>
        ) : (
          <>
            {unknown.map((t) => (
              <p key={t.taskId}>
                {t.apartmentName} · {t.roomNo} · {t.month}{' '}
                结果未知，请先核对抄表记录，勿重复提交。
              </p>
            ))}
            {skipped.map((t) => (
              <p key={t.taskId}>
                {t.apartmentName} · {t.roomNo} · {t.month} 已跳过
              </p>
            ))}
            {skipped.length > 0 && (
              <Button
                onClick={() => {
                  setQueue(skipped);
                  skip([]);
                }}
              >
                继续抄遗漏项
              </Button>
            )}
            <small>请在账单中核对出账结果。</small>
            <Button appearance="soft" onClick={unknown.length ? close : back}>
              {unknown.length ? '结束并核对记录' : '返回选房'}
            </Button>
          </>
        )}
      </Card>
      {current && (
        <Batch
          key={current.apartmentId + current.taskId}
          rows={[current]}
          skip={(uncertain) => advance(uncertain ? 'unknown' : 'skip')}
          complete={() => advance('saved')}
        />
      )}
    </TaskDrawer>
  );
}
