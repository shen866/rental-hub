import { Button, Flex } from '../../components/ui';

/** 带看与预订共用排序切换，无新增权限时隐藏创建入口。 */
export function ScheduleTools({
  byApt,
  sort,
  visit,
  add,
}: {
  byApt: boolean;
  sort: () => void;
  visit: boolean;
  add?: () => void;
}) {
  return (
    <Flex align="center" justify="space-between" gap="md">
      <Button appearance="link" icon="Swap" onClick={sort}>
        {byApt
          ? visit
            ? '按意向区域排序'
            : '按公寓排序'
          : visit
            ? '按带看时间排序'
            : '按预计入住日期排序'}
      </Button>
      {add && (
        <Button appearance="link" icon="Add" onClick={add}>
          {visit ? '预约带看' : '新增预订'}
        </Button>
      )}
    </Flex>
  );
}
