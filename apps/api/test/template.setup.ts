import { newDatabaseName } from './test-database';

export default function setup() {
  process.env.RENTAL_JEST_TEMPLATE = newDatabaseName();
}
