import { computeAccounts, MAX_AMOUNT_CENTS } from './accounts.ts';
import type { Store } from './ports.ts';
import {
  computeResult,
  DomainError,
  MAX_COMMENT_LENGTH,
  shouldClose,
  toUtc,
  validateProposal,
} from './rules.ts';
import type {
  Meeting,
  MeetingDetail,
  MeetingPatch,
  NewExpense,
  NewProposal,
  Proposal,
  ProposalDetail,
  ProposalSummary,
  Role,
} from './types.ts';

export interface ServiceDeps {
  store: Store;
  now?: () => Date;
  newId?: () => string;
}

export function createServices({
  store,
  now = () => new Date(),
  newId = () => globalThis.crypto.randomUUID(),
}: ServiceDeps) {
  // Los no miembros reciben "no encontrado" para no revelar la existencia del recurso.
  function requireMember(groupId: string, userId: string): Role {
    const role = store.groups.findRole(groupId, userId);
    if (!role) throw new DomainError('not_found', 'Recurso no encontrado');
    return role;
  }

  function closeIfDue(proposalId: string): void {
    store.transaction(() => {
      const proposal = store.proposals.findById(proposalId);
      if (!proposal || proposal.status !== 'open') return;

      const instant = now();
      const voters = store.proposals.listVoters(proposalId);
      if (!shouldClose(proposal.votingDeadline, voters, instant)) return;

      const votes = store.proposals.listVotes(proposalId);
      const result = computeResult(store.proposals.listOptions(proposalId), votes);
      const timestamp = instant.toISOString();
      const closed = store.proposals.close(
        proposalId,
        {
          status: result.status,
          winningOptionId: result.winner?.id ?? null,
          tieDetected: result.tieDetected,
        },
        timestamp,
      );
      if (!closed || !result.winner) return;

      store.meetings.create(
        {
          id: newId(),
          proposalId,
          groupId: proposal.groupId,
          title: proposal.title,
          startsAt: result.winner.startsAt,
          place: null,
          createdAt: timestamp,
          updatedAt: timestamp,
          accountsClosedAt: null,
        },
        votes.filter((vote) => vote.optionId === result.winner.id).map((vote) => vote.userId),
      );
    });
  }

  function closeExpired(): void {
    for (const id of store.proposals.listExpiredOpenIds(now().toISOString())) closeIfDue(id);
  }

  function findVisibleProposal(proposalId: string, userId: string) {
    closeIfDue(proposalId);
    const proposal = store.proposals.findById(proposalId);
    if (!proposal) throw new DomainError('not_found', 'Propuesta no encontrada');
    const role = requireMember(proposal.groupId, userId);
    return { proposal, role };
  }

  function summarize(proposal: Proposal, userId: string): ProposalSummary {
    const voters = store.proposals.listVoters(proposal.id);
    return {
      ...proposal,
      responded: voters.filter((voter) => voter.respondedAt).length,
      total: voters.length,
      pendingMyVote:
        proposal.status === 'open' &&
        voters.some((voter) => voter.userId === userId && !voter.respondedAt),
      meetingId: store.meetings.findByProposal(proposal.id)?.id ?? null,
    };
  }

  function getProposal(proposalId: string, userId: string): ProposalDetail {
    const { proposal, role } = findVisibleProposal(proposalId, userId);
    const voters = store.proposals.listVoters(proposalId);
    const votes = store.proposals.listVotes(proposalId);
    const names = new Map(voters.map((voter) => [voter.userId, voter.displayName]));
    const open = proposal.status === 'open';

    return {
      ...summarize(proposal, userId),
      creatorName: store.users.findById(proposal.createdBy)?.displayName ?? '',
      // Mientras está abierta no se revelan los votos ajenos.
      options: store.proposals.listOptions(proposalId).map((option) => {
        const own = votes.filter((vote) => vote.optionId === option.id);
        return {
          ...option,
          votes: open ? null : own.length,
          voterNames: open ? [] : own.map((vote) => names.get(vote.userId) ?? ''),
        };
      }),
      voters,
      myOptionIds: votes.filter((vote) => vote.userId === userId).map((vote) => vote.optionId),
      canVote: open && names.has(userId),
      canClose: open && (role === 'admin' || proposal.createdBy === userId),
    };
  }

  function canEditMeeting(meeting: Meeting, userId: string, role: Role): boolean {
    return (
      role === 'admin' || store.proposals.findById(meeting.proposalId)?.createdBy === userId
    );
  }

  function getMeeting(meetingId: string, userId: string): MeetingDetail {
    const meeting = store.meetings.findById(meetingId);
    if (!meeting) throw new DomainError('not_found', 'Encuentro no encontrado');
    const role = requireMember(meeting.groupId, userId);
    const attendees = store.meetings.listAttendees(meetingId);
    const confirmed = attendees.filter((attendee) => attendee.status === 'confirmed');
    const expenses = store.meetings.listExpenses(meetingId);
    return {
      ...meeting,
      attendees,
      canEdit: canEditMeeting(meeting, userId, role),
      expenses,
      accounts: computeAccounts(confirmed, expenses),
      canAddExpense: !meeting.accountsClosedAt && confirmed.some((p) => p.userId === userId),
    };
  }

  function requireOpenAccounts(meeting: MeetingDetail): void {
    if (meeting.accountsClosedAt) {
      throw new DomainError('conflict', 'La juntada ya está finalizada');
    }
  }

  function setAccountsClosed(meetingId: string, userId: string, closed: boolean): MeetingDetail {
    store.transaction(() => {
      const meeting = getMeeting(meetingId, userId);
      if (!meeting.canEdit) {
        throw new DomainError('forbidden', 'Solo quien organiza o un admin puede hacerlo');
      }
      if (Boolean(meeting.accountsClosedAt) === closed) return;
      if (closed && !meeting.attendees.some((attendee) => attendee.status === 'confirmed')) {
        throw new DomainError('conflict', 'No hay asistentes confirmados para repartir los gastos');
      }
      const timestamp = now().toISOString();
      store.meetings.setAccountsClosed(meetingId, closed ? timestamp : null, timestamp);
    });
    return getMeeting(meetingId, userId);
  }

  return {
    closeIfDue,
    closeExpired,
    getProposal,
    getMeeting,

    listGroups: (userId: string) => store.groups.listForUser(userId),

    listMembers(groupId: string, userId: string) {
      requireMember(groupId, userId);
      return store.groups.listMembers(groupId);
    },

    listProposals(groupId: string, userId: string): ProposalSummary[] {
      requireMember(groupId, userId);
      closeExpired();
      return store.proposals.listByGroup(groupId).map((proposal) => summarize(proposal, userId));
    },

    createProposal(groupId: string, userId: string, input: NewProposal): ProposalDetail {
      const id = newId();
      store.transaction(() => {
        requireMember(groupId, userId);
        const instant = now();
        const valid = validateProposal(input, instant);
        store.proposals.create(
          {
            id,
            groupId,
            createdBy: userId,
            title: valid.title,
            status: 'open',
            createdAt: instant.toISOString(),
            votingDeadline: valid.votingDeadline,
            closedAt: null,
            winningOptionId: null,
            tieDetected: false,
          },
          valid.options.map((startsAt, position) => ({ id: newId(), startsAt, position })),
          store.groups.listMembers(groupId).map((member) => member.userId),
        );
      });
      return getProposal(id, userId);
    },

    vote(proposalId: string, userId: string, optionIds: string[]): ProposalDetail {
      // El cierre por vencimiento se confirma aparte para que el rechazo no lo revierta.
      closeIfDue(proposalId);
      store.transaction(() => {
        const proposal = store.proposals.findById(proposalId);
        if (!proposal) throw new DomainError('not_found', 'Propuesta no encontrada');
        requireMember(proposal.groupId, userId);
        if (!store.proposals.listVoters(proposalId).some((voter) => voter.userId === userId)) {
          throw new DomainError('forbidden', 'No integras el padrón de esta propuesta');
        }
        const instant = now();
        if (proposal.status !== 'open' || instant >= new Date(proposal.votingDeadline)) {
          throw new DomainError('conflict', 'La votación ya está cerrada');
        }
        const valid = new Set(store.proposals.listOptions(proposalId).map((option) => option.id));
        const selected = [...new Set(optionIds)];
        if (selected.some((id) => !valid.has(id))) {
          throw new DomainError('invalid', 'Hay opciones que no pertenecen a la propuesta');
        }
        store.proposals.saveResponse(proposalId, userId, selected, instant.toISOString());
        closeIfDue(proposalId);
      });
      return getProposal(proposalId, userId);
    },

    closeProposal(proposalId: string, userId: string): ProposalDetail {
      const { proposal, role } = findVisibleProposal(proposalId, userId);
      if (role !== 'admin' && proposal.createdBy !== userId) {
        throw new DomainError('forbidden', 'Solo quien creó la propuesta o un admin puede cerrarla');
      }
      if (proposal.status === 'open') {
        throw new DomainError('conflict', 'Aún faltan respuestas y el plazo no ha vencido');
      }
      return getProposal(proposalId, userId);
    },

    listMeetings(groupId: string, userId: string): MeetingDetail[] {
      requireMember(groupId, userId);
      closeExpired();
      return store.meetings.listByGroup(groupId).map((meeting) => getMeeting(meeting.id, userId));
    },

    updateMeeting(meetingId: string, userId: string, patch: MeetingPatch): MeetingDetail {
      store.transaction(() => {
        const current = getMeeting(meetingId, userId);
        if (!current.canEdit) {
          throw new DomainError('forbidden', 'No puedes editar este encuentro');
        }
        const instant = now();
        const startsAt = patch.startsAt ? toUtc(patch.startsAt) : current.startsAt;
        if (startsAt !== current.startsAt && Date.parse(startsAt) <= instant.getTime()) {
          throw new DomainError('invalid', 'La nueva fecha debe ser futura');
        }
        const place = patch.place === undefined ? current.place : patch.place?.trim() || null;
        store.meetings.update(meetingId, startsAt, place, instant.toISOString());

        if (patch.attendees) {
          // Cambiar asistentes alteraría el reparto ya calculado.
          requireOpenAccounts(current);
          const allowed = new Set(
            [...store.groups.listMembers(current.groupId), ...current.attendees].map(
              (person) => person.userId,
            ),
          );
          const ids = patch.attendees.map((attendee) => attendee.userId);
          if (new Set(ids).size !== ids.length || ids.some((id) => !allowed.has(id))) {
            throw new DomainError('invalid', 'La lista de asistentes no es válida');
          }
          store.meetings.setAttendees(meetingId, patch.attendees, instant.toISOString());
        }
      });
      return getMeeting(meetingId, userId);
    },

    addExpense(meetingId: string, userId: string, input: NewExpense): MeetingDetail {
      store.transaction(() => {
        const meeting = getMeeting(meetingId, userId);
        requireOpenAccounts(meeting);
        if (!meeting.canAddExpense) {
          throw new DomainError('forbidden', 'Solo los asistentes confirmados pueden anotar gastos');
        }
        const detail = input.detail.trim();
        const { amountCents } = input;
        if (!detail) throw new DomainError('invalid', 'El detalle es obligatorio');
        if (!Number.isInteger(amountCents) || amountCents <= 0 || amountCents > MAX_AMOUNT_CENTS) {
          throw new DomainError('invalid', 'El valor no es válido');
        }
        store.meetings.addExpense(meetingId, {
          id: newId(),
          userId,
          detail,
          amountCents,
          createdAt: now().toISOString(),
        });
      });
      return getMeeting(meetingId, userId);
    },

    deleteExpense(meetingId: string, userId: string, expenseId: string): MeetingDetail {
      store.transaction(() => {
        const meeting = getMeeting(meetingId, userId);
        requireOpenAccounts(meeting);
        const expense = meeting.expenses.find((item) => item.id === expenseId);
        if (!expense) throw new DomainError('not_found', 'Gasto no encontrado');
        if (expense.userId !== userId) {
          throw new DomainError('forbidden', 'Solo puedes borrar tus propios gastos');
        }
        store.meetings.deleteExpense(expenseId, now().toISOString());
      });
      return getMeeting(meetingId, userId);
    },

    // El chat admite a cualquier miembro del grupo, también con las cuentas finalizadas.
    listComments(meetingId: string, userId: string) {
      getMeeting(meetingId, userId);
      return store.meetings.listComments(meetingId);
    },

    addComment(meetingId: string, userId: string, text: string) {
      return store.transaction(() => {
        getMeeting(meetingId, userId);
        const body = text.trim();
        if (!body || body.length > MAX_COMMENT_LENGTH) {
          throw new DomainError('invalid', 'El mensaje está vacío o es demasiado largo');
        }
        store.meetings.addComment(meetingId, {
          id: newId(),
          userId,
          body,
          createdAt: now().toISOString(),
        });
        return store.meetings.listComments(meetingId);
      });
    },

    deleteMeeting(meetingId: string, userId: string): void {
      store.transaction(() => {
        const meeting = getMeeting(meetingId, userId);
        if (!meeting.canEdit) {
          throw new DomainError('forbidden', 'Solo quien organiza o un admin puede eliminarlo');
        }
        if (!meeting.accountsClosedAt) {
          throw new DomainError('conflict', 'Solo se pueden eliminar juntadas finalizadas');
        }
        store.meetings.delete(meetingId, now().toISOString());
      });
    },

    closeAccounts: (meetingId: string, userId: string) =>
      setAccountsClosed(meetingId, userId, true),

    reopenAccounts: (meetingId: string, userId: string) =>
      setAccountsClosed(meetingId, userId, false),
  };
}

export type Services = ReturnType<typeof createServices>;
