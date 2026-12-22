import { clsx } from 'clsx';
import { useId, useState, type ReactElement } from 'react';
import { TaskDrawer } from '../../src/components/business';
import Notice from '../../src/components/business/Notice';
import * as U from '../../src/components/ui';
import {
  feedback,
  FeedbackContent,
} from '../../src/components/ui/FeedbackProvider/FeedbackContent';
import { Toast } from '../../src/components/ui/FeedbackProvider/Toast';

/** 缩略图只展示布局，完整预览由用户触发。 */
export function FeedbackDemo({
  name,
  thumbnail,
}: {
  name: string;
  thumbnail: boolean;
}) {
  const formId = useId();
  const [open, show] = useState(false);
  const [alternate, setAlternate] = useState(false);
  const [applied, apply] = useState(false);
  const [checked, toggle] = useState(false);
  const [confirming, confirm] = useState(false);
  const [tasking, task] = useState(false);
  const [taskStep, setTaskStep] = useState(0);
  const [loading, setLoading] = useState(true);
  const [hasFilter, setHasFilter] = useState(true);
  const [reloads, setReloads] = useState(0);
  const ask = U.useConfirmation();
  const notify = U.useSuccess();
  const close = () => show(false);
  const done = () => {
    close();
    notify('已确认');
  };
  const trigger = (
    <U.Flex gap="sm" wrap>
      <U.Button
        onClick={() => {
          setAlternate(false);
          show(true);
        }}
      >
        {name === 'Drawer'
          ? '编辑房间'
          : name === 'Modal'
            ? '选择楼层'
            : '打开示例'}
      </U.Button>
      {(name === 'Drawer' || name === 'Modal') && (
        <U.Button
          appearance="soft"
          onClick={() => {
            toggle(applied);
            setAlternate(true);
            show(true);
          }}
        >
          {name === 'Drawer'
            ? applied
              ? '筛选房源 · 仅看空置'
              : '筛选房源'
            : '确认操作'}
        </U.Button>
      )}
    </U.Flex>
  );
  const panels: Record<string, ReactElement> = {
    Drawer: alternate ? (
      <U.Drawer
        grouped
        cancelLabel="取消"

        className="tw:[--drawer-max-height:92dvh]"
        bodyClassName="tw:min-h-0 tw:overflow-auto tw:overscroll-contain tw:grid tw:gap-lg tw:py-lg tw:px-(--panel-x)"
        footerClassName={clsx(
          'tw:flex-none tw:grid tw:items-center tw:grid-cols-[1fr_2fr] tw:gap-[10px]',
          'tw:bg-surface tw:[border-top:1px_solid_var(--divider)]',
          'tw:[padding:10px_var(--panel-x)_var(--bar-bottom)]',
        )}
        title="房源筛选"
        onClose={close}
        footer={
          <>
            <U.Button appearance="soft" onClick={() => toggle(false)}>
              重置
            </U.Button>
            <U.Button
              onClick={() => {
                apply(checked);
                done();
              }}
            >
              应用
            </U.Button>
          </>
        }
      >
        <U.Toggle label="仅看空置" checked={checked} onChange={toggle} />
      </U.Drawer>
    ) : (
      <U.Drawer
        title="编辑房间"
        onClose={close}
        footer={
          <U.Button type="submit" form={formId}>
            保存
          </U.Button>
        }
      >
        <U.FormStack
          id={formId}
          onSubmit={(event) => {
            event.preventDefault();
            done();
          }}
        >
          <U.TextInput
            name="roomNo"
            label="房间号"
            required
            defaultValue="301"
          />
        </U.FormStack>
      </U.Drawer>
    ),
    Modal: alternate ? (
      <U.ConfirmationDialog
        label="确认操作"
        subject="将 301 标记为已核对？"
        action="确认核对"
        onConfirm={done}
        onClose={close}
      />
    ) : (
      <U.Modal
        label="选择楼层"
        onClose={close}
        className="preview-modal"
        footer={
          <U.Button appearance="soft" onClick={close}>
            取消
          </U.Button>
        }
      >
        <h2>选择楼层</h2>
        <U.ListRow title="二层" onClick={done} />
        <U.ListRow title="三层" onClick={done} />
      </U.Modal>
    ),
    Toast: <Toast message="保存成功" kind="success" onDismiss={close} />,
  };
  if (thumbnail && name === 'Toast')
    return (
      <div style={{ display: 'flex', justifyContent: 'center' }}>
        <div className={feedback} style={{ display: 'flex' }}>
          <FeedbackContent message="保存成功" kind="success" />
        </div>
      </div>
    );
  if (thumbnail && name in panels)
    return (
      <div className="miniLayer" data-kind={name}>
        <div>
          <b>{name === 'Drawer' ? '编辑房间' : '选择楼层'}</b>
          <p>{name === 'Drawer' ? '房间号　203' : '1 楼　 2 楼　 3 楼'}</p>
          <span>确定</span>
        </div>
      </div>
    );
  if (name in panels)
    return (
      <>
        {trigger}
        {open && panels[name]}
      </>
    );
  const examples: Record<string, ReactElement> = {
    FeedbackProvider: (
      <U.Flex wrap gap="sm">
        <U.Button
          onClick={() => {
            void ask('确认保存示例？').then((ok) => {
              if (ok) done();
            });
          }}
        >
          请求确认
        </U.Button>
        <U.Button appearance="soft" onClick={done}>
          显示成功提示
        </U.Button>
      </U.Flex>
    ),
    Note: (
      <U.Flex direction="column" gap="sm">
        <U.TextInput label="月租金" defaultValue={2400} />
        <U.Note>起租日计入租期，结束日期可留空。</U.Note>
      </U.Flex>
    ),
    Notice: (
      <U.Flex direction="column" gap="sm">
        <Notice
          message="加载失败，请检查网络"
          retry={() => {
            setReloads((count) => count + 1);
            notify('已重新加载示例');
          }}
        />
        <small role="status">已重新加载 {reloads} 次</small>
      </U.Flex>
    ),
    LoadingState: (
      <U.Flex direction="column" gap="sm">
        {loading ? (
          <U.LoadingState>正在加载账单…</U.LoadingState>
        ) : (
          <U.Card stack>
            <small>加载完成</small>
            <strong>共 12 条账单</strong>
          </U.Card>
        )}
        <U.Button appearance="soft" onClick={() => setLoading(!loading)}>
          {loading ? '完成加载' : '重新加载'}
        </U.Button>
      </U.Flex>
    ),
    Empty: (
      <U.Flex direction="column" gap="sm">
        {hasFilter ? (
          <U.Card>
            <U.Empty
              action={
                <U.Button appearance="link" onClick={() => setHasFilter(false)}>
                  清除筛选
                </U.Button>
              }
            >
              暂无符合条件的房间
            </U.Empty>
          </U.Card>
        ) : (
          <U.Card stack>
            <small>已清除筛选</small>
            <strong>显示全部 12 间房</strong>
          </U.Card>
        )}
        {!hasFilter && (
          <U.Button appearance="soft" onClick={() => setHasFilter(true)}>
            重新应用筛选
          </U.Button>
        )}
      </U.Flex>
    ),
    ConfirmationDialog: (
      <U.Flex gap="sm" wrap>
        <U.Button onClick={() => confirm(true)}>确认核对</U.Button>
        {confirming && (
          <U.ConfirmationDialog
            label="确认核对"
            subject="将 301 标记为已核对？"
            action="确认核对"
            onConfirm={() => {
              confirm(false);
              notify('已确认');
            }}
            onClose={() => confirm(false)}
          />
        )}
      </U.Flex>
    ),
    TaskDrawer: (
      <U.Flex gap="sm" wrap>
        <U.Button
          onClick={() => {
            setTaskStep(0);
            task(true);
          }}
        >
          打开分步办理
        </U.Button>
        {tasking && (
          <TaskDrawer
            title="筛选房源"
            progress={{
              steps: [
                { id: 'filter', label: '筛选' },
                { id: 'review', label: '核对' },
              ],
              current: taskStep,
            }}
            onClose={() => task(false)}
            footer={<U.Button onClick={() => task(false)}>完成</U.Button>}
          >
            <U.Flex direction="column" gap="md">
              {taskStep === 0 ? (
                <>
                  <U.Toggle
                    label="仅看空置"
                    checked={checked}
                    onChange={toggle}
                  />
                  <small>第 1 步：筛选条件</small>
                </>
              ) : (
                <small>第 2 步：核对筛选出的 3 间房源</small>
              )}
              <U.Flex gap="sm" wrap>
                {taskStep === 1 && (
                  <U.Button appearance="soft" onClick={() => setTaskStep(0)}>
                    上一步
                  </U.Button>
                )}
                {taskStep === 0 && (
                  <U.Button onClick={() => setTaskStep(1)}>下一步</U.Button>
                )}
              </U.Flex>
            </U.Flex>
          </TaskDrawer>
        )}
      </U.Flex>
    ),
  };
  return examples[name];
}
