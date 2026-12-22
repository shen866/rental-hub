import { clsx } from 'clsx';
import { FlexDemo } from './FlexDemo';
import { useState, type ReactElement } from 'react';
import * as U from '../../src/components/ui';
import {
  methods,
  actions,
  cards,
  check,
  info,
  nameField,
  rent,
} from './controls';

const toolbarRows = Array.from(
  { length: 24 },
  (_, i) =>
    ({
      no: 301 + i,
      detail: i % 3 === 0 ? '一室一厅 · 42 ㎡' : '一室一厅 · 38 ㎡',
      status: i % 3 === 0 ? '空置' : '在租',
      tone: i % 3 === 0 ? 'warning' : 'success',
    }) as const,
);

/** 容器示例使用真实内容，让卡片间距、折叠和响应式分栏可以直接比较。 */
export function LayoutDemo({
  name,
  thumbnail,
}: {
  name: string;
  thumbnail: boolean;
}) {
  const [method, setMethod] = useState('微信');
  const [query, setQuery] = useState('');
  const [roomNo, setRoomNo] = useState('');
  const [attempted, setAttempted] = useState(false);
  const [savedRoom, setSavedRoom] = useState('');
  const [locked, setLocked] = useState(false);
  const success = U.useSuccess();
  const done = () => success('已保存示例');
  const examples: Record<string, ReactElement> = {
    StickyToolbar: thumbnail ? (
      <U.StickyToolbar className="tw:flex tw:gap-sm">
        <U.SearchField
          aria-label="搜索租约"
          placeholder="搜索租客、公寓或房号"
          value={query}
          onChange={setQuery}
          className="tw:flex-1"
        />
        <U.Button appearance="link" onClick={done}>
          筛选
        </U.Button>
      </U.StickyToolbar>
    ) : (
      <div className="tw:grid tw:gap-sm">
        <small>在框内上下滚动，搜索和筛选会一直留在顶部。</small>
        <div
          tabIndex={0}
          aria-label="可滚动的房源列表"
          className={clsx(
            'tw:max-h-55 tw:overflow-y-auto tw:overscroll-contain',
            'tw:rounded-control tw:border tw:border-divider tw:bg-surface',
            'tw:focus-visible:outline-accent',
          )}
        >
          <U.StickyToolbar className="tw:flex tw:gap-sm tw:px-md">
            <U.SearchField
              aria-label="搜索租约"
              placeholder="搜索租客、公寓或房号"
              value={query}
              onChange={setQuery}
              className="tw:flex-1"
            />
            <U.Button appearance="link" onClick={done}>
              筛选
            </U.Button>
          </U.StickyToolbar>
          <div className="tw:grid">
            {toolbarRows.map((row) => (
              <div
                key={row.no}
                className="tw:flex tw:items-center tw:justify-between tw:gap-md tw:px-md tw:py-md tw:divider-b"
              >
                <span className="tw:grid tw:gap-0.5">
                  <b>青禾公寓 · {row.no}</b>
                  <small>{row.detail}</small>
                </span>
                <U.Tag tone={row.tone}>{row.status}</U.Tag>
              </div>
            ))}
          </div>
        </div>
      </div>
    ),
    Card: (
      <U.Flex direction="column" gap="md">
        {cards}
      </U.Flex>
    ),
    Grid: (
      <U.Flex direction="column" gap="lg">
        <U.Grid columns={2}>
          {nameField}
          {rent}
        </U.Grid>
        {!thumbnail && <U.Grid>{cards}</U.Grid>}
      </U.Flex>
    ),
    Flex: <FlexDemo thumbnail={thumbnail} />,
    FormItem: (
      <U.Flex direction="column" gap="md">
        <U.FormItem label="收款方式" help="选择本次实际使用的收款渠道">
          <U.Choice
            label="收款方式"
            options={methods}
            value={method}
            onChange={setMethod}
          />
        </U.FormItem>
        <U.FormItem
          label="房间号"
          htmlFor="guide-form-room"
          help="不填写就点检查，可看到错误与输入的关联"
          error={attempted && !roomNo ? '请输入房间号' : undefined}
        >
          {(accessibility) => (
            <U.TextInput
              id="guide-form-room"
              aria-label="房间号"
              {...accessibility}
              value={roomNo}
              onChange={(event) => {
                setRoomNo(event.target.value);
                setAttempted(false);
              }}
            />
          )}
        </U.FormItem>
        <U.Button appearance="soft" onClick={() => setAttempted(true)}>
          检查房间号
        </U.Button>
      </U.Flex>
    ),
    FormStack: (
      <U.Flex direction="column" gap="sm">
        <U.FormStack
          onSubmit={(event) => {
            event.preventDefault();
            const value = new FormData(event.currentTarget).get('roomNo');
            setSavedRoom(typeof value === 'string' ? value : '');
            done();
          }}
        >
          <U.TextInput label="房间号" name="roomNo" defaultValue="301" />
          <U.Button type="submit">保存</U.Button>
        </U.FormStack>
        <small role="status">
          {savedRoom ? '已提交房间号：' + savedRoom : '等待提交表单'}
        </small>
      </U.Flex>
    ),
    FieldStack: (
      <U.Flex direction="column" gap="md">
        <U.FieldStack disabled={locked}>
          <U.FieldStack variant="compact">
            <legend>可见范围</legend>
            {check}
            <U.TextInput type="checkbox" label="允许查看账单" />
          </U.FieldStack>
          {nameField}
          {rent}
        </U.FieldStack>
        <U.Toggle
          label="提交中（锁定整组）"
          checked={locked}
          onChange={setLocked}
        />
        <small>打开开关后，下面整组字段、复选框和输入都会一起禁用。</small>
      </U.Flex>
    ),
    Disclosure: (
      <U.Disclosure card summary="租约信息" open={thumbnail}>
        {info}
      </U.Disclosure>
    ),
    Info: (
      <U.Card stack>
        <strong>租约概要</strong>
        {info}
      </U.Card>
    ),
    ActionGrid: (
      <U.Flex direction="column" gap="sm">
        <small>青禾公寓 · 301 的可用操作</small>
        <U.ActionGrid items={actions(() => success('已选择入口'))} />
      </U.Flex>
    ),
  };
  return examples[name];
}
