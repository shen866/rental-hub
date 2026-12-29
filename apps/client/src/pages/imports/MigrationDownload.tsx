import { useMutation } from '@tanstack/react-query';
import { useScope } from '../../auth/useScope';
import { ActionError } from '../../components/business';
import { Button } from '../../components/ui';
import { download } from './migrationUtils';

/** 下载只使用当前会员的读取权限，不生成交易号或刷新台账。 */
export function MigrationDownload({
  id,
  title,
  url,
  name,
}: {
  id: string;
  title: string;
  url: string;
  name: string;
}) {
  const { scope } = useScope();
  const file = useMutation({
    mutationFn: async () =>
      download(url, name, (await scope.enter(id)).request),
  });
  return (
    <div className="tw:grid tw:min-w-0 tw:gap-sm">
      <Button
        appearance="soft"
        disabled={file.isPending}
        onClick={() => file.mutate()}
      >
        {title}
      </Button>
      {file.isError && <ActionError message={title + '失败，请重试。'} />}
    </div>
  );
}
