// The ussd-session interface is not a DB model so it stays as-is.
// All other types are re-exported from their respective files,
// which now source from @prisma/client.
export * from './tenant.interface';
export * from './ussd-session.interface';
export * from './order.interface';
export * from './workshop.interface';
