import { useState, type ReactElement } from 'react';
import * as U from '../../src/components/ui';
import { RangeField } from '../../src/pages/leases/RangeField';
import { methods, today } from './controls';

const searchRooms = ['青禾公寓 · 301', '青禾公寓 · 302', '云庭公寓 · 401'];
const rentRooms = [
  { no: '301', rent: 1800 },
  { no: '302', rent: 2400 },
  { no: '303', rent: 3600 },
];

/** 表单输入仅保存在本地。 */
export function InputDemo({
  name,
  thumbnail,
}: {
  name: string;
  thumbnail: boolean;
}) {
  const [text, set] = useState('');
  const [range, change] = useState(['1500', '3200']);
  const [method, choose] = useState('微信');
  const [date, pick] = useState(today + 'T14:30');
  const matchedRooms = searchRooms.filter((room) => room.includes(text));
  const rentLow = Number(range[0]) || 0;
  const rentHigh = Number(range[1]) || Infinity;
  const matchedRent = rentRooms.filter(
    (room) => room.rent >= rentLow && room.rent <= rentHigh,
  );
  const choice = {
    label: '收款方式',
    options: methods,
    value: method,
    onChange: choose,
  };
  const day = { label: '起租日', value: date, today, onChange: pick };
  const examples: Record<string, ReactElement> = {
    SecretInput: (
      <U.SecretInput label="模板编码" name="secret" maxLength={512} required />
    ),
    TextInput: (
      <U.Flex direction="column" gap="card-gap">
        <U.TextInput
          label="房间号"
          name="roomNo"
          placeholder="输入 301 查看错误提示"
          value={text}
          onChange={(e) => set(e.target.value)}
          error={text === '301' ? '该房号已存在' : undefined}
        />
        <U.TextInput placeholder="输入租客姓名" aria-label="租客姓名" />
        <U.TextInput
          type="search"
          placeholder="搜索房间"
          aria-label="搜索房间"
        />
        <U.TextInput decimal label="月租金" defaultValue="2400.00" min={0} />
        {!thumbnail && (
          <U.TextInput multiline label="备注" placeholder="补充维修说明" />
        )}
      </U.Flex>
    ),
    SearchField: (
      <U.Flex direction="column" gap="sm">
        <U.Flex gap="sm" align="center">
          <U.SearchField
            aria-label="搜索房间"
            placeholder="搜索房间"
            value={text}
            onChange={set}
            className="tw:flex-1"
          />
          <U.Button onClick={() => set('')}>清空</U.Button>
        </U.Flex>
        <small role="status">匹配 {matchedRooms.length} 间房</small>
        <U.Flex gap="sm" wrap>
          {matchedRooms.length ? (
            matchedRooms.map((room) => (
              <U.Tag key={room} tone="neutral">
                {room}
              </U.Tag>
            ))
          ) : (
            <small>没有匹配的房源，点击「清空」可恢复。</small>
          )}
        </U.Flex>
      </U.Flex>
    ),
    RangeField: (
      <U.Flex direction="column" gap="sm">
        <RangeField label="月租金（元）" value={range} onChange={change} />
        <small role="status">符合租金范围的房源：{matchedRent.length} 间</small>
        <U.Flex gap="sm" wrap>
          {matchedRent.map((room) => (
            <U.Tag key={room.no} tone="neutral">
              {room.no} · ¥{room.rent}
            </U.Tag>
          ))}
        </U.Flex>
      </U.Flex>
    ),
    Choice: (
      <U.Flex direction="column" gap="md">
        <U.Flex direction="column" gap="md">
          <U.Choice {...choice} />
          {!thumbnail && (
            <U.FormItem label="表单单选">
              <U.Choice
                label="收款渠道"
                name="method"
                defaultValue="现金"
                required
                options={methods}
              />
            </U.FormItem>
          )}
        </U.Flex>
        <U.Card stack>
          <small>当前选择</small>
          <strong>{method}</strong>
        </U.Card>
      </U.Flex>
    ),
    DateField: (
      <U.Flex direction="column" gap="md">
        <U.DateField {...day} withTime />
        {!thumbnail && (
          <U.DateField
            showLabel
            label="表单日期"
            defaultValue={today}
            name="start"
            required
          />
        )}
        <U.Card stack>
          <small>当前日期与时间</small>
          <strong>{date || '未选择'}</strong>
        </U.Card>
      </U.Flex>
    ),
  };
  return examples[name];
}
