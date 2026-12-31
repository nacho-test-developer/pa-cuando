<script lang="ts">
  import { Block, Icon } from 'framework7-svelte';

  let { icon, text }: { icon: string; text: string } = $props();
</script>

<Block strong inset class="empty-state">
  <Icon f7={icon} />
  <p class="muted">{text}</p>
</Block>
