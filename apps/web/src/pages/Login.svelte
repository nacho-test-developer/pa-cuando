<script lang="ts">
  import { Block, BlockFooter, Button, Icon, List, ListInput, Page } from 'framework7-svelte';
  import type { User } from '@pa-cuando/domain';
  import Avatar from '../components/Avatar.svelte';
  import InstallButton from '../components/InstallButton.svelte';
  import { api, errorMessage, isDemo, session } from '../lib/api.svelte.ts';

  const demoUsers = ['Jose', 'Kiri', 'Tincho'];

  let email = $state('');
  let password = $state('');
  let error = $state('');
  let loading = $state(false);

  const value = (event: Event) => (event.target as HTMLInputElement).value;

  function pick(name: string) {
    email = `${name.toLowerCase()}@demo.local`;
    password = '123';
  }

  async function login(event: Event) {
    event.preventDefault();
    error = '';
    loading = true;
    try {
      session.user = await api<User>('/auth/login', 'POST', { email, password });
      session.expired = false;
    } catch (cause) {
      error = errorMessage(cause);
    } finally {
      loading = false;
    }
  }
</script>

<Page loginScreen>
  <div class="hero login-hero">
    <Icon f7="calendar_badge_plus" />
    <h1>Pa' cuándo</h1>
    <p>Elijan la fecha y armen la juntada</p>
  </div>

  {#if session.expired}
    <Block strong inset><p role="status">Tu sesión expiró. Vuelve a entrar.</p></Block>
  {/if}

  <form onsubmit={login}>
    <List strong inset>
      <ListInput
        label="Email"
        outline
        type="email"
        autocomplete="username"
        placeholder="jose@demo.local"
        required
        value={email}
        onInput={(e: Event) => (email = value(e))}
      >
        {#snippet media()}<Icon f7="envelope" />{/snippet}
      </ListInput>
      <ListInput
        label="Contraseña"
        outline
        type="password"
        autocomplete="current-password"
        required
        value={password}
        onInput={(e: Event) => (password = value(e))}
      >
        {#snippet media()}<Icon f7="lock" />{/snippet}
      </ListInput>
    </List>
    <Block>
      {#if error}<p class="error-text" role="alert">{error}</p>{/if}
      <Button fill round large type="submit" preloader {loading} disabled={loading}>Entrar</Button>
    </Block>
  </form>

  <InstallButton />

  <Block class="chip-row justify-content-center">
    {#each demoUsers as name (name)}
      <Button tonal round type="button" class="display-flex" onClick={() => pick(name)}>
        <Avatar {name} small />&nbsp;{name}
      </Button>
    {/each}
  </Block>
  <BlockFooter class="text-align-center">
    Demo local: jose, kiri o tincho @demo.local, contraseña 123.<br />{isDemo
      ? 'Los datos se guardan solo en este navegador.'
      : 'No apta para producción.'}
  </BlockFooter>
</Page>
