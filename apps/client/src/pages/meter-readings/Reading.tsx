import type { MeterReadingTaskDto } from '@rental-hub/api-client';
import { Grid } from '../../components/ui';
import { MeterInput } from './MeterInput';

/** 水、电分别使用本表的前后期边界。 */
export function Reading({
  task,
  allow,
}: {
  task: MeterReadingTaskDto;
  allow: boolean;
}) {
  return (
    <Grid columns={1} gap="lg">
      <MeterInput
        title="水表"
        prefix={task.taskId + 'w'}
        previous={task.previousWaterValue}
        next={task.nextWaterValue}
        allow={allow}
      />
      <MeterInput
        title="电表"
        prefix={task.taskId + 'p'}
        previous={task.previousPowerValue}
        next={task.nextPowerValue}
        allow={allow}
      />
    </Grid>
  );
}
