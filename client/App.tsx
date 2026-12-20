import { InviteToasts } from './features/invites/InviteToasts.tsx';
import { Lobby } from './features/lobby/Lobby.tsx';
import { MatchRoom } from './features/match/MatchRoom.tsx';
import { UsernameEntry } from './features/username-entry/UsernameEntry.tsx';
import { useLobby } from './socket/useLobby.ts';

export const App = () => {
  const lobby = useLobby();
  const { state } = lobby;

  return (
    <div className="app">
      <div className="demo-banner" role="note">
        <span className="demo-banner-pulse" aria-hidden="true" />
        Open a second browser tab with another username to test live
      </div>
      <header className="app-header">
        <span className="brand">Live Lobby</span>
        <span className="header-status">
          {state.self !== null && <span className="self-name">{state.self}</span>}
          <span className={`connection connection-${state.connection}`} role="status">
            {state.connection === 'connected' ? 'Connected' : 'Connecting…'}
          </span>
        </span>
      </header>
      <main className="app-main">
        {state.self === null && (
          <UsernameEntry join={lobby.join} isConnected={state.connection === 'connected'} />
        )}
        {state.self !== null && state.match === null && <Lobby lobby={lobby} self={state.self} />}
        {state.self !== null && state.match !== null && (
          <MatchRoom
            match={state.match}
            self={state.self}
            clickInMatch={lobby.clickInMatch}
            leaveMatch={lobby.leaveMatch}
          />
        )}
      </main>
      <InviteToasts
        incoming={state.incoming}
        outgoing={state.outgoing}
        notices={state.notices}
        respondToInvite={lobby.respondToInvite}
        dismissNotice={lobby.dismissNotice}
      />
    </div>
  );
};
