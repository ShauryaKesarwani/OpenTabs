export type Mood = 'idle' | 'listening' | 'thinking' | 'reading' | 'moving' | 'typing' | 'waiting' | 'speaking' | 'happy' | 'sad';

// Where the character is looking: the control being used, in page coordinates.
let point: { x: number; y: number; until: number } | undefined;
export const lookAt = (x: number, y: number) => { point = { x, y, until: performance.now() + 1100 }; };
export const gaze = () => point && point.until > performance.now() ? point : undefined;

const moods: Record<string, Mood> = {
  type: 'typing', select: 'typing', press: 'typing', attach: 'typing', click: 'moving', click_at: 'moving', navigate: 'moving', switch_tab: 'moving',
  scroll: 'reading', read: 'reading', read_pages: 'reading', tabs: 'reading', screenshot: 'reading', wait: 'thinking', todos: 'thinking', ask: 'waiting',
};
export const moodFor = (tool?: string): Mood => tool ? moods[tool] ?? 'thinking' : 'thinking';

export function activity(tool?: string, label?: string) {
  const name = label;
  switch (tool) {
    case 'type': return name ? `Typing in ${name}` : 'Typing';
    case 'select': return name ? `Choosing ${name}` : 'Choosing an option';
    case 'click': return name ? `Clicking ${name}` : 'Clicking';
    case 'click_at': return 'Clicking on the page';
    case 'screenshot': return 'Looking at the page';
    case 'read_pages': return 'Reading several pages';
    case 'press': return 'Pressing a key';
    case 'navigate': return 'Opening the page';
    case 'switch_tab': return 'Switching tabs';
    case 'tabs': return 'Looking through your tabs';
    case 'scroll': case 'read': return 'Reading the page';
    case 'wait': return 'Waiting for the page';
    default: return 'Thinking';
  }
}
