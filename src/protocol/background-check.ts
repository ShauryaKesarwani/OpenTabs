export type BackgroundCheckRequest = { type: 'background-check' };
export type BackgroundCheckReply = { type: 'background-ready' };

export function isBackgroundCheckRequest(value: unknown): value is BackgroundCheckRequest {
  return typeof value === 'object' && value !== null &&
    'type' in value && value.type === 'background-check';
}

export function isBackgroundCheckReply(value: unknown): value is BackgroundCheckReply {
  return typeof value === 'object' && value !== null &&
    'type' in value && value.type === 'background-ready';
}
