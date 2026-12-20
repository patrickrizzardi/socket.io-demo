import { useEffect } from 'react';
import { INVITE_LIFETIME_SECONDS } from '../../contract.ts';
import type { Invite, Notice } from '../../socket/lobbyReducer.ts';
import { useSecondsLeft } from './useSecondsLeft.ts';

const NOTICE_VISIBLE_MS = 5000;

type CountdownBarProps = { secondsLeft: number };

const CountdownBar = ({ secondsLeft }: CountdownBarProps) => (
  <div className="countdown-track" aria-hidden="true">
    <div
      className="countdown-fill"
      style={{ width: `${Math.min(100, (secondsLeft / INVITE_LIFETIME_SECONDS) * 100)}%` }}
    />
  </div>
);

type IncomingInviteToastProps = {
  invite: Invite;
  respondToInvite: (inviteId: string, accept: boolean) => void;
};

const IncomingInviteToast = ({ invite, respondToInvite }: IncomingInviteToastProps) => {
  const secondsLeft = useSecondsLeft(invite.expiresAt);
  return (
    <div
      className="toast toast-invite"
      role="alertdialog"
      aria-label={`Invite from ${invite.peer}`}
    >
      <p>
        <strong>{invite.peer}</strong> invited you to a match
      </p>
      <p className="muted small">Expires in {secondsLeft}s</p>
      <CountdownBar secondsLeft={secondsLeft} />
      <div className="toast-actions">
        <button className="button-primary" onClick={() => respondToInvite(invite.inviteId, true)}>
          Accept
        </button>
        <button className="button-quiet" onClick={() => respondToInvite(invite.inviteId, false)}>
          Decline
        </button>
      </div>
    </div>
  );
};

const OutgoingInviteToast = ({ invite }: { invite: Invite }) => {
  const secondsLeft = useSecondsLeft(invite.expiresAt);
  return (
    <div className="toast" role="status">
      <p>
        Waiting for <strong>{invite.peer}</strong> to answer…
      </p>
      <p className="muted small">Expires in {secondsLeft}s</p>
      <CountdownBar secondsLeft={secondsLeft} />
    </div>
  );
};

type NoticeToastProps = { notice: Notice; dismissNotice: (id: number) => void };

const NoticeToast = ({ notice, dismissNotice }: NoticeToastProps) => {
  useEffect(() => {
    const timer = window.setTimeout(() => dismissNotice(notice.id), NOTICE_VISIBLE_MS);
    return () => window.clearTimeout(timer);
  }, [notice.id, dismissNotice]);

  return (
    <div className="toast toast-notice" role="status">
      <p>{notice.text}</p>
      <button className="button-quiet button-small" onClick={() => dismissNotice(notice.id)}>
        Dismiss
      </button>
    </div>
  );
};

type InviteToastsProps = {
  incoming: Invite[];
  outgoing: Invite | null;
  notices: Notice[];
  respondToInvite: (inviteId: string, accept: boolean) => void;
  dismissNotice: (id: number) => void;
};

export const InviteToasts = ({
  incoming,
  outgoing,
  notices,
  respondToInvite,
  dismissNotice,
}: InviteToastsProps) => (
  <div className="toast-stack">
    {incoming.map((invite) => (
      <IncomingInviteToast
        key={invite.inviteId}
        invite={invite}
        respondToInvite={respondToInvite}
      />
    ))}
    {outgoing !== null && <OutgoingInviteToast invite={outgoing} />}
    {notices.map((notice) => (
      <NoticeToast key={notice.id} notice={notice} dismissNotice={dismissNotice} />
    ))}
  </div>
);
