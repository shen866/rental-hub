import { type MeterReadingTaskDto } from '@rental-hub/api-client';

import { ReadingFields } from '../../components/business';
import { Grid } from '../../components/ui';
import { Transition } from './Transition';

/** 每项按租约及月份独立命名。 */
export function Reading({
  task,
  allow,
}: {
  task: MeterReadingTaskDto;
  allow: boolean;
}) {
  const key = task.taskId;
  return (
    <>
      <ReadingFields water={key + 'w'} power={key + 'p'} suffix="读数" />
      {allow && (
        <Grid columns={2}>
          <Transition title="水表" prefix={key + 'w'} />
          <Transition title="电表" prefix={key + 'p'} />
        </Grid>
      )}
    </>
  );
}
