<script lang="ts">
  import { Block, Button, List, ListItem } from 'framework7-svelte';

  let {
    loading = false,
    error = '',
    onRetry = undefined,
  }: { loading?: boolean; error?: string; onRetry?: () => void } = $props();
</script>

{#if loading}
  <span class="sr-only" role="status">Cargando…</span>
  <List strong inset mediaList class="skeleton-effect-wave">
    {#each [1, 2, 3] as row (row)}
      <ListItem>
        {#snippet media()}
          <div class="skeleton-block" style="width: 48px; height: 48px; border-radius: 14px"></div>
        {/snippet}
        {#snippet title()}
          <div class="skeleton-block" style="width: 160px; height: 16px"></div>
        {/snippet}
        {#snippet subtitle()}
          <div class="skeleton-block" style="width: 220px; height: 12px"></div>
        {/snippet}
      </ListItem>
    {/each}
  </List>
{/if}
{#if error}
  <Block strong inset>
    <p class="error-text" role="alert">{error}</p>
    {#if onRetry}<Button tonal round type="button" onClick={onRetry}>Reintentar</Button>{/if}
  </Block>
{/if}

<style>
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
</style>
