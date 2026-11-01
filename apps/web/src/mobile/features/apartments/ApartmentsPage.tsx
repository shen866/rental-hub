import { SearchBar } from 'antd-mobile';
import { AddOutline } from 'antd-mobile-icons';
import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { PERMISSIONS, usePermission } from '../../auth/permissions';
import HeaderIconButton from '../../components/HeaderIconButton';
import { useHeaderAction } from '../../components/AppHeaderContext';
import { ListState } from '../../components/UI';
import { useRentalData } from '../../data/RentalDataContext';
import { useUrlParam } from '../../hooks/useUrlParam';
import ApartmentCard from './ApartmentCard';

/** 公寓总览；点击卡片进入当前公寓的房间状态概览。 */
export default function ApartmentsPage() {
  const navigate = useNavigate();
  const { apartments, bills, loading, error, retry } = useRentalData();
  const [query, setQuery] = useUrlParam('keyword');
  const can = usePermission();
  const headerAction = useMemo(
    () =>
      can(PERMISSIONS.apartmentManage) ? (
        <HeaderIconButton
          label="新增公寓"
          icon={<AddOutline />}
          onClick={() => void navigate('/apartments/new')}
        />
      ) : null,
    [can, navigate],
  );
  useHeaderAction(headerAction);
  const filtered = apartments.filter((apartment) =>
    `${apartment.name}${apartment.address}`.includes(query),
  );
  const rooms = apartments.flatMap((apartment) => apartment.rooms);
  const occupied = rooms.filter((room) => room.status === 'OCCUPIED').length;

  return (
    <div className="page standard-page apartments-page">
      <SearchBar
        className="soft-search-bar"
        placeholder="搜索公寓名称 / 地址"
        value={query}
        onChange={setQuery}
      />
      <p className="list-summary">
        共 {apartments.length} 处公寓 · {rooms.length} 间房 · 在租 {occupied} 间
      </p>
      <ListState
        loading={loading}
        error={error}
        onRetry={() => void retry()}
        empty={!filtered.length}
        emptyText={query ? '没有匹配的公寓' : '先新增一处公寓'}
      />
      <section className="apartment-list" aria-label="公寓列表">
        {filtered.map((apartment) => (
          <ApartmentCard
            key={apartment.id}
            apartment={apartment}
            bills={bills}
            onClick={() => void navigate(`/apartments/${apartment.id}/rooms`)}
          />
        ))}
      </section>
      {!!filtered.length && <p className="page-end">— 已经到底了 —</p>}
    </div>
  );
}
