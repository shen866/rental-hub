import { useReducer, useState, useRef, useLayoutEffect } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  AppOutline,
  DownOutline,
  UserOutline,
  HistogramOutline,
} from 'antd-mobile-icons';
import { useAuthControllerGetProfile } from '@rental-hub/api-client';
import ScopePicker, { all } from '../auth/ScopePicker';
import OperatingView from '../auth/OperatingView';
import Drawer from './Drawer';
import Notice from './Notice';

/** 导航共用同一经营范围，切换时卸载旧视图并重置滚动位置。 */
export default function ManagementShell({
  onLogout,
}: {
  onLogout: () => void;
}) {
  const { pathname } = useLocation();
  const content = useRef<HTMLElement>(null);
  const [panel, setPanel] = useState<'scope' | 'user' | null>(null);
  const [selection, setSelection] = useState(all);
  const [version, refresh] = useReducer((n: number) => n + 1, 0);
  const profile = useAuthControllerGetProfile<string, Error>({
    query: { select: ({ data }) => (data ? data.username : '') },
  });
  useLayoutEffect(() => {
    content.current?.scrollTo(0, 0);
  }, [pathname]);
  const close = () => setPanel(null);
  return (
    <div className="shell">
      <nav aria-label="主导航">
        <strong className="brand">
          <AppOutline />
          RentalHub
        </strong>
        <NavLink to="/">
          <HistogramOutline />
          工作台
        </NavLink>
        <NavLink to="/rooms">
          <AppOutline />
          房源
        </NavLink>
      </nav>
      <header>
        <h1>{pathname === '/rooms' ? '房源' : '工作台'}</h1>
        <button
          className="switch"
          aria-haspopup="dialog"
          onClick={() => setPanel('scope')}
        >
          <span>{selection.name}</span>
          <DownOutline />
        </button>
        <button aria-label="个人账号" onClick={() => setPanel('user')}>
          <UserOutline />
        </button>
      </header>
      <main key={version} ref={content}>
        {profile.error ? (
          <Notice error={profile.error} retry={() => void profile.refetch()} />
        ) : profile.isPending ? (
          <Notice message="正在验证账号…" />
        ) : (
          <OperatingView selection={selection} refresh={refresh} />
        )}
      </main>
      {panel === 'scope' && (
        <ScopePicker
          current={selection}
          onClose={close}
          onSelect={(value) => {
            close();
            setSelection(value);
            refresh();
          }}
        />
      )}
      {panel === 'user' && (
        <Drawer title="个人账号" onClose={close}>
          <strong>{profile.data}</strong>
          <button className="option" onClick={onLogout}>
            退出登录
          </button>
        </Drawer>
      )}
    </div>
  );
}
