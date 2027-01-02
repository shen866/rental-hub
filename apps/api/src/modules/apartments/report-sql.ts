export const operatingRoomsSql = `SELECT id,"roomNo",floor,status,"vacantSince" FROM rooms WHERE "apartmentId"=$1 AND "deletedAt" IS NULL AND ("importBatchId" IS NULL OR "managedAt" IS NOT NULL)`;
