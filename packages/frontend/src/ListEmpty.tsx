import { Button, Empty } from '@rental-hub/ui';

/** 仅用于完整查询。存在用户筛选条件时提供回到默认列表的入口。 */
export function ListEmpty({
  message,
  reset,
}: {
  message: string;
  reset?: () => void;
}) {
  return (
    <Empty
      action={
        reset && (
          <Button
            className="tw:mx-auto tw:mt-sm tw:flex"
            appearance="soft"
            onClick={reset}
          >
            重置筛选
          </Button>
        )
      }
    >
      <div>{message}</div>
    </Empty>
  );
}
