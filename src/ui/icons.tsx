import type { ReactNode } from 'react';

const icon = (children: ReactNode) => () => <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
  strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;

export const PlusIcon = icon(<path d="M12 5v14M5 12h14" />);
export const HistoryIcon = icon(<><path d="M4 5v4.5h4.5" /><path d="M4.6 9.5A8 8 0 1 1 4 13" /><path d="M12 8.5V12l2.5 1.7" /></>);
export const SettingsIcon = icon(<><path d="M4 7h9M19 7h1M4 17h1M11 17h9" /><circle cx="16" cy="7" r="2.5" /><circle cx="8" cy="17" r="2.5" /></>);
export const CloseIcon = icon(<path d="m6.5 6.5 11 11M17.5 6.5l-11 11" />);
export const MicIcon = icon(<><rect x="9" y="3.5" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5" /></>);
export const KeyboardIcon = icon(<><rect x="3" y="6" width="18" height="12" rx="3" /><path d="M7 10h.01M10.3 10h.01M13.7 10h.01M17 10h.01M8.5 14h7" /></>);
export const SendIcon = icon(<path d="M12 19V5.5M6 11l6-6 6 6" />);
export const FileIcon = icon(<path d="m19 11.5-7.3 7.3a4.6 4.6 0 0 1-6.5-6.5l7.7-7.7a3 3 0 0 1 4.3 4.3l-7.7 7.7a1.5 1.5 0 0 1-2.1-2.1l6.9-6.9" />);
export const PageIcon = icon(<><rect x="3.5" y="4.5" width="17" height="15" rx="3" /><path d="M3.5 9h17" /></>);
export const SpeakerIcon = icon(<path d="M5 9.5v5h3l4.5 3.5V6L8 9.5zM16 9.5a3.5 3.5 0 0 1 0 5M18.5 7a7 7 0 0 1 0 10" />);
