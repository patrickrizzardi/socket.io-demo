import { useEffect, useState } from 'react';
import type { Match } from '../../socket/lobbyReducer.ts';

const RETURN_TO_LOBBY_SECONDS = 6;

type MatchResultPanelProps = {
  match: Match;
  self: string;
  leaveMatch: () => void;
};

const MatchResultPanel = ({ match, self, leaveMatch }: MatchResultPanelProps) => {
  const [secondsLeft, setSecondsLeft] = useState(RETURN_TO_LOBBY_SECONDS);

  useEffect(() => {
    const timer = window.setInterval(() => setSecondsLeft((seconds) => seconds - 1), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (secondsLeft <= 0) leaveMatch();
  }, [secondsLeft, leaveMatch]);

  const result = match.result!;
  const opponent = match.players.find((player) => player !== self) ?? 'Your opponent';
  const didWin = result.winner === self;
  const headline =
    result.reason === 'opponent_left'
      ? `${opponent} left the match`
      : didWin
        ? 'You won!'
        : `${result.winner ?? opponent} won`;

  return (
    <div className="card result" role="alertdialog" aria-label="Match result">
      <h2>{headline}</h2>
      <p className="muted">Returning to the lobby in {Math.max(0, secondsLeft)}s</p>
      <button className="button-primary" onClick={leaveMatch}>
        Back to lobby
      </button>
    </div>
  );
};

type MatchRoomProps = {
  match: Match;
  self: string;
  clickInMatch: (matchId: string) => void;
  leaveMatch: () => void;
};

export const MatchRoom = ({ match, self, clickInMatch, leaveMatch }: MatchRoomProps) => {
  const isOver = match.result !== null;
  return (
    <div className="match">
      <h1>First to {match.target} clicks wins</h1>
      <div className="scoreboard">
        {match.players.map((player) => {
          const score = match.scores[player] ?? 0;
          return (
            <div key={player} className={`card score ${player === self ? 'score-self' : ''}`}>
              <span className="score-name">{player === self ? `${player} (you)` : player}</span>
              <span className="score-value" aria-live="polite">
                {score}
              </span>
              <div
                className="score-track"
                role="progressbar"
                aria-label={`${player} progress`}
                aria-valuemin={0}
                aria-valuemax={match.target}
                aria-valuenow={score}
              >
                <div
                  className="score-fill"
                  style={{ width: `${Math.min(100, (score / match.target) * 100)}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
      {isOver ? (
        <MatchResultPanel match={match} self={self} leaveMatch={leaveMatch} />
      ) : (
        <button className="click-button" onClick={() => clickInMatch(match.matchId)}>
          Click!
        </button>
      )}
    </div>
  );
};
