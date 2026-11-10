import { useNavigate } from 'react-router-dom';
import { useRentalData } from '../../data/RentalDataContext';
import ApartmentForm from './ApartmentForm';

export default function AddApartmentPage() {
  const navigate = useNavigate();
  const { refresh } = useRentalData();
  return (
    <ApartmentForm
      open
      presentation="page"
      onClose={() => void navigate(-1)}
      onSaved={() => {
        void refresh();
        void navigate('/apartments', { replace: true });
      }}
    />
  );
}
