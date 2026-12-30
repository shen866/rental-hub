import * as U from '../../src/components/ui';
export const today = '2026-05-12';
export const methods = ['银行转账', '微信', '现金'].map((value) => ({
  label: value,
  value,
}));
export const floors = ['301', '302', '303', '304'];
export const info = (
  <>
    <U.Info label="房间">青禾公寓 · 301</U.Info>
    <U.Info label="月租金">¥2,400.00</U.Info>
  </>
);
export const nameField = <U.TextInput label="房间号" defaultValue="301" />;
export const actions = (onClick: () => void): U.Action[] => [
  { id: 'Home', icon: 'Home', label: '房源', onClick },
  { id: 'Bill', icon: 'Bill', label: '账单', primary: true, count: 3, onClick },
  { id: 'File', icon: 'File', label: '租约', disabled: true, onClick },
  { id: 'Delete', icon: 'Trash', label: '删除房间', danger: true, onClick },
];
export const status = <U.Tag tone="warning">空置</U.Tag>;
export const room = (
  <U.Card>
    <U.Flex align="center" justify="space-between" gap="md">
      <b>301</b>
      {status}
    </U.Flex>
  </U.Card>
);
export const cards = (
  <>
    {room}
    <U.Card>
      <U.Flex align="center" justify="space-between" gap="md">
        <b>302</b>
        <U.Tag tone="success">在租</U.Tag>
      </U.Flex>
    </U.Card>
  </>
);
export const check = (
  <U.TextInput type="checkbox" label="允许查看房源" defaultChecked />
);
export const rent = (
  <U.TextInput type="number" label="月租金" defaultValue={2400} />
);
