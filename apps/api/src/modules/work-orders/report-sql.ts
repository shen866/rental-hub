export const operatingOrdersSql = `SELECT link."roomId",w.id,w.status FROM maintenance_work_orders w JOIN work_order_rooms link ON w.id=link."workOrderId" WHERE w."apartmentId"=$1`;
