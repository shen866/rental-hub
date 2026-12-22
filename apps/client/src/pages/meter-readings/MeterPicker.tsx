import { useState } from 'react';
import { BatchReadingPage } from './BatchReadingPage';
import { SingleReadingPage } from './SingleReadingPage';

/** 从任一入口默认进入单间抄表，批量页返回单间选房。 */
export function MeterPicker({ close }: { close: () => void }) {
  const [batch, setBatch] = useState(false);
  return batch ? (
    <BatchReadingPage close={close} back={() => setBatch(false)} />
  ) : (
    <SingleReadingPage close={close} openBatch={() => setBatch(true)} />
  );
}
