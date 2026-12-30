import { useState } from 'react';
import { Button } from '../../components/ui';
import { RoomMeterRecordsDrawer } from '../rooms/RoomMeterRecordsDrawer';
import { MeterTask } from './MeterTask';
import { useMeterCandidates } from './useMeterCandidates';

/** 单间页点选即进入录入，重新选房时标记上次选择的月份。 */
export function SingleReadingPage({
  close,
  openBatch,
}: {
  close: () => void;
  openBatch: () => void;
}) {
  const candidates = useMeterCandidates();
  const [selected, select] = useState<(typeof candidates.items)[number]>();
  const [editing, edit] = useState(false);
  const [showRecords, setShowRecords] = useState(false);
  const current =
    candidates.items.find((item) => item.id === selected?.id) ?? selected;
  function closeRecords() {
    setShowRecords(false);
  }
  function choose(id: string) {
    const item = candidates.items.find((i) => i.id === id && !i.disabled);
    if (!item) return;
    select(item);
    edit(true);
  }
  return (
    <>
      <MeterTask
        close={close}
        headerAction={
          (editing || candidates.items.some((item) => !item.disabled)) && (
            <Button
              appearance="plain"
              className="tw:justify-self-end tw:w-auto tw:px-0 tw:text-caption tw:text-accent tw:whitespace-nowrap"
              onClick={editing ? () => setShowRecords(true) : openBatch}
            >
              {editing ? '抄表记录' : '批量抄表'}
            </Button>
          )
        }
        single
        title={editing ? '录入读数' : '单间抄表'}
        candidates={candidates}
        selected={selected ? [selected.id] : []}
        onSelect={choose}
        rows={current ? [current.task] : []}
        editing={editing}
        previous={() => edit(false)}
      />
      {showRecords && current && (
        <RoomMeterRecordsDrawer
          room={current.task}
          onBack={closeRecords}
          onClose={closeRecords}
        />
      )}
    </>
  );
}
