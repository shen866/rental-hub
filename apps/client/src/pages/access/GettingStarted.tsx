import { useState } from 'react';
import { Button, Flex, Segments } from '../../components/ui';

type Path = 'create' | 'join';

const paths: Record<Path, [title: string, description: string][]> = {
  create: [
    ['填写公寓信息', '准备好公寓名称和地址，按实际情况设置水电单价。'],
    ['初始化房间', '按楼层录入房号，核对房间数量。'],
    [
      '签约接管',
      '从工作台打开公寓详情，签订拿房合同。实际接管后再确认接管，之后即可出租符合条件的房间。',
    ],
  ],
  join: [
    ['获取邀请', '请管理员在「成员与岗位」中邀请当前账号，并发给你邀请凭证。'],
    ['核对岗位', '确认公寓、邀请人和岗位权限无误，再输入凭证接受邀请。'],
    [
      '开始协作',
      '在「个人与系统」的「岗位视角」切换公寓，按岗位权限查看房源、租约或账单。',
    ],
  ],
};

export function GettingStarted({
  invited,
  onStart,
}: {
  invited: boolean;
  onStart: (path: Path) => void;
}) {
  const [path, select] = useState<Path>(invited ? 'join' : 'create');
  return (
    <Flex direction="column" gap="lg">
      <Segments<Path>
        label="使用方式"
        className="tw:mb-0"
        items={[
          { value: 'create', label: '自己经营' },
          { value: 'join', label: '受邀加入' },
        ]}
        value={path}
        onChange={select}
      />
      <ol
        aria-live="polite"
        className="tw:m-0 tw:grid tw:gap-lg tw:list-none tw:p-0"
      >
        {paths[path].map(([title, description], index) => (
          <li key={title} className="tw:flex tw:items-start tw:gap-md">
            <span
              aria-hidden="true"
              className="tw:grid tw:size-7 tw:shrink-0 tw:place-items-center tw:rounded-full tw:bg-selected tw:text-accent tw:font-semibold"
            >
              {index + 1}
            </span>
            <div>
              <h3>{title}</h3>
              <small className="tw:block tw:mt-xs">{description}</small>
            </div>
          </li>
        ))}
      </ol>
      <Button onClick={() => onStart(path)}>
        {path === 'create' ? '新建公寓' : '加入公寓'}
      </Button>
    </Flex>
  );
}
