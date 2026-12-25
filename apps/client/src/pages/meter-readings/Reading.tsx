import type { MeterReadingTaskDto } from '@rental-hub/api-client';
import { Grid } from '../../components/ui';
import { MeterInput } from './MeterInput';

/** 水、电分别使用本表的前后期边界。 */
export function Reading({
  compact,
  task,
  allow,
}: {
  compact: boolean;
  task: MeterReadingTaskDto;
  allow: boolean;
}) {
  return (
    <Grid columns={1} gap={compact ? 'sm' : 'lg'}>
      <MeterInput
        compact={compact}
        meter="water"
        prefix={task.taskId + 'w'}
        previous={task.previousWaterValue}
        next={task.nextWaterValue}
        allow={allow}
      />
      <MeterInput
        compact={compact}
        meter="power"
        prefix={task.taskId + 'p'}
        previous={task.previousPowerValue}
        next={task.nextPowerValue}
        allow={allow}
      />
    </Grid>
  );
}
