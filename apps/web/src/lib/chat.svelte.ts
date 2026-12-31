import type { Comment } from '@pa-cuando/domain';
import { api, errorMessage } from './api.svelte.ts';

export function createChat() {
  let comments = $state<Comment[]>([]);
  let draft = $state('');
  let error = $state('');
  let loading = $state(true);
  let sending = $state(false);

  // Las respuestas pueden llegar desordenadas y el chat solo crece.
  function receive(data: Comment[]) {
    if (data.length >= comments.length) comments = data;
  }

  return {
    get comments() {
      return comments;
    },
    get draft() {
      return draft;
    },
    set draft(value: string) {
      draft = value;
    },
    get error() {
      return error;
    },
    get loading() {
      return loading;
    },
    get sending() {
      return sending;
    },

    async load(meetingId: string) {
      try {
        receive(await api<Comment[]>(`/meetings/${meetingId}/comments`));
        error = '';
      } catch (cause) {
        error = errorMessage(cause);
      } finally {
        loading = false;
      }
    },

    async send(meetingId: string) {
      const body = draft.trim();
      if (!body || sending) return;
      sending = true;
      try {
        receive(await api<Comment[]>(`/meetings/${meetingId}/comments`, 'POST', { body }));
        // Conserva lo que se haya escrito mientras se enviaba.
        if (draft.trim() === body) draft = '';
        error = '';
      } catch (cause) {
        error = errorMessage(cause);
      } finally {
        sending = false;
      }
    },
  };
}

export type Chat = ReturnType<typeof createChat>;
