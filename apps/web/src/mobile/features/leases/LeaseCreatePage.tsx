import { useNavigate, useSearchParams } from 'react-router-dom';
import { useRentalData } from '../../data/RentalDataContext';
import LeaseForm from './LeaseForm';

export default function LeaseCreatePage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { refresh } = useRentalData();
  return (
    <LeaseForm
      open
      presentation="page"
      initialRoomId={params.get('roomId') ?? ''}
      onClose={() => void navigate(-1)}
      onSaved={() => {
        void refresh();
        void navigate('/leases', { replace: true });
      }}
    />
  );
}
