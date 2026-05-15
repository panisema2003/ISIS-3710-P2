export enum LoanStatus {
  ACTIVE = 'active',
  RETURNED = 'returned',
  OVERDUE = 'overdue',
  LOST = 'lost',
}

export const TERMINAL_STATUSES = [LoanStatus.RETURNED, LoanStatus.LOST] as const;
