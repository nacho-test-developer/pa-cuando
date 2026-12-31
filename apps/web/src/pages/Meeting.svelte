<script lang="ts">
  import {
    Block,
    BlockTitle,
    Button,
    Card,
    CardContent,
    Chip,
    f7,
    Icon,
    Link,
    List,
    ListInput,
    ListItem,
    NavRight,
    Navbar,
    Page,
    Popup,
    Toolbar,
    ToolbarPane,
  } from 'framework7-svelte';
  import type { Router } from 'framework7/types';
  import {
    MAX_COMMENT_LENGTH,
    type AttendanceStatus,
    type Member,
    type MeetingDetail,
  } from '@pa-cuando/domain';
  import { onDestroy } from 'svelte';
  import Avatar from '../components/Avatar.svelte';
  import Chat from '../components/Chat.svelte';
  import DateBadge from '../components/DateBadge.svelte';
  import Expenses from '../components/Expenses.svelte';
  import Status from '../components/Status.svelte';
  import { api, errorMessage } from '../lib/api.svelte.ts';
  import { createChat } from '../lib/chat.svelte.ts';
  import { daysUntil, formatDate, fromLocalInput, toLocalInput } from '../lib/format.ts';
  import { toast } from '../lib/toast.ts';

  type Choice = AttendanceStatus | 'none';
  type Tab = 'detail' | 'expenses' | 'chat';

  const tabs: { id: Tab; label: string; icon: string }[] = [
    { id: 'detail', label: 'Detalle', icon: 'info_circle' },
    { id: 'expenses', label: 'Gastos', icon: 'money_dollar_circle' },
    { id: 'chat', label: 'Chat', icon: 'chat_bubble_2' },
  ];

  let {
    f7router,
    f7route,
    meetingId,
  }: { f7router: Router.Router; f7route: Router.Route; meetingId?: string } = $props();
  const id = $derived(meetingId ?? f7route.params.meetingId);

  let meeting = $state<MeetingDetail | null>(null);
  let people = $state<{ userId: string; displayName: string }[]>([]);
  let choices = $state<Record<string, Choice>>({});
  let startsAt = $state('');
  let place = $state('');
  let editing = $state(false);
  let loading = $state(true);
  let saving = $state(false);
  let error = $state('');
  let formError = $state('');

  const labels: Record<AttendanceStatus, string> = {
    confirmed: 'Confirmado',
    declined: 'No asiste',
  };

  function fill(data: MeetingDetail) {
    meeting = data;
    startsAt = toLocalInput(new Date(data.startsAt));
    place = data.place ?? '';
    choices = Object.fromEntries(data.attendees.map((a) => [a.userId, a.status]));
  }

  async function load() {
    loading = true;
    error = '';
    try {
      const data = await api<MeetingDetail>(`/meetings/${id}`);
      const members = await api<Member[]>(`/groups/${data.groupId}/members`);
      const known = new Map([...data.attendees, ...members].map((p) => [p.userId, p]));
      people = [...known.values()];
      fill(data);
    } catch (cause) {
      error = errorMessage(cause);
    } finally {
      loading = false;
    }
  }

  function openEditor() {
    if (meeting) fill(meeting);
    formError = '';
    editing = true;
  }

  async function save(event: Event) {
    event.preventDefault();
    if (!meeting || !startsAt) {
      formError = 'Indica la fecha y la hora';
      return;
    }
    saving = true;
    formError = '';
    try {
      // La fecha solo se envía si cambió, para poder editar encuentros ya pasados.
      const dateChanged = startsAt !== toLocalInput(new Date(meeting.startsAt));
      fill(
        await api<MeetingDetail>(`/meetings/${id}`, 'PATCH', {
          startsAt: dateChanged ? fromLocalInput(startsAt) : undefined,
          place,
          attendees: meeting.accountsClosedAt
            ? undefined
            : people
                .filter((p) => (choices[p.userId] ?? 'none') !== 'none')
                .map((p) => ({ userId: p.userId, status: choices[p.userId] })),
        }),
      );
      editing = false;
      toast('Cambios guardados');
    } catch (cause) {
      formError = errorMessage(cause);
    } finally {
      saving = false;
    }
  }

  const value = (event: Event) => (event.target as HTMLInputElement).value;

  async function remove() {
    saving = true;
    error = '';
    try {
      await api(`/meetings/${id}`, 'DELETE');
      toast('Encuentro eliminado');
      f7router.navigate('/', { reloadCurrent: true });
      // Framework7 no actualiza la dirección al volver al inicio de esta forma.
      history.replaceState(history.state, '', location.pathname);
    } catch (cause) {
      error = errorMessage(cause);
      saving = false;
    }
  }

  function confirmRemove() {
    f7.dialog.confirm(
      'Se quitará para todo el grupo, con sus gastos y comentarios. No se puede deshacer desde la app.',
      'Eliminar encuentro',
      remove,
    );
  }

  // Refresca solo los gastos para no pisar la edición en curso del encuentro.
  function updateAccounts(data: MeetingDetail) {
    if (!meeting) return;
    const { expenses, accounts, accountsClosedAt, canAddExpense } = data;
    meeting = { ...meeting, expenses, accounts, accountsClosedAt, canAddExpense };
  }

  const refresh = setInterval(() => {
    if (!meeting || saving) return;
    api<MeetingDetail>(`/meetings/${id}`)
      .then(updateAccounts)
      .catch(() => {});
  }, 10_000);

  const chat = createChat();
  let tab = $state<Tab>('detail');

  function show(next: Tab) {
    tab = next;
    if (next === 'chat') chat.load(id!);
  }

  // Enter envía; Mayús+Enter agrega una línea.
  function sendOnEnter(event: KeyboardEvent) {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    chat.send(id!);
  }

  const chatRefresh = setInterval(() => {
    if (meeting && tab === 'chat') chat.load(id!);
  }, 4_000);

  onDestroy(() => {
    clearInterval(refresh);
    clearInterval(chatRefresh);
  });
</script>

<Page class={tab === 'chat' ? 'meeting-chat' : ''} onPageBeforeIn={load}>
  {#snippet fixedContent()}
    <Navbar title={meeting?.title ?? 'Encuentro'} backLink="Atrás">
      <NavRight>
        {#if meeting?.canEdit}
          <Link iconOnly iconF7="pencil_circle" aria-label="Editar encuentro" onClick={openEditor} />
        {/if}
      </NavRight>
    </Navbar>
    {#if meeting}
      {#if tab === 'chat'}
        <!-- El Messagebar de framework7-svelte 9.5.0 lanza un error al escribir. -->
        <form
          class="toolbar messagebar"
          onsubmit={(e) => {
            e.preventDefault();
            chat.send(id!);
          }}
        >
          <div class="toolbar-inner">
            <div class="messagebar-area">
              <textarea
                rows="1"
                maxlength={MAX_COMMENT_LENGTH}
                placeholder="Escribe un comentario"
                aria-label="Comentario"
                bind:value={chat.draft}
                onkeydown={sendOnEnter}></textarea>
            </div>
            <button type="submit" class="link icon-only send" aria-label="Enviar">
              <Icon f7="paperplane_fill" />
            </button>
          </div>
        </form>
      {/if}
      <Toolbar tabbar icons bottom>
        <ToolbarPane>
          {#each tabs as item (item.id)}
            <Link
              tabLink={`#meeting-${item.id}`}
              iconF7={item.icon}
              text={item.label}
              tabLinkActive={tab === item.id}
              aria-current={tab === item.id ? 'page' : undefined}
              onClick={() => show(item.id)}
            />
          {/each}
        </ToolbarPane>
      </Toolbar>
    {/if}
  {/snippet}

  <Status {loading} {error} onRetry={meeting ? undefined : load} />

  {#if meeting}
    <div hidden={tab !== 'detail'}>
      <Card class="hero">
        <CardContent>
          <Chip
            text={meeting.accountsClosedAt
              ? 'Finalizada'
              : Date.parse(meeting.startsAt) >= Date.now()
                ? daysUntil(meeting.startsAt)
                : 'Realizado, cuentas abiertas'}
          />
          <h2>{meeting.title}</h2>
          <p class="meta-line"><Icon f7="calendar" />{formatDate(meeting.startsAt)}</p>
          <p class="meta-line"><Icon f7="placemark" />{meeting.place ?? 'Lugar por definir'}</p>
        </CardContent>
      </Card>

      <BlockTitle>Asistentes</BlockTitle>
      <List strong inset dividers mediaList>
        {#each meeting.attendees as attendee (attendee.userId)}
          <ListItem title={attendee.displayName}>
            {#snippet media()}<Avatar name={attendee.displayName} />{/snippet}
            {#snippet after()}
              <Chip
                color={attendee.status === 'confirmed' ? 'green' : 'red'}
                iconF7={attendee.status === 'confirmed' ? 'checkmark_alt' : 'xmark'}
                text={labels[attendee.status]}
              />
            {/snippet}
          </ListItem>
        {:else}
          <ListItem title="Sin asistentes" />
        {/each}
      </List>

      <List strong inset mediaList>
        <ListItem
          link={`/proposals/${meeting.proposalId}`}
          title="Ver la votación"
          subtitle="Cómo se eligió la fecha"
        >
          {#snippet media()}<DateBadge date={meeting!.startsAt} />{/snippet}
        </ListItem>
      </List>

      {#if meeting.canEdit && meeting.accountsClosedAt}
        <Block>
          <Button
            outline
            round
            color="red"
            type="button"
            disabled={saving}
            onClick={confirmRemove}
          >
            Eliminar encuentro
          </Button>
        </Block>
      {/if}
    </div>

    <div hidden={tab !== 'expenses'}>
      <Expenses {meeting} onUpdate={updateAccounts} />
    </div>

    <div hidden={tab !== 'chat'}>
      <Chat {chat} active={tab === 'chat'} />
    </div>
  {/if}

  <Popup opened={editing} onPopupClosed={() => (editing = false)}>
    <Page>
      <Navbar title="Editar encuentro">
        <NavRight><Link popupClose>Cerrar</Link></NavRight>
      </Navbar>
      {#if meeting}
        <form onsubmit={save} novalidate>
          <List strong inset>
            <ListInput
              label="Fecha y hora"
              type="datetime-local"
              value={startsAt}
              onInput={(e: Event) => (startsAt = value(e))}
            >
              {#snippet media()}<Icon f7="calendar" />{/snippet}
            </ListInput>
            <ListInput
              label="Lugar"
              type="text"
              maxlength={200}
              placeholder="Opcional"
              value={place}
              onInput={(e: Event) => (place = value(e))}
            >
              {#snippet media()}<Icon f7="placemark" />{/snippet}
            </ListInput>
          </List>
          <BlockTitle>Asistencia</BlockTitle>
          <List strong inset>
            {#each people as person (person.userId)}
              <ListInput
                label={person.displayName}
                type="select"
                disabled={Boolean(meeting.accountsClosedAt)}
                value={choices[person.userId] ?? 'none'}
                onChange={(e: Event) => (choices[person.userId] = value(e) as Choice)}
              >
                {#snippet media()}<Avatar name={person.displayName} />{/snippet}
                <option value="confirmed">Confirmado</option>
                <option value="declined">No asiste</option>
                <option value="none">Fuera de la lista</option>
              </ListInput>
            {/each}
          </List>
          <Block>
            {#if formError}<p class="error-text" role="alert">{formError}</p>{/if}
            <Button fill round large type="submit" preloader loading={saving} disabled={saving}>
              Guardar cambios
            </Button>
          </Block>
        </form>
      {/if}
    </Page>
  </Popup>
</Page>
