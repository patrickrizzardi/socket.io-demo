import type { ClientErrorCode } from '../contract.ts';

const ERROR_DESCRIPTIONS: Record<ClientErrorCode, string> = {
  invalid: 'That request was not valid.',
  taken: 'That username is already taken.',
  not_joined: 'You are not in the lobby yet.',
  offline: 'That player is offline.',
  self: "You can't do that with yourself.",
  in_match: 'That player is already in a match.',
  pending_invite: 'There is already a pending invite between you two.',
  rate_limited: "You're sending too fast. Slow down a little.",
  already_joined: 'You are already in the lobby.',
  no_answer: 'No answer from the server. Check your connection.',
};

export const describeServerError = (code: ClientErrorCode): string => ERROR_DESCRIPTIONS[code];
