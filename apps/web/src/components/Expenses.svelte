<script lang="ts">
  import {
    Badge,
    Block,
    BlockFooter,
    BlockHeader,
    BlockTitle,
    Button,
    Card,
    CardContent,
    f7,
    Icon,
    Link,
    List,
    ListInput,
    ListItem,
    Progressbar,
  } from 'framework7-svelte';
  import { parseAmount, type MeetingDetail } from '@pa-cuando/domain';
  import { api, errorMessage, session } from '../lib/api.svelte.ts';
  import { formatMoney } from '../lib/format.ts';
  import { toast } from '../lib/toast.ts';
  import Avatar from './Avatar.svelte';

  let {
    meeting,
    onUpdate,
  }: { meeting: MeetingDetail; onUpdate: (data: MeetingDetail) => void } = $props();

  let detail = $state('');
  let amount = $state('');
  let saving = $state(false);
  let error = $state('');

  const closed = $derived(Boolean(meeting.accountsClosedAt));
  const names = $derived(
    new Map(meeting.accounts.balances.map((b) => [b.userId, b.displayName])),
  );
  const sharing = $derived(meeting.attendees.filter((a) => a.status === 'confirmed').length);
  const value = (event: Event) => (event.target as HTMLInputElement).value;

  async function request(
    path: string,
    method: string,
    done: string,
    body?: unknown,
  ): Promise<boolean> {
    saving = true;
    error = '';
    try {
      onUpdate(await api<MeetingDetail>(`/meetings/${meeting.id}${path}`, method, body));
      toast(done);
      return true;
    } catch (cause) {
      error = errorMessage(cause);
      return false;
    } finally {
      saving = false;
    }
  }

  async function add(event: Event) {
    event.preventDefault();
    const amountCents = parseAmount(amount);
    if (!detail.trim() || amountCents === null) {
      error = 'Indica un detalle y un valor mayor que cero, por ejemplo 1500,50';
      return;
    }
    if (await request('/expenses', 'POST', 'Gasto anotado', { detail, amountCents })) {
      detail = '';
      amount = '';
    }
  }

  function finalize() {
    f7.dialog.confirm(
      'Ya no se podrán anotar gastos ni cambiar asistentes.',
      'Finalizar juntada',
      () => request('/finalize', 'POST', 'Juntada finalizada'),
    );
  }

  function summary(balanceCents: number): string {
    if (balanceCents > 0) return `Cobra ${formatMoney(balanceCents)}`;
    if (balanceCents < 0) return `Paga ${formatMoney(-balanceCents)}`;
    return 'Está al día';
  }
</script>

<Card class="hero">
  <CardContent>
    <p>Total gastado</p>
    <p class="big-amount">{formatMoney(meeting.accounts.totalCents)}</p>
    {#if sharing}
      <p>
        {formatMoney(Math.round(meeting.accounts.totalCents / sharing))} por persona · entre {sharing}
      </p>
    {/if}
  </CardContent>
</Card>

<BlockTitle>Lista de compras</BlockTitle>
<List strong inset dividers mediaList>
  {#each meeting.expenses as expense (expense.id)}
    <ListItem title={expense.detail} subtitle={expense.displayName}>
      {#snippet media()}<Avatar name={expense.displayName} />{/snippet}
      {#snippet after()}
        <strong>{formatMoney(expense.amountCents)}</strong>
        {#if !closed && expense.userId === session.user?.id}
          <Link
            iconOnly
            iconF7="trash"
            iconSize={22}
            color="red"
            class="margin-left"
            aria-label={`Borrar ${expense.detail}`}
            onClick={() => {
              if (!saving) request(`/expenses/${expense.id}`, 'DELETE', 'Gasto borrado');
            }}
          />
        {/if}
      {/snippet}
    </ListItem>
  {:else}
    <ListItem title="Todavía no hay gastos anotados">
      {#snippet media()}<Icon f7="cart" size="32" />{/snippet}
    </ListItem>
  {/each}
</List>

{#if meeting.canAddExpense}
  <form onsubmit={add} novalidate>
    <List strong inset>
      <ListInput
        label="Detalle"
        type="text"
        maxlength={120}
        placeholder="Carne, bebidas, hielo…"
        value={detail}
        onInput={(e: Event) => (detail = value(e))}
      >
        {#snippet media()}<Icon f7="bag" />{/snippet}
      </ListInput>
      <ListInput
        label="Valor"
        type="text"
        inputmode="decimal"
        placeholder="0,00"
        value={amount}
        onInput={(e: Event) => (amount = value(e))}
      >
        {#snippet media()}<Icon f7="money_dollar" />{/snippet}
      </ListInput>
    </List>
    <Block>
      <Button fill round type="submit" disabled={saving}>Anotar gasto</Button>
    </Block>
  </form>
{:else if !closed}
  <BlockFooter>Solo los asistentes confirmados pueden anotar gastos.</BlockFooter>
{/if}

{#if error}
  <Block><p class="error-text" role="alert">{error}</p></Block>
{/if}

<BlockTitle>{closed ? 'Cuentas finales' : 'Aportes hasta ahora'}</BlockTitle>
{#if closed}
  <BlockHeader>Juntada finalizada. El total se divide entre los asistentes confirmados.</BlockHeader>
{/if}
<List strong inset dividers mediaList>
  {#each meeting.accounts.balances as balance (balance.userId)}
    <ListItem title={balance.displayName}>
      {#snippet media()}<Avatar name={balance.displayName} />{/snippet}
      {#snippet after()}
        {#if closed}
          <Badge
            color={balance.balanceCents > 0
              ? 'green'
              : balance.balanceCents < 0
                ? 'red'
                : 'gray'}>{summary(balance.balanceCents)}</Badge
          >
        {:else}
          {formatMoney(balance.contributedCents)}
        {/if}
      {/snippet}
      {#snippet footer()}
        {#if closed}
          Aportó {formatMoney(balance.contributedCents)} · Le corresponde {formatMoney(
            balance.shareCents,
          )}
        {:else}
          <span class="option-bar">
            <Progressbar
              progress={(balance.contributedCents / (meeting.accounts.totalCents || 1)) * 100}
            />
          </span>
        {/if}
      {/snippet}
    </ListItem>
  {/each}
</List>

{#if closed}
  <BlockTitle>Quién le paga a quién</BlockTitle>
  <List strong inset dividers mediaList>
    {#each meeting.accounts.transfers as transfer (`${transfer.fromUserId}-${transfer.toUserId}`)}
      <ListItem title={`${names.get(transfer.fromUserId)} → ${names.get(transfer.toUserId)}`}>
        {#snippet media()}
          <Icon f7="arrow_right_arrow_left_circle_fill" size="36" class="text-color-primary" />
        {/snippet}
        {#snippet after()}<strong>{formatMoney(transfer.amountCents)}</strong>{/snippet}
      </ListItem>
    {:else}
      <ListItem title="Nadie tiene que pagar nada" />
    {/each}
  </List>
{/if}

{#if meeting.canEdit}
  <Block>
    {#if closed}
      <Button
        outline
        round
        type="button"
        disabled={saving}
        onClick={() => request('/reopen', 'POST', 'Cuentas reabiertas')}
      >
        Reabrir cuentas
      </Button>
    {:else}
      <Button fill round large color="green" type="button" disabled={saving} onClick={finalize}>
        Finalizar juntada
      </Button>
    {/if}
  </Block>
{/if}
