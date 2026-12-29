import { Disclosure, Flex, Tag } from '../../components/ui';
import { permissionGroups, permissionName } from './permissions';
export function PermissionSummary({ codes }: { codes: string[] }) {
  const groups = permissionGroups(codes);
  if (!groups.length) return <small>暂无业务权限</small>;
  return (
    <>
      <Flex wrap gap="xs">
        {groups.map(({ title, items }) => (
          <Tag key={title} tone="neutral">
            {title} · {items.length}
          </Tag>
        ))}
      </Flex>
      <Disclosure
        summary={
          '权限明细 · ' + groups.reduce((n, g) => n + g.items.length, 0) + ' 项'
        }
      >
        {groups.map(({ title, items }) => (
          <div key={title} className="tw:py-sm tw:wrap-anywhere">
            <strong>{title}</strong>
            <p>{items.map(permissionName).join('、')}</p>
          </div>
        ))}
      </Disclosure>
    </>
  );
}
