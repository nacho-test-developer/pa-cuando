<script lang="ts">
  let { date }: { date: string } = $props();

  const month = new Intl.DateTimeFormat('es', { month: 'short' });
</script>

<span class="date-badge" aria-hidden="true">
  <strong>{new Date(date).getDate()}</strong>
  <small>{month.format(new Date(date)).replace('.', '')}</small>
</span>
