export const startDemoForm = { type: 'start-demo-form' } as const;
export const stopDemoForm = { type: 'stop-demo-form' } as const;
export const inspectDemoForm = { type: 'inspect-demo-form' } as const;

export function hasDemoTask(value: unknown): value is { taskId: string } {
  return !!value && typeof value === 'object' && 'taskId' in value &&
    typeof value.taskId === 'string' && /^[a-f0-9-]{36}$/.test(value.taskId);
}

export type DemoFormReply = { verified: true } | { error: string };

export const demoFields = [
  { id: 'demo-name', label: 'Full name', value: 'Alex Example' },
  { id: 'demo-email', label: 'Email address', value: 'alex@example.test' },
] as const;

export function isDemoFixture(url: string): boolean {
  try {
    const { origin, pathname } = new URL(url);
    return (origin === 'http://127.0.0.1:4173' || origin === 'http://localhost:4173') &&
      pathname === '/opentabs-fixture.html';
  } catch {
    return false;
  }
}

export function isDemoMessage(value: unknown, type: string): value is { type: string } {
  return Boolean(value && typeof value === 'object' && 'type' in value && value.type === type);
}

export function hasDemoSnapshot(value: unknown): value is { snapshot: string } {
  return Boolean(value && typeof value === 'object' && 'snapshot' in value &&
    typeof value.snapshot === 'string' && /^[a-f0-9-]{36}$/.test(value.snapshot));
}
