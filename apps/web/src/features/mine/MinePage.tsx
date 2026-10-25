import { RightOutline } from 'antd-mobile-icons';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { SectionTitle } from '../../components/UI';
import { useRentalData } from '../../data/RentalDataContext';

type ServiceItem = readonly [
  path: string,
  name: string,
  description: string,
  mark: string,
];
type ServiceGroup = { title: string; items: readonly ServiceItem[] };

const groups: readonly ServiceGroup[] = [
  {
    title: '日常运营',
    items: [
      ['/meter-readings', '抄表任务', '分表与总表', '⌁'],
      ['/checkouts', '退租验收', '定损与结算', '✓'],
      ['/master-leases', '拿房合同', '续租与退房', '⌂'],
      ['/contacts', '租客与房东', '联系人档案', '○'],
    ],
  },
  {
    title: '财务与资产',
    items: [
      ['/finance', '经营账本', '收支与对账', '↗'],
      ['/investments', '投资测算', '方案与回报', '%'],
      ['/imports', '数据迁入', 'Excel 批量导入', '⇧'],
      ['/settings', '费用与押金', '台账和费用类型', '¥'],
    ],
  },
] as const;

export default function MinePage() {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const { apartments, overview } = useRentalData();
  return (
    <div className="page mine-page">
      <header className="profile-header">
        <div className="avatar">{user?.username.slice(0, 1) ?? '管'}</div>
        <div>
          <h1>{user?.username ?? '管理员'}</h1>
          <p>{user?.phone}</p>
          <span>{user?.role?.name ?? '系统成员'}</span>
        </div>
      </header>
      <section className="org-data">
        <div>
          <strong>{apartments.length}</strong>
          <span>管理公寓</span>
        </div>
        <div>
          <strong>{overview?.totalRoomCount ?? 0}</strong>
          <span>管理房间</span>
        </div>
        <div>
          <strong>
            {
              apartments
                .flatMap((item) => item.rooms)
                .filter((room) => room.status === 'OCCUPIED').length
            }
          </strong>
          <span>在租房间</span>
        </div>
      </section>
      {groups.map((group) => (
        <section className="service-section" key={group.title}>
          <SectionTitle title={group.title} />
          <div className="service-grid">
            {group.items.map(([path, name, desc, mark]) => (
              <button
                type="button"
                key={path}
                onClick={() => void navigate(path)}
              >
                <span>{mark}</span>
                <strong>{name}</strong>
                <small>{desc}</small>
              </button>
            ))}
          </div>
        </section>
      ))}
      <section className="settings-list">
        <button type="button" onClick={() => void navigate('/team')}>
          <span>团队与角色权限</span>
          <small>成员、角色、权限记录</small>
          <RightOutline />
        </button>
        <button type="button" onClick={() => void navigate('/features')}>
          <span>完整功能地图</span>
          <small>查看系统能力清单</small>
          <RightOutline />
        </button>
        <button
          type="button"
          onClick={() => {
            signOut();
            void navigate('/login');
          }}
        >
          <span>退出登录</span>
          <small>清除当前设备登录态</small>
          <RightOutline />
        </button>
      </section>
    </div>
  );
}
