import { computeAccessibleName } from 'dom-accessibility-api';

// Keep the snapshot and the attachment ticket on the same accessible field label.
// The file list and the input's value are never used to build the label.
export function uploadLabel(input: HTMLInputElement) {
  const labelled = input.hasAttribute('aria-labelledby') ? computeAccessibleName(input) : '';
  const name = labelled || input.ariaLabel || input.labels?.[0]?.innerText;
  return name?.replace(/\s+/g, ' ').trim().slice(0, 120);
}
