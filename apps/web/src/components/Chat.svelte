<script lang="ts">
  import { Message, Messages } from 'framework7-svelte';
  import EmptyState from './EmptyState.svelte';
  import { tick } from 'svelte';
  import { session } from '../lib/api.svelte.ts';
  import { avatarImage } from '../lib/avatar.ts';
  import type { Chat } from '../lib/chat.svelte.ts';
  import { formatMessageTime } from '../lib/format.ts';
  import Status from './Status.svelte';

  let { chat, active }: { chat: Chat; active: boolean } = $props();

  let root: HTMLDivElement;

  // Baja al último mensaje al abrir la pestaña y cuando llega uno nuevo.
  $effect(() => {
    if (!active || !chat.comments.length) return;
    tick().then(() => {
      const scroller = root.closest('.page-content');
      scroller?.scrollTo({ top: scroller.scrollHeight });
    });
  });
</script>

<div bind:this={root}>
  <Status loading={chat.loading} error={chat.error} />

  {#if !chat.loading && !chat.comments.length}
    <EmptyState icon="chat_bubble_2" text="Todavía no hay comentarios. ¡Escribe el primero!" />
  {/if}

  <div role="log" aria-label="Comentarios">
    <Messages init={false}>
      {#each chat.comments as comment, index (comment.id)}
        {const own = $derived(comment.userId === session.user?.id)}
        {const first = $derived(chat.comments[index - 1]?.userId !== comment.userId)}
        {const last = $derived(chat.comments[index + 1]?.userId !== comment.userId)}
        <Message
          type={own ? 'sent' : 'received'}
          name={!own && first ? comment.displayName : undefined}
          avatar={own ? undefined : avatarImage(comment.displayName)}
          text={comment.body}
          textFooter={formatMessageTime(comment.createdAt)}
          {first}
          {last}
          tail={last}
        />
      {/each}
    </Messages>
  </div>
</div>
