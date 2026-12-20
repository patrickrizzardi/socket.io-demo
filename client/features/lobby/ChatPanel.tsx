import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { ChatMessage, ChatSendAck } from '../../contract.ts';
import { describeServerError } from '../../socket/describeServerError.ts';

const TYPING_IDLE_MS = 2000;
const MAX_MESSAGE_LENGTH = 500;

const formatTime = (timestamp: number) =>
  new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

type ChatPanelProps = {
  self: string;
  peer: string;
  isPeerOnline: boolean;
  messages: ChatMessage[];
  isPeerTyping: boolean;
  hasPendingInvite: boolean;
  sendMessage: (to: string, text: string) => Promise<ChatSendAck>;
  setTyping: (to: string, isTyping: boolean) => void;
  sendInvite: (to: string) => Promise<void>;
  closeChat: () => void;
};

export const ChatPanel = ({
  self,
  peer,
  isPeerOnline,
  messages,
  isPeerTyping,
  hasPendingInvite,
  sendMessage,
  setTyping,
  sendInvite,
  closeChat,
}: ChatPanelProps) => {
  const [draft, setDraft] = useState('');
  const [sendError, setSendError] = useState<string | null>(null);
  const isTypingRef = useRef(false);
  const idleTimer = useRef<number | undefined>(undefined);
  const endOfMessages = useRef<HTMLDivElement>(null);

  const stopTyping = () => {
    window.clearTimeout(idleTimer.current);
    if (isTypingRef.current) {
      isTypingRef.current = false;
      setTyping(peer, false);
    }
  };

  useEffect(() => stopTyping, []);

  useEffect(() => {
    endOfMessages.current?.scrollIntoView({ block: 'end' });
  }, [messages.length, isPeerTyping]);

  const changeDraft = (text: string) => {
    setDraft(text);
    setSendError(null);
    if (text === '') return stopTyping();
    if (!isTypingRef.current) {
      isTypingRef.current = true;
      setTyping(peer, true);
    }
    window.clearTimeout(idleTimer.current);
    idleTimer.current = window.setTimeout(stopTyping, TYPING_IDLE_MS);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (text === '') return;
    stopTyping();
    const ack = await sendMessage(peer, text);
    if (ack.ok) setDraft('');
    else setSendError(describeServerError(ack.error));
  };

  return (
    <section className="card chat" aria-label={`Chat with ${peer}`}>
      <header className="chat-header">
        <button className="button-quiet button-small chat-back" onClick={closeChat}>
          ← Players
        </button>
        <span
          className={isPeerOnline ? 'online-dot' : 'offline-dot'}
          role="img"
          aria-label={isPeerOnline ? 'online' : 'offline'}
        />
        <h2>{peer}</h2>
        <button
          className="button-primary button-small chat-invite"
          disabled={!isPeerOnline || hasPendingInvite}
          onClick={() => void sendInvite(peer)}
        >
          Invite to match
        </button>
      </header>
      <div className="chat-messages" role="log" aria-live="polite">
        {messages.length === 0 && <p className="muted center">Say hi to {peer}</p>}
        {messages.map((message) => (
          <div
            key={message.id}
            className={`bubble ${message.from === self ? 'bubble-own' : 'bubble-peer'}`}
          >
            <span className="bubble-text">{message.text}</span>
            <span className="bubble-time">{formatTime(message.at)}</span>
          </div>
        ))}
        {isPeerTyping && (
          <p className="typing-indicator muted small" role="status">
            {peer} is typing
            <span className="typing-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          </p>
        )}
        <div ref={endOfMessages} />
      </div>
      <form className="chat-form" onSubmit={(event) => void submit(event)}>
        {sendError !== null && (
          <p className="error small" role="alert">
            ⚠ Message not sent: {sendError}
          </p>
        )}
        <div className="chat-form-row">
          <input
            aria-label={`Message ${peer}`}
            placeholder={isPeerOnline ? `Message ${peer}` : `${peer} is offline`}
            value={draft}
            maxLength={MAX_MESSAGE_LENGTH}
            disabled={!isPeerOnline}
            autoComplete="off"
            onChange={(event) => changeDraft(event.target.value)}
          />
          <button
            type="submit"
            className="button-primary"
            disabled={!isPeerOnline || draft.trim() === ''}
          >
            Send
          </button>
        </div>
      </form>
    </section>
  );
};
