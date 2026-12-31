import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import type {
  Attendee,
  Comment,
  DateOption,
  Expense,
  Group,
  Meeting,
  Member,
  Proposal,
  Role,
  Store,
  UserRecord,
  Vote,
  Voter,
} from '@pa-cuando/domain';

export const DEFAULT_DATABASE_PATH = fileURLToPath(
  new URL('../../../data/pa-cuando.sqlite', import.meta.url),
);

function migrate(db: DatabaseSync): void {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT)');
  const directory = new URL('./migrations/', import.meta.url);
  for (const name of readdirSync(directory).sort()) {
    db.exec('BEGIN IMMEDIATE');
    try {
      if (!db.prepare('SELECT 1 FROM schema_migrations WHERE name = ?').get(name)) {
        db.exec(readFileSync(new URL(name, directory), 'utf8'));
        db.prepare('INSERT INTO schema_migrations VALUES (?, ?)').run(name, new Date().toISOString());
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
}

const USER_COLUMNS = 'id, email, display_name AS displayName, password_hash AS passwordHash';
const PROPOSAL_COLUMNS = `id, group_id AS groupId, created_by AS createdBy, title, status,
  created_at AS createdAt, voting_deadline AS votingDeadline, closed_at AS closedAt,
  winning_option_id AS winningOptionId, tie_detected AS tieDetected`;
const MEETING_SELECT = `SELECT m.id, m.proposal_id AS proposalId, p.group_id AS groupId, m.title,
  m.starts_at AS startsAt, m.place, m.created_at AS createdAt, m.updated_at AS updatedAt,
  m.accounts_closed_at AS accountsClosedAt
  FROM meetings m JOIN proposals p ON p.id = m.proposal_id`;

export interface SqliteStore extends Store {
  close(): void;
  reset(): void;
}

export function openStore(path: string = DEFAULT_DATABASE_PATH): SqliteStore {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL');
  migrate(db);

  const run = (sql: string, ...params: SQLInputValue[]) => db.prepare(sql).run(...params);
  const get = <T>(sql: string, ...params: SQLInputValue[]) => {
    const row = db.prepare(sql).get(...params);
    return row ? ({ ...row } as T) : null;
  };
  const all = <T>(sql: string, ...params: SQLInputValue[]) =>
    db.prepare(sql).all(...params).map((row) => ({ ...row }) as T);

  let depth = 0;
  function transaction<T>(work: () => T): T {
    if (depth > 0) return work();
    db.exec('BEGIN IMMEDIATE');
    depth++;
    try {
      const result = work();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    } finally {
      depth--;
    }
  }

  const toProposal = (row: Proposal): Proposal => ({ ...row, tieDetected: Boolean(row.tieDetected) });

  return {
    transaction,
    close: () => db.close(),

    reset() {
      transaction(() => {
        db.exec('PRAGMA defer_foreign_keys = ON');
        for (const table of [
          'comments',
          'expenses',
          'meeting_attendees',
          'meetings',
          'votes',
          'proposal_voters',
          'date_options',
          'proposals',
          'group_members',
          'groups',
          'sessions',
          'users',
        ]) {
          db.exec(`DELETE FROM ${table}`);
        }
      });
    },

    users: {
      findByEmail: (email) =>
        get<UserRecord>(
          `SELECT ${USER_COLUMNS} FROM users WHERE email = ? AND deleted_at IS NULL`,
          email,
        ),
      findById: (id) => get<UserRecord>(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`, id),
      create(user, now) {
        run(
          `INSERT INTO users (id, email, password_hash, display_name, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
          user.id,
          user.email,
          user.passwordHash,
          user.displayName,
          now,
          now,
        );
      },
    },

    sessions: {
      create(tokenHash, userId, expiresAt, now) {
        run('INSERT INTO sessions VALUES (?, ?, ?, ?)', tokenHash, userId, expiresAt, now);
      },
      findUserId: (tokenHash, now) =>
        get<{ userId: string }>(
          'SELECT user_id AS userId FROM sessions WHERE token_hash = ? AND expires_at > ?',
          tokenHash,
          now,
        )?.userId ?? null,
      delete(tokenHash) {
        run('DELETE FROM sessions WHERE token_hash = ?', tokenHash);
      },
      deleteExpired(now) {
        run('DELETE FROM sessions WHERE expires_at <= ?', now);
      },
    },

    groups: {
      create(id, name, createdBy, now) {
        run(
          'INSERT INTO groups (id, name, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
          id,
          name,
          createdBy,
          now,
          now,
        );
      },
      addMember(groupId, userId, role, now) {
        run(
          `INSERT INTO group_members (group_id, user_id, role, joined_at, updated_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT (group_id, user_id) DO UPDATE
           SET role = excluded.role, updated_at = excluded.updated_at, deleted_at = NULL`,
          groupId,
          userId,
          role,
          now,
          now,
        );
      },
      removeMember(groupId, userId, now) {
        run(
          'UPDATE group_members SET deleted_at = ?, updated_at = ? WHERE group_id = ? AND user_id = ?',
          now,
          now,
          groupId,
          userId,
        );
      },
      listForUser: (userId) =>
        all<Group>(
          `SELECT g.id, g.name, gm.role FROM groups g
           JOIN group_members gm ON gm.group_id = g.id
           WHERE gm.user_id = ? AND gm.deleted_at IS NULL AND g.deleted_at IS NULL
           ORDER BY g.name`,
          userId,
        ),
      findRole: (groupId, userId) =>
        get<{ role: Role }>(
          'SELECT role FROM group_members WHERE group_id = ? AND user_id = ? AND deleted_at IS NULL',
          groupId,
          userId,
        )?.role ?? null,
      listMembers: (groupId) =>
        all<Member>(
          `SELECT u.id AS userId, u.display_name AS displayName, gm.role FROM group_members gm
           JOIN users u ON u.id = gm.user_id
           WHERE gm.group_id = ? AND gm.deleted_at IS NULL ORDER BY u.display_name`,
          groupId,
        ),
    },

    proposals: {
      create(proposal, options, voterIds) {
        const now = proposal.createdAt;
        run(
          `INSERT INTO proposals
           (id, group_id, created_by, title, status, created_at, updated_at, voting_deadline)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          proposal.id,
          proposal.groupId,
          proposal.createdBy,
          proposal.title,
          proposal.status,
          now,
          now,
          proposal.votingDeadline,
        );
        for (const option of options) {
          run(
            'INSERT INTO date_options VALUES (?, ?, ?, ?, ?)',
            option.id,
            proposal.id,
            option.startsAt,
            option.position,
            now,
          );
        }
        for (const userId of voterIds) {
          run(
            `INSERT INTO proposal_voters (proposal_id, user_id, created_at, updated_at)
             VALUES (?, ?, ?, ?)`,
            proposal.id,
            userId,
            now,
            now,
          );
        }
      },
      findById(id) {
        const row = get<Proposal>(`SELECT ${PROPOSAL_COLUMNS} FROM proposals WHERE id = ?`, id);
        return row && toProposal(row);
      },
      listByGroup: (groupId) =>
        all<Proposal>(
          `SELECT ${PROPOSAL_COLUMNS} FROM proposals
           WHERE group_id = ? AND deleted_at IS NULL ORDER BY created_at DESC`,
          groupId,
        ).map(toProposal),
      listExpiredOpenIds: (now) =>
        all<{ id: string }>(
          `SELECT id FROM proposals WHERE status = 'open' AND voting_deadline <= ?`,
          now,
        ).map((row) => row.id),
      listOptions: (proposalId) =>
        all<DateOption>(
          `SELECT id, starts_at AS startsAt, position FROM date_options
           WHERE proposal_id = ? ORDER BY starts_at`,
          proposalId,
        ),
      listVoters: (proposalId) =>
        all<Voter>(
          `SELECT u.id AS userId, u.display_name AS displayName, pv.responded_at AS respondedAt
           FROM proposal_voters pv JOIN users u ON u.id = pv.user_id
           WHERE pv.proposal_id = ? ORDER BY u.display_name`,
          proposalId,
        ),
      listVotes: (proposalId) =>
        all<Vote>(
          'SELECT option_id AS optionId, user_id AS userId FROM votes WHERE proposal_id = ?',
          proposalId,
        ),
      saveResponse(proposalId, userId, optionIds, now) {
        transaction(() => {
          run('DELETE FROM votes WHERE proposal_id = ? AND user_id = ?', proposalId, userId);
          for (const optionId of optionIds) {
            run('INSERT INTO votes VALUES (?, ?, ?, ?)', proposalId, optionId, userId, now);
          }
          run(
            `UPDATE proposal_voters SET responded_at = ?, updated_at = ?
             WHERE proposal_id = ? AND user_id = ?`,
            now,
            now,
            proposalId,
            userId,
          );
        });
      },
      close: (proposalId, result, now) =>
        run(
          `UPDATE proposals SET status = ?, winning_option_id = ?, tie_detected = ?,
           closed_at = ?, updated_at = ? WHERE id = ? AND status = 'open'`,
          result.status,
          result.winningOptionId,
          result.tieDetected ? 1 : 0,
          now,
          now,
          proposalId,
        ).changes === 1,
    },

    meetings: {
      create(meeting, attendeeIds) {
        run(
          `INSERT INTO meetings (id, proposal_id, title, starts_at, place, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          meeting.id,
          meeting.proposalId,
          meeting.title,
          meeting.startsAt,
          meeting.place,
          meeting.createdAt,
          meeting.updatedAt,
        );
        for (const userId of attendeeIds) {
          run(
            `INSERT INTO meeting_attendees
             (meeting_id, user_id, attendance_status, created_at, updated_at)
             VALUES (?, ?, 'confirmed', ?, ?)`,
            meeting.id,
            userId,
            meeting.createdAt,
            meeting.createdAt,
          );
        }
      },
      findById: (id) =>
        get<Meeting>(`${MEETING_SELECT} WHERE m.id = ? AND m.deleted_at IS NULL`, id),
      findByProposal: (id) =>
        get<Meeting>(`${MEETING_SELECT} WHERE m.proposal_id = ? AND m.deleted_at IS NULL`, id),
      delete(id, now) {
        run('UPDATE meetings SET deleted_at = ?, updated_at = ? WHERE id = ?', now, now, id);
      },
      listByGroup: (groupId) =>
        all<Meeting>(
          `${MEETING_SELECT} WHERE p.group_id = ? AND m.deleted_at IS NULL ORDER BY m.starts_at`,
          groupId,
        ),
      listAttendees: (meetingId) =>
        all<Attendee>(
          `SELECT u.id AS userId, u.display_name AS displayName, ma.attendance_status AS status
           FROM meeting_attendees ma JOIN users u ON u.id = ma.user_id
           WHERE ma.meeting_id = ? AND ma.deleted_at IS NULL ORDER BY u.display_name`,
          meetingId,
        ),
      update(id, startsAt, place, now) {
        run(
          'UPDATE meetings SET starts_at = ?, place = ?, updated_at = ? WHERE id = ?',
          startsAt,
          place,
          now,
          id,
        );
      },
      setAttendees(meetingId, attendees, now) {
        run(
          `UPDATE meeting_attendees SET deleted_at = ?, updated_at = ?
           WHERE meeting_id = ? AND deleted_at IS NULL`,
          now,
          now,
          meetingId,
        );
        for (const { userId, status } of attendees) {
          run(
            `INSERT INTO meeting_attendees
             (meeting_id, user_id, attendance_status, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?)
             ON CONFLICT (meeting_id, user_id) DO UPDATE
             SET attendance_status = excluded.attendance_status,
                 updated_at = excluded.updated_at, deleted_at = NULL`,
            meetingId,
            userId,
            status,
            now,
            now,
          );
        }
      },
      setAccountsClosed(id, closedAt, now) {
        run(
          'UPDATE meetings SET accounts_closed_at = ?, updated_at = ? WHERE id = ?',
          closedAt,
          now,
          id,
        );
      },
      listExpenses: (meetingId) =>
        all<Expense>(
          `SELECT e.id, e.user_id AS userId, u.display_name AS displayName, e.detail,
           e.amount_cents AS amountCents, e.created_at AS createdAt
           FROM expenses e JOIN users u ON u.id = e.user_id
           WHERE e.meeting_id = ? AND e.deleted_at IS NULL ORDER BY e.created_at, e.rowid`,
          meetingId,
        ),
      addExpense(meetingId, expense) {
        run(
          `INSERT INTO expenses
           (id, meeting_id, user_id, detail, amount_cents, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          expense.id,
          meetingId,
          expense.userId,
          expense.detail,
          expense.amountCents,
          expense.createdAt,
          expense.createdAt,
        );
      },
      deleteExpense(expenseId, now) {
        run('UPDATE expenses SET deleted_at = ?, updated_at = ? WHERE id = ?', now, now, expenseId);
      },
      listComments: (meetingId) =>
        all<Comment>(
          `SELECT c.id, c.user_id AS userId, u.display_name AS displayName, c.body,
           c.created_at AS createdAt FROM comments c JOIN users u ON u.id = c.user_id
           WHERE c.meeting_id = ? AND c.deleted_at IS NULL ORDER BY c.created_at, c.rowid`,
          meetingId,
        ),
      addComment(meetingId, comment) {
        run(
          `INSERT INTO comments (id, meeting_id, user_id, body, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
          comment.id,
          meetingId,
          comment.userId,
          comment.body,
          comment.createdAt,
          comment.createdAt,
        );
      },
    },
  };
}
