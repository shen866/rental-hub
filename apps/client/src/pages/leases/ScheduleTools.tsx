import { Button, Flex } from '../../components/ui';

/** 带看按时间或意向区域排序，无新增权限时隐藏创建入口。 */
export function ScheduleTools({
  byApt,
  sort,
  add,
}: {
  byApt: boolean;
  sort: () => void;

  add?: () => void;
}) {
  return (
    <Flex align="center" justify="space-between" gap="md">
      <Button appearance="link" icon="Swap" onClick={sort}>
        {byApt ? '按意向区域排序' : '按带看时间排序'}
      </Button>
      {add && (
        <Button appearance="link" icon="Add" onClick={add}>
          预约带看
        </Button>
      )}
    </Flex>
  );
}
