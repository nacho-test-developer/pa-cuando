<script lang="ts">
  import { Block, Button, Icon } from 'framework7-svelte';
  import { install } from '../lib/install.svelte.ts';
</script>

{#if install.available}
  <Block>
    <Button tonal round large type="button" onClick={install.run}>
      <Icon f7="square_arrow_down" size="20" />&nbsp;Instalar app
    </Button>
  </Block>
{/if}
