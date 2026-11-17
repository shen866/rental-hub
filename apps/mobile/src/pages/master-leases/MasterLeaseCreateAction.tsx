import { Button, Popup } from 'antd-mobile';
import { useState } from 'react';
import EntityPicker from '../../components/EntityPicker';
import MasterLeaseSignPopup from '../apartments/MasterLeaseSignPopup';
import layoutStyles from '../../styles/layout.module.css';
import popupStyles from '../../styles/popup.module.css';

/** 录入合同前独立选择公寓，不改变合同列表的筛选条件。 */
export default function MasterLeaseCreateAction({
  options,
  loading,
  error,
  onRetry,
  onSuccess,
}: {
  options: { label: string; value: string }[];
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  onSuccess: () => Promise<void>;
}) {
  const [choosing, setChoosing] = useState(false);
  const [apartmentId, setApartmentId] = useState<string[]>([]);
  const [signing, setSigning] = useState(false);
  return (
    <>
      <Button size="small" color="primary" onClick={() => setChoosing(true)}>
        录入合同
      </Button>
      <Popup
        visible={choosing}
        onMaskClick={() => setChoosing(false)}
        onClose={() => setChoosing(false)}
        showCloseButton
        bodyClassName={`${popupStyles.bottomSheetBody}`}
        destroyOnClose
      >
        <div className={popupStyles.formPopup}>
          <h2 className={popupStyles.popupTitle}>选择签约公寓</h2>
          <div className={layoutStyles.filterPanel}>
            <EntityPicker
              title="公寓"
              placeholder="选择公寓"
              options={options}
              value={apartmentId}
              onChange={setApartmentId}
              loading={loading}
              error={error}
              onRetry={onRetry}
            />
            <Button
              block
              color="primary"
              disabled={!apartmentId[0]}
              onClick={() => {
                setChoosing(false);
                setSigning(true);
              }}
            >
              下一步
            </Button>
          </div>
        </div>
      </Popup>
      <MasterLeaseSignPopup
        apartmentId={apartmentId[0] ?? ''}
        visible={signing}
        onClose={() => setSigning(false)}
        onSuccess={onSuccess}
        canViewLandlords
      />
    </>
  );
}
