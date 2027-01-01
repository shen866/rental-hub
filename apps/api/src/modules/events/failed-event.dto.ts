export class FailedEventDto {
  id: string;
  apartmentId: string;
  apartmentName: string;
  suspended: boolean;
  eventType: string;
  attempts: number;
  lastError: string | null;
  createdAt: Date;
}
