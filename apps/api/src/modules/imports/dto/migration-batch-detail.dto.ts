import { ImportBatch } from '../entities/import-batch.entity';

export class MigrationContractReviewDto {
  rowNumber: number;
  nextCycle?: string;
  settledAmount: number;
}

export class MigrationReviewDto {
  matchedApartmentId?: string;
  matchedApartmentName?: string;
  matchedAddress?: string;
  roomCount: number;
  currentRooms?: number;
  newRooms?: number;
  roomLimit?: number;
  vacantRooms: number;
  leaseCount: number;
  received: number;
  paid: number;
  tenantDeposits: number;
  landlordDeposit: number;
  apartments: MigrationContractReviewDto[];
  leases: MigrationContractReviewDto[];
}

export class MigrationBatchDetailDto extends ImportBatch {
  review?: MigrationReviewDto;
}
