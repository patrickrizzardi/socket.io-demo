import { useState, type FormEvent } from 'react';
import type { JoinFailure } from '../../socket/useLobby.ts';

const FAILURE_MESSAGES: Record<JoinFailure, string> = {
  taken: 'That username is already taken. Try another one.',
  invalid: 'Use 2–20 characters: letters, numbers or underscores.',
  offline: "Can't reach the server right now. Please try again in a moment.",
};

type UsernameEntryProps = {
  join: (username: string) => Promise<JoinFailure | null>;
  isConnected: boolean;
};

export const UsernameEntry = ({ join, isConnected }: UsernameEntryProps) => {
  const [username, setUsername] = useState('');
  const [failure, setFailure] = useState<JoinFailure | null>(null);
  const [isPending, setIsPending] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setIsPending(true);
    setFailure(await join(username.trim()));
    setIsPending(false);
  };

  return (
    <form className="card username-card" onSubmit={(event) => void submit(event)}>
      <h1>Join the lobby</h1>
      <p className="muted">Pick any username. No signup, no password.</p>
      <label htmlFor="username">Username</label>
      <input
        id="username"
        name="username"
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        autoFocus
        value={username}
        onChange={(event) => {
          setUsername(event.target.value);
          setFailure(null);
        }}
        aria-invalid={failure !== null}
        aria-describedby="username-help"
      />
      <p
        id="username-help"
        className={failure === null ? 'muted small' : 'error small'}
        role="alert"
      >
        {failure === null
          ? '2–20 letters, numbers or underscores'
          : `⚠ ${FAILURE_MESSAGES[failure]}`}
      </p>
      <button
        type="submit"
        className="button-primary"
        disabled={!isConnected || isPending || username === ''}
      >
        {isConnected ? 'Join lobby' : 'Connecting…'}
      </button>
    </form>
  );
};
