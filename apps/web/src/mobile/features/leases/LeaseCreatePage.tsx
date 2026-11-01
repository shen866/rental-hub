import { useNavigate, useSearchParams } from 'react-router-dom';
import { useRentalData } from '../../data/RentalDataContext';
import LeaseForm from './LeaseForm';

export default function LeaseCreatePage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { refresh } = useRentalData();
  const initialRoomId = params.get('roomId') ?? '';
  return (
    <LeaseForm
      key={initialRoomId || 'unselected'}
      open
      presentation="page"
      initialRoomId={initialRoomId}
      onClose={() => void navigate(-1)}
      onSaved={(newLeaseId) => {
        void refresh();
        void navigate(newLeaseId ? `/leases/${newLeaseId}` : '/leases', {
          replace: true,
        });
      }}
    />
  );
}
