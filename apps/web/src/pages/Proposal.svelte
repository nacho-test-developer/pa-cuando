<script lang="ts">
  import {
    Badge,
    Block,
    BlockFooter,
    BlockTitle,
    Button,
    Card,
    CardContent,
    Chip,
    Gauge,
    List,
    ListItem,
    Navbar,
    Page,
    Progressbar,
  } from 'framework7-svelte';
  import type { Router } from 'framework7/types';
  import type { ProposalDetail } from '@pa-cuando/domain';
  import { onDestroy } from 'svelte';
  import Avatar from '../components/Avatar.svelte';
  import DateBadge from '../components/DateBadge.svelte';
  import Status from '../components/Status.svelte';
  import { api, errorMessage, session } from '../lib/api.svelte.ts';
  import { countdown, formatDate, formatDay, formatTime } from '../lib/format.ts';
  import { toast } from '../lib/toast.ts';

  let { f7route, proposalId }: { f7route: Router.Route; proposalId?: string } = $props();
  const id = $derived(proposalId ?? f7route.params.proposalId);

  let proposal = $state<ProposalDetail | null>(null);
  let selected = $state<string[]>([]);
  let edited = false;
  let loading = $state(true);
  let saving = $state(false);
  let error = $state('');
  let now = $state(Date.now());

  const responded = $derived(
    proposal?.voters.some((v) => v.userId === session.user?.id && v.respondedAt),
  );
  const winner = $derived(proposal?.options.find((o) => o.id === proposal?.winningOptionId));

  function show(data: ProposalDetail) {
    proposal = data;
    if (!edited) selected = [...data.myOptionIds];
  }

  async function load() {
    try {
      show(await api<ProposalDetail>(`/proposals/${id}`));
      error = '';
    } catch (cause) {
      error = errorMessage(cause);
    } finally {
      loading = false;
    }
  }

  function toggle(optionId: string, checked: boolean) {
    edited = true;
    selected = checked
      ? [...selected.filter((value) => value !== optionId), optionId]
      : selected.filter((value) => value !== optionId);
  }

  async function send(optionIds: string[]) {
    saving = true;
    error = '';
    try {
      const data = await api<ProposalDetail>(`/proposals/${id}/vote`, 'PUT', { optionIds });
      edited = false;
      show(data);
      toast('Respuesta guardada');
    } catch (cause) {
      const message = errorMessage(cause);
      await load();
      error = message;
    } finally {
      saving = false;
    }
  }

  const clock = setInterval(() => (now = Date.now()), 1000);
  const refresh = setInterval(() => {
    if (proposal?.status === 'open') load();
  }, 10_000);
  onDestroy(() => {
    clearInterval(clock);
    clearInterval(refresh);
  });
</script>

<Page onPageBeforeIn={load}>
  <Navbar title={proposal?.status === 'open' ? 'Votación' : 'Resultado'} backLink="Atrás" />
  <Status {loading} {error} onRetry={load} />

  {#if proposal}
    <Card class="hero">
      <CardContent>
        <div class="display-flex justify-content-space-between align-items-center">
          <div>
            <h2>{proposal.title}</h2>
            <p class="meta-line">
              <Avatar name={proposal.creatorName} small />Propuesta de {proposal.creatorName}
            </p>
          </div>
          <Gauge
            type="circle"
            size={96}
            value={proposal.responded / proposal.total}
            valueText={`${proposal.responded}/${proposal.total}`}
            valueTextColor="#fff"
            valueFontSize={24}
            borderColor="#fff"
            borderBgColor="rgba(255,255,255,0.25)"
            borderWidth={8}
            labelText="votaron"
            labelTextColor="#fff"
          />
        </div>
        {#if proposal.status === 'open'}
          <div class="chip-row" role="timer">
            <Chip iconF7="clock" text={`Quedan ${countdown(proposal.votingDeadline, now)}`} />
          </div>
          <p>Cierra: {formatDate(proposal.votingDeadline)}</p>
        {:else if winner}
          <p>Ganó <strong>{formatDate(winner.startsAt)}</strong></p>
          {#if proposal.tieDetected}
            <p>Hubo empate: se eligió la fecha más temprana.</p>
          {/if}
        {:else}
          <p><strong>Sin disponibilidad:</strong> nadie puede en estas fechas.</p>
        {/if}
      </CardContent>
    </Card>

    <BlockTitle>{proposal.canVote ? '¿Cuándo puedes?' : 'Fechas'}</BlockTitle>
    <List strong inset dividers mediaList>
      {#each proposal.options as option (option.id)}
        {#if proposal.canVote}
          <ListItem
            checkbox
            title={formatDay(option.startsAt)}
            subtitle={formatTime(option.startsAt)}
            checked={selected.includes(option.id)}
            disabled={saving}
            onChange={(e: Event) => toggle(option.id, (e.target as HTMLInputElement).checked)}
          >
            {#snippet media()}<DateBadge date={option.startsAt} />{/snippet}
          </ListItem>
        {:else}
          <ListItem
            class={option.id === proposal.winningOptionId ? 'winner' : ''}
            title={formatDay(option.startsAt)}
            subtitle={option.id === proposal.winningOptionId
              ? `${formatTime(option.startsAt)} · Ganadora`
              : formatTime(option.startsAt)}
          >
            {#snippet media()}<DateBadge date={option.startsAt} />{/snippet}
            {#snippet after()}
              <Badge color={option.id === proposal!.winningOptionId ? 'green' : 'gray'}>
                {option.votes} {option.votes === 1 ? 'voto' : 'votos'}
              </Badge>
            {/snippet}
            {#snippet footer()}
              {option.voterNames.join(', ')}
              <span class="option-bar">
                <Progressbar progress={((option.votes ?? 0) / proposal!.total) * 100} />
              </span>
            {/snippet}
          </ListItem>
        {/if}
      {/each}
    </List>

    {#if proposal.canVote}
      <Block>
        {#if responded && !proposal.myOptionIds.length}
          <p>Tu respuesta actual: no puedes en ninguna fecha.</p>
        {/if}
        <Button
          fill
          round
          large
          type="button"
          disabled={saving || !selected.length}
          onClick={() => send(selected)}
        >
          {responded ? 'Guardar respuesta' : 'Confirmar respuesta'}
        </Button>
        <Button
          round
          color="red"
          type="button"
          class="margin-top"
          disabled={saving}
          onClick={() => {
            selected = [];
            send([]);
          }}>No puedo en ninguna</Button
        >
      </Block>
      <BlockFooter>Puedes cambiar tu respuesta mientras la votación siga abierta.</BlockFooter>
    {/if}

    <BlockTitle>Respuestas</BlockTitle>
    <List strong inset dividers>
      {#each proposal.voters as voter (voter.userId)}
        <ListItem title={voter.displayName}>
          {#snippet media()}<Avatar name={voter.displayName} />{/snippet}
          {#snippet after()}
            <Chip
              color={voter.respondedAt ? 'green' : 'orange'}
              iconF7={voter.respondedAt ? 'checkmark_alt' : 'hourglass'}
              text={voter.respondedAt ? 'Respondió' : 'Pendiente'}
            />
          {/snippet}
        </ListItem>
      {/each}
    </List>

    {#if proposal.meetingId}
      <Block>
        <Button fill round large href={`/meetings/${proposal.meetingId}`}>Ver encuentro</Button>
      </Block>
    {/if}
  {/if}
</Page>
