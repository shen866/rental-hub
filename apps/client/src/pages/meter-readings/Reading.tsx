import type { MeterReadingTaskDto } from '@rental-hub/api-client';
import { Grid } from '@rental-hub/ui';
import { MeterInput } from './MeterInput';

/** 水、电分别使用本表的前后期边界。 */
export function Reading({
  single,
  task,
  allow,
  onEdit,
}: {
  single: boolean;
  task: MeterReadingTaskDto;
  allow: boolean;
  onEdit: () => void;
}) {
  return (
    <Grid columns={1} gap={single ? 'sm' : 'lg'}>
      {task.currentWaterValue != null ? (
        <div>
          水表已抄 · {task.currentWaterValue}
          {!single && (
            <input
              type="hidden"
              name={task.taskId + 'w'}
              value={task.currentWaterValue}
            />
          )}
        </div>
      ) : (
        <MeterInput
          single={single}
          meter="water"
          prefix={task.taskId + 'w'}
          previous={task.previousWaterValue}
          next={task.nextWaterValue}
          allow={allow}
          onEdit={onEdit}
        />
      )}
      {task.currentPowerValue != null ? (
        <div>
          电表已抄 · {task.currentPowerValue}
          {!single && (
            <input
              type="hidden"
              name={task.taskId + 'p'}
              value={task.currentPowerValue}
            />
          )}
        </div>
      ) : (
        <MeterInput
          single={single}
          meter="power"
          prefix={task.taskId + 'p'}
          previous={task.previousPowerValue}
          next={task.nextPowerValue}
          allow={allow}
          onEdit={onEdit}
        />
      )}
    </Grid>
  );
}
