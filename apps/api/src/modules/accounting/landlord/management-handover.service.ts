import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ManagementHandover } from '../../master-leases/entities/management-handover.entity';

@Injectable()
export class ManagementHandoverService {
  constructor(private readonly db: DataSource) {}

  get(masterLeaseId: string) {
    return this.db
      .getRepository(ManagementHandover)
      .findOneBy({ masterLeaseId });
  }
}
