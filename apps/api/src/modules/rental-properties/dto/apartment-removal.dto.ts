import { Equals, IsString, Matches } from 'class-validator';
export class ApartmentRemovalDto {
  @IsString() @Matches(/\S/) name: string;
  @Equals(true) acknowledged: boolean;
  @Matches(/^[a-f0-9]{64}$/) token: string;
}
export class ApartmentImpactDto {
  id: string;
  name: string;
  code?: string;
  rooms: number;
  contracts: number;
  occupied: number;
  leases: number;
  bookings: number;
  bills: number;
  payments: number;
  deposits: number;
  exits: number;
  orders: number;
  readings: number;
  token: string;
}
