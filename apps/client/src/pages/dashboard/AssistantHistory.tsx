import { TextSkeleton } from './Skeleton';
import { useState } from 'react';
import type { AssistantSessionDto } from '@rental-hub/api-client';
import { Notice } from '../../components/business';
import {
  Button,
  Drawer,
  DrawerFooter,
  FormItem,
  FormStack,
  ListRow,
  TextInput,
  useConfirmation,
} from '@rental-hub/ui';
import type { useAssistantSessions } from './useAssistantSessions';

export function AssistantHistory({
  sessions,
  active,
  edit,
  error,
  loading,
  select,
  close,
}: Pick<
  ReturnType<typeof useAssistantSessions>,
  'sessions' | 'active' | 'edit' | 'select'
> & {
  error: Error | null;
  loading: boolean;
  close: () => void;
}) {
  const confirm = useConfirmation();
  const [editing, setEditing] = useState<AssistantSessionDto>();
  const [title, setTitle] = useState('');
  const busy = edit.isPending;
  const valid = !!title.trim() && title.trim() !== editing?.title;
  function back() {
    edit.reset();
    setEditing(undefined);
  }
  async function remove(item: AssistantSessionDto) {
    const ok = await confirm(
      `「${item.title}」的全部 ${item.revision} 轮对话将从账号中永久删除，其他设备同步移除，无法恢复。`,
      { title: '删除会话？', action: '确认删除', danger: true },
    );
    if (ok) edit.mutate({ action: 'delete', item });
  }
  return (
    <Drawer
      title={editing ? '重命名会话' : '历史会话'}
      onClose={close}
      busy={busy}
      onBack={editing ? back : undefined}
    >
      {edit.error && <Notice error={edit.error} />}
      {editing ? (
        <FormStack
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy && valid)
              edit.mutate(
                { action: 'rename', item: editing, title: title.trim() },
                { onSuccess: back },
              );
          }}
        >
          <FormItem as="label" label="会话名称">
            <TextInput
              name="title"
              placeholder="使用业务主题，如今日空房、待收跟进"
              required
              maxLength={120}
              value={title}
              disabled={busy}
              onChange={(e) => setTitle(e.target.value)}
            />
          </FormItem>
          <DrawerFooter>
            <Button appearance="soft" disabled={busy} onClick={back}>
              取消
            </Button>
            <Button type="submit" disabled={busy || !valid}>
              保存
            </Button>
          </DrawerFooter>
        </FormStack>
      ) : (
        <>
          <small>当前公寓组合的会话 · 历史数字为提问时的快照</small>
          {error ? (
            <Notice error={error} retry={() => select(undefined)} />
          ) : loading ? (
            <TextSkeleton label="正在同步" />
          ) : sessions.length ? (
            sessions.map((item) => (
              <div
                key={item.id}
                className="tw:flex tw:items-center tw:gap-sm tw:divider-t"
              >
                <div className="tw:min-w-0 tw:flex-1">
                  <ListRow
                    title={item.title}
                    description={
                      new Date(item.updatedAt).toLocaleString('zh-CN') +
                      ' · ' +
                      item.revision +
                      ' 轮'
                    }
                    tail={item.id === active ? '当前' : undefined}
                    onClick={() => {
                      if (!busy) {
                        close();
                        select(item.id);
                      }
                    }}
                  />
                </div>
                <Button
                  appearance="link"
                  aria-label={'重命名会话 ' + item.title}
                  disabled={busy}
                  onClick={() => {
                    edit.reset();
                    setTitle(item.title);
                    setEditing(item);
                  }}
                >
                  重命名
                </Button>
                <Button
                  appearance="soft"
                  size="compact"
                  tone="danger"
                  aria-label={'删除会话 ' + item.title}
                  disabled={busy}
                  onClick={() => void remove(item)}
                >
                  删除
                </Button>
              </div>
            ))
          ) : (
            <p>暂无历史</p>
          )}
        </>
      )}
    </Drawer>
  );
}
