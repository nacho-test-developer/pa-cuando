<script lang="ts">
  import { App, Page, View } from 'framework7-svelte';
  import type { User } from '@pa-cuando/domain';
  import Status from './components/Status.svelte';
  import { api, ApiError, errorMessage, session } from './lib/api.svelte.ts';
  import { toast } from './lib/toast.ts';
  import Home from './pages/Home.svelte';
  import Login from './pages/Login.svelte';
  import MeetingPage from './pages/Meeting.svelte';
  import NewProposal from './pages/NewProposal.svelte';
  import ProposalPage from './pages/Proposal.svelte';

  const f7params = {
    name: "Pa' cuándo",
    theme: 'auto',
    darkMode: 'auto',
    colors: { primary: '#6c4dd6' },
    // En desarrollo no se registra para no servir archivos viejos.
    serviceWorker: import.meta.env.PROD
      ? { path: `${import.meta.env.BASE_URL}sw.js`, scope: import.meta.env.BASE_URL }
      : {},
    routes: [
      { path: '/', component: Home },
      { path: '/groups/:groupId/new', component: NewProposal },
      { path: '/proposals/:proposalId', component: ProposalPage },
      { path: '/meetings/:meetingId', component: MeetingPage },
    ],
  };

  let connectionError = $state('');

  async function start() {
    connectionError = '';
    session.ready = false;
    try {
      session.user = await api<User>('/auth/me');
      session.ready = true;
    } catch (cause) {
      // Sin conexión no se sabe si hay sesión: no se muestra el login.
      if (cause instanceof ApiError && cause.status === 401) session.ready = true;
      else connectionError = errorMessage(cause);
    }
  }

  start();
</script>

<svelte:window
  onoffline={() => toast('Sin conexión')}
  ononline={() => {
    if (connectionError) start();
    else toast('Conexión recuperada');
  }}
/>

<App {...f7params}>
  {#if !session.ready}
    <Page>
      <Status loading={!connectionError} error={connectionError} onRetry={start} />
    </Page>
  {:else if session.user}
    <View
      main
      url="/"
      browserHistory
      browserHistorySeparator="#!"
      browserHistoryRoot={import.meta.env.BASE_URL}
    />
  {:else}
    <Login />
  {/if}
</App>
