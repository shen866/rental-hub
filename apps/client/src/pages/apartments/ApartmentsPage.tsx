import { useState } from 'react';
import { GettingStarted } from '../access/GettingStarted';
import { useMutation } from '@tanstack/react-query';
import {
  accountAccessControllerSetPin,
  useAccountAccessControllerChoices,
  useAccountAccessControllerInbox,
} from '@rental-hub/api-client';
import { useSearchParams } from 'react-router-dom';
import { useEntry } from '../../auth/entry';
import { useScope } from '../../auth/useScope';
import { apartmentHeaderClasses } from '../../components/business/styles';
import { Notice } from '../../components/business';
import {
  Button,
  Drawer,
  Card,
  Flex,
  Grid,
  ListRow,
  Empty,
  LoadingState,
} from '../../components/ui';
import { ApartmentDetail } from './ApartmentDetail';

/** 账号公寓列表包含全部有效成员关系，完整档案按目标公寓授权读取。 */
export default function ApartmentsPage() {
  const { label, can } = useScope();
  const open = useEntry();
  const [params, setParams] = useSearchParams();
  const [guide, showGuide] = useState(false);
  const inbox = useAccountAccessControllerInbox({
    query: { enabled: !params.get('apt') },
  });
  const choices = useAccountAccessControllerChoices();
  const pin = useMutation({
    mutationFn: ({ id, pinned }: { id: string; pinned: boolean }) =>
      accountAccessControllerSetPin(id, { pinned }),
    onSuccess: async () => {
      await choices.refetch();
    },
  });
  const items = choices.data?.data
    ?.slice()
    .sort((a, b) => Number(b.pinned) - Number(a.pinned));
  const id = params.get('apt') ?? '';
  const selected = items?.find((item) => item.apartmentId === id);
  const canRead = !!selected && can(id, 'apartment:view');
  if (choices.error)
    return (
      <Notice
        error={choices.error}
        busy={choices.isFetching}
        retry={() => void choices.refetch()}
      />
    );
  if (!items) return <LoadingState>正在读取公寓…</LoadingState>;
  if (!id)
    return (
      <Flex
        direction="column"
        gap="card-gap"
        className="tw:mx-auto tw:max-w-4xl tw:w-full"
      >
        <section className={apartmentHeaderClasses}>
          <h2>我的公寓</h2>
          <p>
            拥有 {items.filter((a) => a.isOwner).length} 栋 · 加入{' '}
            {items.filter((a) => !a.isOwner).length} 栋
          </p>
        </section>
        <Grid columns={2}>
          <Button onClick={() => open('create')}>新建公寓</Button>
          <Button appearance="soft" onClick={() => open('join')}>
            加入公寓
            {inbox.data?.data.length ? ' (' + inbox.data.data.length + ')' : ''}
          </Button>
        </Grid>

        <Flex align="center" justify="space-between">
          <h3>全部公寓</h3>
          <Button appearance="link" icon="Book" onClick={() => showGuide(true)}>
            新手引导
          </Button>
        </Flex>
        {guide && (
          <Drawer title="新手引导" onClose={() => showGuide(false)}>
            <GettingStarted
              invited={!!inbox.data?.data.length}
              onStart={(path) => {
                showGuide(false);
                open(path);
              }}
            />
          </Drawer>
        )}
        {pin.isError && <Notice error={pin.error} />}
        {items.length ? (
          <Card>
            {items.map((item) => (
              <div
                key={item.membershipId}
                className="tw:grid tw:grid-cols-[minmax(0,1fr)_auto] tw:items-center"
              >
                <ListRow
                  icon="Building"
                  title={item.name}
                  description={
                    <>
                      {item.addressDetail}
                      <span className="tw:block tw:mt-xs tw:wrap-anywhere">
                        {item.isOwner ? '所有者' : '岗位 · ' + item.role}
                      </span>
                    </>
                  }
                  onClick={() =>
                    setParams(
                      { apt: item.apartmentId },
                      { state: { fromApartmentList: true } },
                    )
                  }
                />
                <Button
                  appearance="link"
                  disabled={pin.isPending || choices.isFetching}
                  aria-label={(item.pinned ? '取消置顶' : '置顶') + item.name}
                  onClick={() =>
                    pin.mutate({ id: item.membershipId, pinned: !item.pinned })
                  }
                >
                  {item.pinned ? '取消置顶' : '置顶'}
                </Button>
              </div>
            ))}
          </Card>
        ) : (
          <Empty>暂无公寓，可新建公寓或接受邀请加入公寓。</Empty>
        )}
      </Flex>
    );
  if (!selected) return <Notice message="该公寓已不可用" />;
  if (!canRead)
    return (
      <Card stack>
        <h2>{selected.name}</h2>
        <p>{selected.addressDetail}</p>
        <small>当前岗位「{selected.role}」无权查看完整公寓档案。</small>
      </Card>
    );
  return <ApartmentDetail id={id} name={label(id, selected.name)} />;
}
