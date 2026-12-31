import type {
  Attendee,
  AttendanceStatus,
  Comment,
  DateOption,
  Expense,
  Group,
  Meeting,
  Member,
  Proposal,
  Role,
  UserRecord,
  Vote,
  Voter,
} from './types.ts';

export interface UserRepository {
  findByEmail(email: string): UserRecord | null;
  findById(id: string): UserRecord | null;
  create(user: UserRecord, now: string): void;
}

export interface SessionRepository {
  create(tokenHash: string, userId: string, expiresAt: string, now: string): void;
  findUserId(tokenHash: string, now: string): string | null;
  delete(tokenHash: string): void;
  deleteExpired(now: string): void;
}

export interface GroupRepository {
  create(id: string, name: string, createdBy: string, now: string): void;
  addMember(groupId: string, userId: string, role: Role, now: string): void;
  removeMember(groupId: string, userId: string, now: string): void;
  listForUser(userId: string): Group[];
  findRole(groupId: string, userId: string): Role | null;
  listMembers(groupId: string): Member[];
}

export interface ProposalRepository {
  create(proposal: Proposal, options: DateOption[], voterIds: string[]): void;
  findById(id: string): Proposal | null;
  listByGroup(groupId: string): Proposal[];
  listExpiredOpenIds(now: string): string[];
  listOptions(proposalId: string): DateOption[];
  listVoters(proposalId: string): Voter[];
  listVotes(proposalId: string): Vote[];
  /** Reemplaza la respuesta completa del usuario y la marca como respondida. */
  saveResponse(proposalId: string, userId: string, optionIds: string[], now: string): void;
  close(
    proposalId: string,
    result: Pick<Proposal, 'status' | 'winningOptionId' | 'tieDetected'>,
    now: string,
  ): boolean;
}

export interface MeetingRepository {
  create(meeting: Meeting, attendeeIds: string[]): void;
  findById(id: string): Meeting | null;
  findByProposal(proposalId: string): Meeting | null;
  listByGroup(groupId: string): Meeting[];
  /** Borrado lógico: el encuentro deja de ser visible. */
  delete(id: string, now: string): void;
  listAttendees(meetingId: string): Attendee[];
  update(id: string, startsAt: string, place: string | null, now: string): void;
  setAttendees(
    meetingId: string,
    attendees: { userId: string; status: AttendanceStatus }[],
    now: string,
  ): void;
  setAccountsClosed(id: string, closedAt: string | null, now: string): void;
  listExpenses(meetingId: string): Expense[];
  addExpense(meetingId: string, expense: Omit<Expense, 'displayName'>): void;
  deleteExpense(expenseId: string, now: string): void;
  listComments(meetingId: string): Comment[];
  addComment(meetingId: string, comment: Omit<Comment, 'displayName'>): void;
}

export interface Store {
  /** Transacción reentrante: si `work` lanza, se revierte todo. */
  transaction<T>(work: () => T): T;
  users: UserRepository;
  sessions: SessionRepository;
  groups: GroupRepository;
  proposals: ProposalRepository;
  meetings: MeetingRepository;
}
