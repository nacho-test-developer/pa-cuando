<script lang="ts">
  import { App, View } from 'framework7-svelte';
  import type { User } from '@pa-cuando/domain';
  import Status from './components/Status.svelte';
  import { api, session } from './lib/api.svelte.ts';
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
    routes: [
      { path: '/', component: Home },
      { path: '/groups/:groupId/new', component: NewProposal },
      { path: '/proposals/:proposalId', component: ProposalPage },
      { path: '/meetings/:meetingId', component: MeetingPage },
    ],
  };

  api<User>('/auth/me')
    .then((user) => (session.user = user))
    .catch(() => {})
    .finally(() => (session.ready = true));
</script>

<App {...f7params}>
  {#if !session.ready}
    <Status loading />
  {:else if session.user}
    <View main url="/" browserHistory browserHistorySeparator="#!" />
  {:else}
    <Login />
  {/if}
</App>
