import {
  DEMO_GROUPS,
  DEMO_USERS,
  type Attendee,
  type Comment,
  type DateOption,
  type Expense,
  type Meeting,
  type Proposal,
  type Role,
  type Store,
  type UserRecord,
  type Vote,
  type Voter,
} from '@pa-cuando/domain';

export interface DemoState {
  users: UserRecord[];
  groups: { id: string; name: string }[];
  members: { groupId: string; userId: string; role: Role; removed: boolean }[];
  proposals: Proposal[];
  options: (DateOption & { proposalId: string })[];
  voters: { proposalId: string; userId: string; respondedAt: string | null }[];
  votes: (Vote & { proposalId: string })[];
  meetings: (Meeting & { removed: boolean })[];
  attendees: (Omit<Attendee, 'displayName'> & { meetingId: string })[];
  expenses: (Omit<Expense, 'displayName'> & { meetingId: string })[];
  comments: (Omit<Comment, 'displayName'> & { meetingId: string })[];
}

export function seedState(): DemoState {
  const users = DEMO_USERS.map((user) => ({ id: crypto.randomUUID(), passwordHash: '', ...user }));
  const groups = DEMO_GROUPS.map((group) => ({ id: crypto.randomUUID(), ...group }));
  return {
    users,
    groups: groups.map(({ id, name }) => ({ id, name })),
    members: groups.flatMap((group) =>
      group.members.map(([email, role]) => ({
        groupId: group.id,
        userId: users.find((user) => user.email === email)!.id,
        role,
        removed: false,
      })),
    ),
    proposals: [],
    options: [],
    voters: [],
    votes: [],
    meetings: [],
    attendees: [],
    expenses: [],
    comments: [],
  };
}

/** Implementa los contratos del dominio sobre datos en memoria del navegador. */
export function createMemoryStore(initial: DemoState): { store: Store; snapshot(): DemoState } {
  let state = initial;
  let depth = 0;

  const nameOf = (userId: string) => state.users.find((u) => u.id === userId)?.displayName ?? '';
  const withName = <T extends { userId: string }>(row: T) => ({
    ...row,
    displayName: nameOf(row.userId),
  });
  const byName = (a: { displayName: string }, b: { displayName: string }) =>
    a.displayName.localeCompare(b.displayName);
  // Los servicios reciben copias: solo el repositorio modifica el estado.
  const copy = <T>(value: T): T => structuredClone(value);
  // Quita las columnas que solo usa el almacenamiento, como hacen las consultas SQL.
  const without = <T extends object, K extends keyof T>(row: T, key: K): Omit<T, K> => {
    const result = { ...row };
    delete result[key];
    return result;
  };
  const toMeeting = (row: DemoState['meetings'][number]) => without(row, 'removed');
  const findMeeting = (match: (meeting: Meeting) => boolean) => {
    const found = state.meetings.find((m) => !m.removed && match(m));
    return found ? toMeeting(copy(found)) : null;
  };
  const meetingById = (id: string) => state.meetings.find((m) => m.id === id)!;

  const store: Store = {
    transaction(work) {
      if (depth > 0) return work();
      const backup = copy(state);
      depth++;
      try {
        return work();
      } catch (error) {
        state = backup;
        throw error;
      } finally {
        depth--;
      }
    },

    users: {
      findByEmail: (email) => copy(state.users.find((u) => u.email === email) ?? null),
      findById: (id) => copy(state.users.find((u) => u.id === id) ?? null),
      create: (user) => void state.users.push(copy(user)),
    },

    // La demo guarda la sesión aparte; estas operaciones no se usan.
    sessions: {
      create: () => {},
      findUserId: () => null,
      delete: () => {},
      deleteExpired: () => {},
    },

    groups: {
      create: (id, name) => void state.groups.push({ id, name }),
      addMember(groupId, userId, role) {
        state.members = state.members.filter((m) => m.groupId !== groupId || m.userId !== userId);
        state.members.push({ groupId, userId, role, removed: false });
      },
      removeMember(groupId, userId) {
        for (const member of state.members) {
          if (member.groupId === groupId && member.userId === userId) member.removed = true;
        }
      },
      listForUser: (userId) =>
        state.members
          .filter((m) => m.userId === userId && !m.removed)
          .map((m) => ({ ...state.groups.find((g) => g.id === m.groupId)!, role: m.role }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      findRole: (groupId, userId) =>
        state.members.find((m) => m.groupId === groupId && m.userId === userId && !m.removed)
          ?.role ?? null,
      listMembers: (groupId) =>
        state.members
          .filter((m) => m.groupId === groupId && !m.removed)
          .map((m) => ({ userId: m.userId, role: m.role, displayName: nameOf(m.userId) }))
          .sort(byName),
    },

    proposals: {
      create(proposal, options, voterIds) {
        state.proposals.push(copy(proposal));
        state.options.push(...options.map((o) => ({ ...o, proposalId: proposal.id })));
        state.voters.push(
          ...voterIds.map((userId) => ({ proposalId: proposal.id, userId, respondedAt: null })),
        );
      },
      findById: (id) => copy(state.proposals.find((p) => p.id === id) ?? null),
      listByGroup: (groupId) =>
        copy(state.proposals.filter((p) => p.groupId === groupId)).sort((a, b) =>
          b.createdAt.localeCompare(a.createdAt),
        ),
      listExpiredOpenIds: (now) =>
        state.proposals
          .filter((p) => p.status === 'open' && p.votingDeadline <= now)
          .map((p) => p.id),
      listOptions: (proposalId) =>
        state.options
          .filter((o) => o.proposalId === proposalId)
          .map(({ id, startsAt, position }) => ({ id, startsAt, position }))
          .sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
      listVoters: (proposalId): Voter[] =>
        state.voters
          .filter((v) => v.proposalId === proposalId)
          .map(({ userId, respondedAt }) => withName({ userId, respondedAt }))
          .sort(byName),
      listVotes: (proposalId) =>
        state.votes
          .filter((v) => v.proposalId === proposalId)
          .map(({ optionId, userId }) => ({ optionId, userId })),
      saveResponse(proposalId, userId, optionIds, now) {
        state.votes = state.votes.filter((v) => v.proposalId !== proposalId || v.userId !== userId);
        state.votes.push(...optionIds.map((optionId) => ({ proposalId, optionId, userId })));
        state.voters.find((v) => v.proposalId === proposalId && v.userId === userId)!.respondedAt =
          now;
      },
      close(proposalId, result, now) {
        const proposal = state.proposals.find((p) => p.id === proposalId);
        if (proposal?.status !== 'open') return false;
        Object.assign(proposal, result, { closedAt: now });
        return true;
      },
    },

    meetings: {
      create(meeting, attendeeIds) {
        state.meetings.push({ ...meeting, removed: false });
        state.attendees.push(
          ...attendeeIds.map((userId) => ({
            meetingId: meeting.id,
            userId,
            status: 'confirmed' as const,
          })),
        );
      },
      findById: (id) => findMeeting((m) => m.id === id),
      findByProposal: (id) => findMeeting((m) => m.proposalId === id),
      listByGroup: (groupId) =>
        copy(state.meetings.filter((m) => m.groupId === groupId && !m.removed))
          .map(toMeeting)
          .sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
      delete(id) {
        meetingById(id).removed = true;
      },
      listAttendees: (meetingId) =>
        state.attendees
          .filter((a) => a.meetingId === meetingId)
          .map(({ userId, status }) => withName({ userId, status }))
          .sort(byName),
      update(id, startsAt, place, now) {
        Object.assign(meetingById(id), { startsAt, place, updatedAt: now });
      },
      setAttendees(meetingId, attendees) {
        state.attendees = state.attendees.filter((a) => a.meetingId !== meetingId);
        state.attendees.push(...attendees.map((a) => ({ ...a, meetingId })));
      },
      setAccountsClosed(id, closedAt, now) {
        Object.assign(meetingById(id), { accountsClosedAt: closedAt, updatedAt: now });
      },
      listExpenses: (meetingId) =>
        state.expenses
          .filter((e) => e.meetingId === meetingId)
          .map((expense) => withName(without(expense, 'meetingId'))),
      addExpense: (meetingId, expense) => void state.expenses.push({ ...expense, meetingId }),
      deleteExpense(expenseId) {
        state.expenses = state.expenses.filter((e) => e.id !== expenseId);
      },
      listComments: (meetingId) =>
        state.comments
          .filter((c) => c.meetingId === meetingId)
          .map((comment) => withName(without(comment, 'meetingId'))),
      addComment: (meetingId, comment) => void state.comments.push({ ...comment, meetingId }),
    },
  };

  return { store, snapshot: () => state };
}
