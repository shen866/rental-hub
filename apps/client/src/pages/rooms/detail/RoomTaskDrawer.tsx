import { Notice, TaskDrawer } from '../../../components/business';
import type { RoomPageProps, RoomTask } from './roomViews';

/** 普通房间任务共用抽屉外观和查询重试入口。 */
export function RoomTaskDrawer({
  task,
  ...props
}: RoomPageProps & { task: RoomTask }) {
  const { Content, title, root, grouped, progress } = task;
  const { failed } = props.data;
  return (
    <TaskDrawer
      title={title}
      grouped={grouped}
      progress={progress}
      onClose={props.close}
      onBack={root ? undefined : props.back}
    >
      {failed && (
        <Notice
          error={failed.error}
          busy={failed.isFetching}
          retry={() => void failed.refetch()}
        />
      )}
      <Content key={title} {...props} />
    </TaskDrawer>
  );
}
