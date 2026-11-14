import { Button, Card, Popup, Tabs } from 'antd-mobile';
import { RightOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import type { Apartment } from '@rental-hub/api-client';
import DescriptionList from '../../components/DescriptionList';
import MasterLeaseCard from './MasterLeaseCard';

/** 经营中公寓的单行资料入口，通过底部弹层查看基本与合同信息。 */
export default function ApartmentProfilePopup({
  apartment,
  canManage,
  onEdit,
}: {
  apartment: Apartment;
  canManage: boolean;
  onEdit: () => void;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <>
      <Card className="section-card">
        <button
          type="button"
          className="apartment-profile-entry"
          onClick={() => setVisible(true)}
        >
          <strong>公寓资料</strong>
          <span>基本信息 · 合同信息</span>
          <RightOutline />
        </button>
      </Card>
      <Popup
        visible={visible}
        onMaskClick={() => setVisible(false)}
        onClose={() => setVisible(false)}
        bodyClassName="bottom-sheet-body"
        showCloseButton
        destroyOnClose
      >
        <div className="form-popup">
          <h2 className="popup-title">公寓资料</h2>
          <Tabs className="mobile-tabs">
            <Tabs.Tab title="基本信息" key="basic">
              <div className="popup-section">
                <DescriptionList
                  items={[
                    { label: '公寓名称', value: apartment.name },
                    { label: '地址', value: apartment.address },
                    {
                      label: '房间数量',
                      value: `${apartment.rooms?.length ?? 0} 间`,
                    },
                    {
                      label: '水电收费方式',
                      value:
                        apartment.pricingMode ===
                        'UTILITY_MARGIN_AND_MANAGEMENT_FEE'
                          ? '管理费和水电差价'
                          : apartment.pricingMode === 'UTILITY_MARGIN'
                            ? '仅收水电差价'
                            : '仅收管理费',
                    },
                  ]}
                />
                {canManage && (
                  <Button
                    block
                    color="primary"
                    fill="outline"
                    onClick={() => {
                      setVisible(false);
                      onEdit();
                    }}
                  >
                    编辑公寓资料
                  </Button>
                )}
              </div>
            </Tabs.Tab>
            <Tabs.Tab title="合同信息" key="contract">
              <MasterLeaseCard apartmentId={apartment.id} />
            </Tabs.Tab>
          </Tabs>
        </div>
      </Popup>
    </>
  );
}
