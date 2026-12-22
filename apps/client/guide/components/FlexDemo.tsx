import { useState } from 'react';
import { Flex, Segments, Toggle } from '../../src/components/ui';

const directions = { 横向: 'row', 纵向: 'column' } as const;
const distribution = {
  起点: 'flex-start',
  居中: 'center',
  两端: 'space-between',
} as const;
const alignment = {
  起点: 'flex-start',
  居中: 'center',
  终点: 'flex-end',
} as const;
const gaps = { 紧凑: 'xs', 常规: 'md', 宽松: 'xl' } as const;

/** 使用同一组不同尺寸的色块比较主轴、交叉轴和换行行为。 */
export function FlexDemo({ thumbnail }: { thumbnail: boolean }) {
  const [direction, setDirection] = useState<keyof typeof directions>('横向');
  const [justify, setJustify] = useState<keyof typeof distribution>('两端');
  const [align, setAlign] = useState<keyof typeof alignment>('居中');
  const [gap, setGap] = useState<keyof typeof gaps>('常规');
  const [wrap, setWrap] = useState(true);
  const vertical = direction === '纵向';
  const sample = (
    <Flex
      className="flex-sample"
      direction={directions[direction]}
      justify={distribution[justify]}
      align={alignment[align]}
      gap={gaps[gap]}
      wrap={wrap}
    >
      {[34, 58, 44, 28, 50, 36, 40]
        .slice(0, thumbnail ? 4 : 7)
        .map((size, index) => (
          <span
            key={index}
            style={{
              width: vertical ? size : thumbnail ? 44 : 'min(76px, 25%)',
              height: vertical ? 44 : size,
              backgroundColor:
                index % 2 ? 'var(--p-blue-400)' : 'var(--p-blue-500)',
            }}
          >
            {index + 1}
          </span>
        ))}
    </Flex>
  );
  if (thumbnail) return sample;
  return (
    <Flex className="flex-playground" direction="column" gap="md">
      {sample}
      <Flex align="center" justify="space-between" gap="sm" wrap>
        <Segments<keyof typeof directions>
          label="方向"
          items={(['横向', '纵向'] as const).map((value) => ({
            value,
            label: value,
          }))}
          value={direction}
          onChange={setDirection}
        />
        <Toggle label="自动换行" checked={wrap} onChange={setWrap} />
      </Flex>
      <Flex direction="column" gap="xs">
        主轴分布
        <Segments<keyof typeof distribution>
          label="主轴分布"
          items={(['起点', '居中', '两端'] as const).map((value) => ({
            value,
            label: value,
          }))}
          value={justify}
          onChange={setJustify}
        />
        交叉轴对齐
        <Segments<keyof typeof alignment>
          label="交叉轴对齐"
          items={(['起点', '居中', '终点'] as const).map((value) => ({
            value,
            label: value,
          }))}
          value={align}
          onChange={setAlign}
        />
        间距
        <Segments<keyof typeof gaps>
          label="间距"
          items={(['紧凑', '常规', '宽松'] as const).map((value) => ({
            value,
            label: value,
          }))}
          value={gap}
          onChange={setGap}
        />
      </Flex>
    </Flex>
  );
}
