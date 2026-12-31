export type Role = 'admin' | 'member';
export type ProposalStatus = 'open' | 'closed' | 'sin_disponibilidad';
export type AttendanceStatus = 'confirmed' | 'declined';

export interface User {
  id: string;
  email: string;
  displayName: string;
}

export interface UserRecord extends User {
  passwordHash: string;
}

export interface Group {
  id: string;
  name: string;
  role: Role;
}

export interface Member {
  userId: string;
  displayName: string;
  role: Role;
}

export interface Proposal {
  id: string;
  groupId: string;
  createdBy: string;
  title: string;
  status: ProposalStatus;
  createdAt: string;
  votingDeadline: string;
  closedAt: string | null;
  winningOptionId: string | null;
  tieDetected: boolean;
}

export interface DateOption {
  id: string;
  startsAt: string;
  position: number;
}

export interface Voter {
  userId: string;
  displayName: string;
  respondedAt: string | null;
}

export interface Vote {
  optionId: string;
  userId: string;
}

export interface Meeting {
  id: string;
  proposalId: string;
  groupId: string;
  title: string;
  startsAt: string;
  place: string | null;
  createdAt: string;
  updatedAt: string;
  accountsClosedAt: string | null;
}

export interface Expense {
  id: string;
  userId: string;
  displayName: string;
  detail: string;
  amountCents: number;
  createdAt: string;
}

export interface Comment {
  id: string;
  userId: string;
  displayName: string;
  body: string;
  createdAt: string;
}

export interface Balance {
  userId: string;
  displayName: string;
  contributedCents: number;
  shareCents: number;
  /** Positivo: debe cobrar. Negativo: debe pagar. */
  balanceCents: number;
}

export interface Transfer {
  fromUserId: string;
  toUserId: string;
  amountCents: number;
}

export interface Accounts {
  totalCents: number;
  balances: Balance[];
  transfers: Transfer[];
}

export interface NewExpense {
  detail: string;
  amountCents: number;
}

export interface Attendee {
  userId: string;
  displayName: string;
  status: AttendanceStatus;
}

export interface ProposalSummary extends Proposal {
  responded: number;
  total: number;
  pendingMyVote: boolean;
  meetingId: string | null;
}

export interface ProposalDetail extends ProposalSummary {
  creatorName: string;
  options: (DateOption & { votes: number | null; voterNames: string[] })[];
  voters: Voter[];
  myOptionIds: string[];
  canVote: boolean;
  canClose: boolean;
}

export interface MeetingDetail extends Meeting {
  attendees: Attendee[];
  canEdit: boolean;
  expenses: Expense[];
  accounts: Accounts;
  canAddExpense: boolean;
}

export interface NewProposal {
  title: string;
  options: string[];
  votingDeadline: string;
}

export interface MeetingPatch {
  startsAt?: string;
  place?: string | null;
  attendees?: { userId: string; status: AttendanceStatus }[];
}
