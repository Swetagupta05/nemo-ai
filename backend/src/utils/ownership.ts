import { AppError } from '../middleware/errorHandler';

export function assertResourceOwner<T extends { userId: string }>(
  record: T | null,
  userId: string,
  label: string
): T {
  if (!record) {
    throw new AppError(`${label} not found.`, 404, 'NOT_FOUND');
  }
  if (record.userId !== userId) {
    throw new AppError(
      `You do not have permission to access this ${label.toLowerCase()}.`,
      403,
      'FORBIDDEN'
    );
  }
  return record;
}
