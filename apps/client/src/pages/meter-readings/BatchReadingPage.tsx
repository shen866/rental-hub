import { clsx } from 'clsx';
import type { MeterReadingTaskDto } from '@rental-hub/api-client';
import { useState } from 'react';
import { toggle } from '../../components/business';
import { Button } from '@rental-hub/ui';
import { ReadingWalk } from './ReadingWalk';
import { MeterTask } from './MeterTask';
import { useMeterCandidates } from './useMeterCandidates';
import styles from './MeterPicker.module.css';

/** 批量页跨楼层多选，确认后固定本次录入的任务清单。 */
export function BatchReadingPage(props: {
  close: () => void;
  back: () => void;
}) {
  const candidates = useMeterCandidates();
  const [selection, select] = useState<string[]>([]);
  const [rows, setRows] = useState<MeterReadingTaskDto[]>([]);
  const [editing, edit] = useState(false);
  const chosen = candidates.items.filter(
    (i) => selection.includes(i.id) && !i.disabled,
  );
  const [walking, walk] = useState(false);
  if (walking)
    return (
      <ReadingWalk
        rows={rows}
        close={props.close}
        back={() => {
          walk(false);
          setRows([]);
          select([]);
        }}
      />
    );
  const actions = (
    <div
      className={clsx(
        'tw:flex tw:items-center tw:justify-between tw:gap-sm',
        styles.actions,
      )}
    >
      <small className="tw:max-h-18 tw:overflow-auto">
        已选 {chosen.length} 项 {chosen.length > 0 ? ' · ' : ''}
        {chosen
          .map((i) => i.apartment + ' ' + i.no + ' 应抄月份 ' + i.task.month)
          .join('、')}
      </small>
      <Button
        appearance="soft"
        disabled={!chosen.length || chosen.length !== selection.length}
        onClick={() => {
          setRows(chosen.map((i) => i.task));
          walk(true);
        }}
      >
        连续抄表
      </Button>
      <Button
        disabled={!chosen.length || chosen.length !== selection.length}
        onClick={() => {
          setRows(chosen.map((i) => i.task));
          edit(true);
        }}
      >
        下一步
      </Button>
    </div>
  );

  return (
    <MeterTask
      {...props}
      title="批量抄表"
      candidates={candidates}
      selected={selection}
      onSelect={(id) => select(toggle(selection, id))}
      rows={rows}
      editing={editing}
      previous={() => edit(false)}
      footer={actions}
    />
  );
}
