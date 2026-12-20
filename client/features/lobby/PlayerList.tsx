type PlayerListProps = {
  players: string[];
  selectedPeer: string | null;
  unread: Record<string, number>;
  typing: Record<string, boolean>;
  selectPeer: (peer: string) => void;
};

export const PlayerList = ({
  players,
  selectedPeer,
  unread,
  typing,
  selectPeer,
}: PlayerListProps) => (
  <section className="card player-list" aria-label="Players online">
    <h2>
      Players online <span className="count-pill">{players.length}</span>
    </h2>
    {players.length === 0 ? (
      <p className="muted">
        Nobody else is here yet. Open this page in a second tab and join with another username.
      </p>
    ) : (
      <ul>
        {players.map((player) => (
          <li key={player}>
            <button
              className={`player-row ${player === selectedPeer ? 'player-row-selected' : ''}`}
              onClick={() => selectPeer(player)}
              aria-pressed={player === selectedPeer}
            >
              <span className="online-dot" role="img" aria-label="online" />
              <span className="player-name">{player}</span>
              {typing[player] === true && <span className="muted small">typing…</span>}
              {(unread[player] ?? 0) > 0 && (
                <span className="unread-pill" aria-label={`${unread[player]} unread`}>
                  {unread[player]}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    )}
  </section>
);
