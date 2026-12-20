import { IconSegments } from '../ui/Controls';
const views = [
  ['速览', 'Grid'],
  ['日历', 'Calendar'],
  ['列表', 'UnorderedList'],
] as const;
export function ViewSwitch(props: {
  index: number;
  onSelect: (index: number) => void;
}) {
  return <IconSegments items={views} label="房源视图" {...props} />;
}
