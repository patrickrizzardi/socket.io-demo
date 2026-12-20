import type { Lobby as LobbyApi } from '../../socket/useLobby.ts';
import { ChatPanel } from './ChatPanel.tsx';
import { PlayerList } from './PlayerList.tsx';

type LobbyProps = { lobby: LobbyApi; self: string };

export const Lobby = ({ lobby, self }: LobbyProps) => {
  const { state } = lobby;
  const peer = state.selectedPeer;

  return (
    <div className={`lobby ${peer === null ? '' : 'lobby-chat-open'}`}>
      <PlayerList
        players={state.online}
        selectedPeer={peer}
        unread={state.unread}
        typing={state.typing}
        selectPeer={lobby.selectPeer}
      />
      {peer === null ? (
        <section className="card chat-empty" aria-label="Chat">
          <p className="muted">Select a player to chat or invite them to a match.</p>
        </section>
      ) : (
        <ChatPanel
          key={peer}
          self={self}
          peer={peer}
          isPeerOnline={state.online.includes(peer)}
          messages={state.chats[peer] ?? []}
          isPeerTyping={state.typing[peer] === true}
          hasPendingInvite={state.outgoing !== null}
          sendMessage={lobby.sendMessage}
          setTyping={lobby.setTyping}
          sendInvite={lobby.sendInvite}
          closeChat={() => lobby.selectPeer(null)}
        />
      )}
    </div>
  );
};
