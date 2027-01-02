import { useState, useEffect } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  expensesControllerSharedCopy,
  expensesControllerShareCopy,
  expensesControllerRevokeCopy,
} from '@rental-hub/api-client';
import { Button, Drawer, LoadingState, TextInput } from '@rental-hub/ui';
import { useRead } from '../../auth/useRead';
import { useScope } from '../../auth/useScope';
import { Notice } from '../../components/business';
export function SharedCopy({
  id,
  item,
  manage = false,
}: {
  id: string;
  item: string;
  manage?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [file, select] = useState<File>();
  const [url, preview] = useState('');
  useEffect(() => {
    if (!file) {
      preview('');
      return;
    }
    const src = URL.createObjectURL(file);
    preview(src);
    return () => URL.revokeObjectURL(src);
  }, [file]);
  const { scope } = useScope();
  const query = useRead(
    id,
    ['shared-copy', item],
    (r) => expensesControllerSharedCopy(item, r),
    open,
  );
  const change = useMutation({
    mutationFn: async (upload: boolean) => {
      const { request } = await scope.enter(id);
      if (upload && file)
        await expensesControllerShareCopy(item, { file }, request);
      else if (!upload) await expensesControllerRevokeCopy(item, request);
    },
    onSuccess: async () => {
      select(undefined);
      await query.refetch();
    },
  });
  const image = url || query.data?.image;
  const title = manage ? '管理凭证副本' : '预览凭证副本';
  return (
    <>
      <Button
        appearance="link"
        onClick={() => {
          change.reset();
          setOpen(true);
        }}
      >
        {title}
      </Button>
      {open && (
        <Drawer
          title={title}
          busy={change.isPending}
          onClose={() => {
            select(undefined);
            setOpen(false);
          }}
        >
          {query.error ? (
            <Notice error={query.error} retry={() => void query.refetch()} />
          ) : query.isFetching || !query.data ? (
            <LoadingState>正在读取副本…</LoadingState>
          ) : (
            <>
              {image ? (
                <img className="tw:max-w-full" src={image} alt="凭证副本" />
              ) : (
                <p>尚未提供可查看凭证</p>
              )}
              {manage && (
                <>
                  <p>
                    请先遮挡姓名、账号和联系方式。确认后本栋有凭证权限的成员可查看并保存图片。不会共享原附件。
                  </p>
                  <TextInput
                    label="选择已脱敏图片（最大 5 MB）"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => select(e.target.files?.[0])}
                  />
                  {file && (
                    <Button
                      disabled={change.isPending || !url}
                      onClick={() => change.mutate(true)}
                    >
                      确认共享此副本
                    </Button>
                  )}
                  {!file && query.data.shared && (
                    <Button
                      disabled={change.isPending}
                      onClick={() => change.mutate(false)}
                    >
                      撤回共享
                    </Button>
                  )}
                  {change.error && <Notice error={change.error} />}
                </>
              )}
            </>
          )}
        </Drawer>
      )}
    </>
  );
}
