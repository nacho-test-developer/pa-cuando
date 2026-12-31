<script lang="ts">
  import {
    Block,
    BlockHeader,
    BlockTitle,
    Button,
    Icon,
    Link,
    List,
    ListButton,
    ListInput,
    Navbar,
    Page,
    Segmented,
  } from 'framework7-svelte';
  import type { Router } from 'framework7/types';
  import { MAX_VOTING_MS, type ProposalDetail } from '@pa-cuando/domain';
  import { api, errorMessage } from '../lib/api.svelte.ts';
  import { fromLocalInput, toLocalInput } from '../lib/format.ts';
  import { toast } from '../lib/toast.ts';

  let {
    f7router,
    f7route,
    groupId: routeGroupId,
  }: { f7router: Router.Router; f7route: Router.Route; groupId?: string } = $props();

  const groupId = $derived(routeGroupId ?? f7route.params.groupId);
  const inHours = (hours: number) => toLocalInput(new Date(Date.now() + hours * 3_600_000));
  const presets = [24, 48, 72];

  let title = $state('');
  let preset = $state(48);
  let deadline = $state(inHours(48));
  let nextKey = 2;
  let options = $state([
    { key: 0, value: inHours(96) },
    { key: 1, value: inHours(120) },
  ]);
  let error = $state('');
  let loading = $state(false);

  const value = (event: Event) => (event.target as HTMLInputElement).value;

  function choose(hours: number) {
    preset = hours;
    deadline = inHours(hours);
  }

  async function save(event: Event) {
    event.preventDefault();
    error = '';
    if (!title.trim() || !deadline || options.some((o) => !o.value)) {
      error = 'Completa el título y todas las fechas';
      return;
    }
    loading = true;
    try {
      const proposal = await api<ProposalDetail>(`/groups/${groupId}/proposals`, 'POST', {
        title,
        votingDeadline: fromLocalInput(deadline),
        options: options.map((o) => fromLocalInput(o.value)),
      });
      toast('Propuesta creada');
      f7router.navigate(`/proposals/${proposal.id}`, { reloadCurrent: true });
    } catch (cause) {
      error = errorMessage(cause);
    } finally {
      loading = false;
    }
  }
</script>

<Page>
  <Navbar title="Nueva propuesta" backLink="Atrás" />
  <form onsubmit={save} novalidate>
    <BlockTitle>¿Qué hacemos?</BlockTitle>
    <List strong inset>
      <ListInput
        label="Título"
        type="text"
        maxlength={120}
        placeholder="Asado, cine, partido…"
        value={title}
        onInput={(e: Event) => (title = value(e))}
      >
        {#snippet media()}<Icon f7="pencil" />{/snippet}
      </ListInput>
    </List>

    <BlockTitle>Tiempo para votar</BlockTitle>
    <Block>
      <Segmented strong round>
        {#each presets as hours (hours)}
          <Button round type="button" active={preset === hours} onClick={() => choose(hours)}>
            {hours} h
          </Button>
        {/each}
      </Segmented>
    </Block>
    <List strong inset>
      <ListInput
        label="Cierre de votación"
        info="Máximo: 72 horas"
        type="datetime-local"
        max={toLocalInput(new Date(Date.now() + MAX_VOTING_MS))}
        value={deadline}
        onInput={(e: Event) => {
          preset = 0;
          deadline = value(e);
        }}
      >
        {#snippet media()}<Icon f7="timer" />{/snippet}
      </ListInput>
    </List>

    <BlockTitle>Fechas del encuentro</BlockTitle>
    <BlockHeader>Sin límite de anticipación: solo deben ser posteriores al cierre.</BlockHeader>
    <List strong inset>
      {#each options as option, index (option.key)}
        <ListInput
          label={`Opción ${index + 1}`}
          type="datetime-local"
          value={option.value}
          onInput={(e: Event) => (option.value = value(e))}
        >
          {#snippet media()}<Icon f7="calendar" />{/snippet}
          {#snippet contentEnd()}
            {#if options.length > 2}
              <Link
                iconOnly
                iconF7="trash"
                color="red"
                class="margin-right"
                aria-label={`Quitar opción ${index + 1}`}
                onClick={() => (options = options.filter((o) => o.key !== option.key))}
              />
            {/if}
          {/snippet}
        </ListInput>
      {/each}
      {#if options.length < 20}
        <ListButton
          title="Añadir fecha"
          onClick={() => options.push({ key: nextKey++, value: '' })}
        />
      {/if}
    </List>

    <Block>
      {#if error}<p class="error-text" role="alert">{error}</p>{/if}
      <Button fill round large type="submit" preloader {loading} disabled={loading}>
        Crear propuesta
      </Button>
    </Block>
  </form>
</Page>
