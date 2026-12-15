import usePageState from '../../hooks/usePageState';
import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Button, SearchBar, Tag } from 'antd-mobile';
import { RightOutline, MailOutline, AddOutline } from 'antd-mobile-icons';
import { useIsMutating } from '@tanstack/react-query';
import {
  useAccountAccessControllerChoices,
  useAccountAccessControllerInbox,
  useAccountAccessControllerSelf,
} from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import PrimaryPageLayout from '../../components/PrimaryPageLayout';
import AsyncContent from '../../components/AsyncContent/AsyncContent';

import useEnterApartment from './useEnterApartment';
import usePageBack from '../../hooks/usePageBack';

/** 登录时按身份分流。主动打开时始终保留选择权和原公寓会话。 */
export default function ApartmentsAccessPage() {
  const navigate = useNavigate();
  const back = usePageBack();
  const location = useLocation();
  const { user, apartment, signOut } = useAuth();
  const busy = useIsMutating() > 0;

  const [keyword, setKeyword] = usePageState('keyword', '');
  const landing = useRef(
    !!(location.state as { landing?: boolean } | null)?.landing,
  );
  const self = useAccountAccessControllerSelf();
  const choices = useAccountAccessControllerChoices();
  const inbox = useAccountAccessControllerInbox();
  const target = (location.state as { target?: string } | null)?.target;
  const enter = useEnterApartment(target);
  const grants = self.data?.data.grants ?? [];
  const platform = grants.some((g) => g !== 'create');
  const list = choices.data?.data;
  const invitations = inbox.data?.data.length;
  const queries = [self, choices, inbox];
  const last = sessionStorage.getItem('lastMembership');
  const matches = list?.filter((a) =>
    [a.name, a.address, a.role]
      .join(' ')
      .toLowerCase()
      .includes(keyword.trim().toLowerCase()),
  );
  useEffect(() => {
    if (
      !landing.current ||
      apartment ||
      !list ||
      !self.data ||
      invitations === undefined
    )
      return;
    landing.current = false;
    if (
      list.length === 1 &&
      (!target || target.startsWith('/a/' + list[0].apartmentId + '/'))
    )
      enter.mutate({ data: { apartmentId: list[0].apartmentId } });
    else if (
      !list.length &&
      platform &&
      !invitations &&
      !grants.includes('create')
    )
      void navigate('/platform', { replace: true });
  }, [
    apartment,
    enter,
    grants,
    invitations,
    list,
    navigate,
    platform,
    self.data,
    target,
  ]);
  function openPlatform() {
    if (!apartment) return void navigate('/platform');
    localStorage.setItem('apartmentEpoch', crypto.randomUUID());
    window.location.replace(import.meta.env.BASE_URL + 'platform');
  }
  return (
    <main className="mx-auto max-w-240 pb-12">
      <PrimaryPageLayout
        title="我的公寓"
        actions={
          apartment ? (
            <Button
              size="small"
              disabled={busy}
              onClick={() =>
                back('/a/' + apartment?.apartmentId + '/dashboard')
              }
            >
              取消切换
            </Button>
          ) : (
            <Button size="small" fill="none" onClick={signOut} disabled={busy}>
              退出登录
            </Button>
          )
        }
      >
        <AsyncContent
          loading={queries.some((q) => q.isLoading)}
          error={queries.find((q) => q.error)?.error}
          onRetry={() => queries.forEach((q) => void q.refetch())}
        >
          <div className="card-frame bg-surface p-4 flex items-center justify-between gap-3 flex-wrap">
            <div className="break-all min-w-0">
              <strong>{user?.username}</strong>
              <p className="supporting-text">{user?.account}</p>
            </div>
            <div className="flex gap-2 flex-wrap">
              {platform && (
                <Button size="small" disabled={busy} onClick={openPlatform}>
                  平台管理
                </Button>
              )}
              {grants.includes('create') && (
                <Button
                  size="small"
                  color="primary"
                  disabled={busy}
                  onClick={() => void navigate('/my-apartments/new')}
                >
                  <AddOutline aria-hidden="true" /> 新建公寓
                </Button>
              )}
            </div>
          </div>
          {target && (
            <p className="supporting-text">
              {list?.some((a) => target.startsWith('/a/' + a.apartmentId + '/'))
                ? '选择标有「打开链接」的公寓，继续查看。'
                : '你没有该链接所属公寓的访问权限。'}
            </p>
          )}
          {!!invitations && (
            <Button
              block
              className="brand-foreground"
              color="primary"
              fill="outline"
              disabled={busy}
              onClick={() => void navigate('/my-apartments/invitations')}
            >
              <MailOutline aria-hidden="true" /> 待接受邀请 · {invitations}
            </Button>
          )}
          {list && (list.length > 4 || !!keyword) && (
            <SearchBar
              className="field-search"
              placeholder="搜索公寓名称、地址或角色"
              value={keyword}
              onChange={setKeyword}
            />
          )}
          {list?.length === 0 && (
            <p className="card-frame bg-surface p-5 text-muted">
              {invitations
                ? '接受邀请后即可进入公寓。'
                : grants.includes('create')
                  ? '还没有公寓，点击「新建公寓」开始经营。'
                  : '暂无可进入的公寓。请联系公寓所有者邀请你加入。'}
            </p>
          )}
          {!!list?.length && !matches?.length && (
            <Button fill="none" block onClick={() => setKeyword('')}>
              没有匹配的公寓，清除搜索
            </Button>
          )}
          {[true, false].map((owner) => {
            const items = matches?.filter((a) => a.isOwner === owner);
            return items?.length ? (
              <section key={String(owner)} className="grid gap-2">
                <h2 className="section-heading mb-0">
                  {owner ? '我拥有的' : '我加入的'} · {items.length}
                </h2>
                <div className="card-grid">
                  {items.map((a) => {
                    const current = a.membershipId === apartment?.membershipId;
                    return (
                      <button
                        type="button"
                        key={a.apartmentId}
                        disabled={busy}
                        aria-current={current ? 'location' : undefined}
                        className="card-frame min-w-0 bg-surface text-left flex gap-3 p-4 items-center active:bg-surface-info hover:bg-surface-info aria-[current=location]:bg-surface-info aria-[current=location]:outline aria-[current=location]:outline-primary"
                        onClick={() =>
                          current
                            ? back(
                                '/a/' + apartment?.apartmentId + '/dashboard',
                              )
                            : enter.mutate({
                                data: { apartmentId: a.apartmentId },
                              })
                        }
                      >
                        <div className="flex-1 min-w-0 break-all">
                          <strong className="text-ui-section">{a.name}</strong>
                          <p className="mt-1 text-ui-body text-muted">
                            {a.address}
                          </p>
                          <div className="flex gap-2 items-center flex-wrap mt-3 text-ui-meta">
                            <Tag
                              className="brand-foreground"
                              color="primary"
                              fill="outline"
                            >
                              {a.role}
                            </Tag>
                            {target?.startsWith(
                              '/a/' + a.apartmentId + '/',
                            ) && <Tag color="primary">打开链接</Tag>}
                            {current ? (
                              <span className="text-primary">当前公寓</span>
                            ) : (
                              last === a.membershipId && (
                                <span className="supporting-text">
                                  上次进入
                                </span>
                              )
                            )}
                          </div>
                        </div>
                        <RightOutline
                          className="shrink-0 text-muted"
                          aria-hidden="true"
                        />
                      </button>
                    );
                  })}
                </div>
              </section>
            ) : null;
          })}
          {!apartment && (
            <Button
              size="small"
              fill="none"
              onClick={() => void navigate('/account')}
            >
              个人账号
            </Button>
          )}
        </AsyncContent>
      </PrimaryPageLayout>
    </main>
  );
}
