import { Column } from 'typeorm';

export abstract class OrganizationScopedEntity {
  @Column({ type: 'uuid', nullable: true })
  organizationId?: string | null;
}
