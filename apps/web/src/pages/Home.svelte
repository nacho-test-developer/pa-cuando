<script lang="ts">
  import {
    Badge,
    Block,
    BlockTitle,
    Button,
    Card,
    CardContent,
    Chip,
    f7,
    Fab,
    Icon,
    Link,
    List,
    ListItem,
    NavRight,
    Navbar,
    Page,
    Progressbar,
    Segmented,
  } from 'framework7-svelte';
  import type { Group, MeetingDetail, ProposalSummary } from '@pa-cuando/domain';
  import Avatar from '../components/Avatar.svelte';
  import DateBadge from '../components/DateBadge.svelte';
  import EmptyState from '../components/EmptyState.svelte';
  import InstallButton from '../components/InstallButton.svelte';
  import Status from '../components/Status.svelte';
  import { api, errorMessage, session } from '../lib/api.svelte.ts';
  import { daysUntil, formatDate } from '../lib/format.ts';

  let groups = $state<Group[]>([]);
  let groupId = $state('');
  let proposals = $state<ProposalSummary[]>([]);
  let meetings = $state<MeetingDetail[]>([]);
  let view = $state<'agenda' | 'history'>('agenda');
  let loading = $state(true);
  let loaded = $state(false);
  let error = $state('');
  let latest = 0;

  const pending = $derived(proposals.filter((p) => p.pendingMyVote));
  const open = $derived(proposals.filter((p) => p.status === 'open' && !p.pendingMyVote));
  const finished = $derived(proposals.filter((p) => p.status !== 'open'));
  const unsettled = $derived(meetings.filter((m) => !m.accountsClosedAt));
  const upcoming = $derived(unsettled.filter((m) => Date.parse(m.startsAt) >= Date.now()));
  const next = $derived(upcoming[0]);
  const pendingAccounts = $derived(unsettled.filter((m) => Date.parse(m.startsAt) < Date.now()));
  const settled = $derived(meetings.filter((m) => m.accountsClosedAt));
  const confirmed = (meeting: MeetingDetail) =>
    meeting.attendees.filter((a) => a.status === 'confirmed');

  async function load() {
    const request = ++latest;
    loading = true;
    error = '';
    try {
      groups = await api<Group[]>('/groups');
      groupId = groups[0]?.id ?? '';
      if (groupId) {
        const data = await Promise.all([
          api<ProposalSummary[]>(`/groups/${groupId}/proposals`),
          api<MeetingDetail[]>(`/groups/${groupId}/meetings`),
        ]);
        // Descarta las respuestas de una carga anterior.
        if (request !== latest) return;
        [proposals, meetings] = data;
      }
      loaded = true;
    } catch (cause) {
      error = errorMessage(cause);
    } finally {
      if (request === latest) loading = false;
    }
  }

  async function logout() {
    try {
      await api('/auth/logout', 'POST');
      session.user = null;
    } catch (cause) {
      error = errorMessage(cause);
    }
  }

  const confirmLogout = () => f7.dialog.confirm('¿Quieres cerrar la sesión?', 'Salir', logout);
</script>

{#snippet meetingList(items: MeetingDetail[])}
  <List strong inset dividers mediaList>
    {#each items as meeting (meeting.id)}
      <ListItem
        link={`/meetings/${meeting.id}`}
        title={meeting.title}
        subtitle={formatDate(meeting.startsAt)}
        footer={meeting.place ?? 'Lugar por definir'}
      >
        {#snippet media()}<DateBadge date={meeting.startsAt} />{/snippet}
      </ListItem>
    {/each}
  </List>
{/snippet}

{#snippet proposalList(items: ProposalSummary[])}
  <List strong inset dividers mediaList>
    {#each items as proposal (proposal.id)}
      <ListItem
        link={`/proposals/${proposal.id}`}
        title={proposal.title}
        subtitle={proposal.status === 'open'
          ? `Cierra: ${formatDate(proposal.votingDeadline)}`
          : proposal.status === 'closed'
            ? 'Fecha elegida'
            : 'Sin disponibilidad'}
      >
        {#snippet media()}
          <Icon
            f7={proposal.status === 'open'
              ? 'hourglass'
              : proposal.status === 'closed'
                ? 'checkmark_seal_fill'
                : 'xmark_circle'}
            size="32"
            class="text-color-primary"
          />
        {/snippet}
        {#snippet after()}
          <Badge>{proposal.responded}/{proposal.total}</Badge>
        {/snippet}
      </ListItem>
    {/each}
  </List>
{/snippet}

<Page onPageBeforeIn={load} ptr onPtrRefresh={(done: () => void) => load().finally(done)}>
  {#snippet fixedContent()}
    <Navbar
      large
      title={`Hola, ${session.user?.displayName ?? ''}`}
      titleLarge={`Hola, ${session.user?.displayName ?? ''}`}
    >
      <NavRight>
        <Link iconOnly iconF7="square_arrow_right" aria-label="Salir" onClick={confirmLogout} />
      </NavRight>
    </Navbar>
    {#if groupId}
      <Fab position="right-bottom" text="Proponer fechas" href={`/groups/${groupId}/new`}>
        <Icon f7="plus" />
      </Fab>
    {/if}
  {/snippet}

  <Status loading={loading && !loaded} {error} onRetry={load} />

  {#if groups.length}
    <Block>
      <Segmented strong round>
        <Button round type="button" active={view === 'agenda'} onClick={() => (view = 'agenda')}>
          Agenda
        </Button>
        <Button round type="button" active={view === 'history'} onClick={() => (view = 'history')}>
          Historial
        </Button>
      </Segmented>
    </Block>

    {#if view === 'agenda'}
      {#if next}
        <Card class="hero">
          <CardContent>
            <p>Próxima juntada · {daysUntil(next.startsAt)}</p>
            <h2>{next.title}</h2>
            <p class="meta-line"><Icon f7="calendar" />{formatDate(next.startsAt)}</p>
            <p class="meta-line"><Icon f7="placemark" />{next.place ?? 'Lugar por definir'}</p>
            <div class="chip-row margin-vertical">
              {#each confirmed(next) as person (person.userId)}
                <Chip text={person.displayName}>
                  {#snippet media()}<Avatar name={person.displayName} small />{/snippet}
                </Chip>
              {/each}
            </div>
            <Button fill round href={`/meetings/${next.id}`}>Ver encuentro</Button>
          </CardContent>
        </Card>
      {/if}

      {#if pending.length}
        <BlockTitle>Falta tu voto <Badge color="red">{pending.length}</Badge></BlockTitle>
        {#each pending as proposal (proposal.id)}
          <Card outline>
            <CardContent>
              <h3 class="no-margin-top">{proposal.title}</h3>
              <p class="meta-line muted">
                <Icon f7="clock" />Cierra: {formatDate(proposal.votingDeadline)}
              </p>
              <Progressbar progress={(proposal.responded / proposal.total) * 100} />
              <p class="muted">{proposal.responded} de {proposal.total} respondieron</p>
              <Button fill round href={`/proposals/${proposal.id}`}>Votar ahora</Button>
            </CardContent>
          </Card>
        {/each}
      {/if}

      {#if open.length}
        <BlockTitle>Votaciones en curso</BlockTitle>
        {@render proposalList(open)}
      {/if}
      {#if upcoming.length > 1}
        <BlockTitle>Más adelante</BlockTitle>
        {@render meetingList(upcoming.slice(1))}
      {/if}
      {#if pendingAccounts.length}
        <BlockTitle>Cuentas por cerrar</BlockTitle>
        {@render meetingList(pendingAccounts)}
      {/if}

      {#if loaded && !next && !pending.length && !open.length && !pendingAccounts.length}
        <EmptyState icon="calendar_badge_plus" text="No hay planes todavía. ¡Propón una fecha!" />
      {/if}
    {:else}
      {#if settled.length}
        <BlockTitle>Juntadas finalizadas</BlockTitle>
        {@render meetingList(settled)}
      {/if}
      {#if finished.length}
        <BlockTitle>Votaciones terminadas</BlockTitle>
        {@render proposalList(finished)}
      {/if}
      {#if !settled.length && !finished.length}
        <EmptyState icon="archivebox" text="Todavía no hay historial." />
      {/if}
    {/if}
    <InstallButton />
    <!-- Deja espacio para que el botón flotante no tape la última fila. -->
    <div style:height="88px"></div>
  {:else if loaded}
    <EmptyState icon="person_3" text="Todavía no perteneces a ningún grupo." />
  {/if}
</Page>
