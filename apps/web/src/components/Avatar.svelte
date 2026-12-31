<script lang="ts">
  import { avatarColor, initial } from '../lib/avatar.ts';

  let { name, small = false }: { name: string; small?: boolean } = $props();
</script>

<span class={['avatar', small && 'avatar-small']} style:background={avatarColor(name)} aria-hidden="true"
  >{initial(name)}</span
>
