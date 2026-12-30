import { browser } from 'wxt/browser';
import { maxSkills, skill, starters, type Skill } from './format';

export const maxInstructions = 2000;

// The starters are ordinary skills. Editing or deleting them is remembered.
export async function getSkills(): Promise<Skill[]> {
  const { skills } = await browser.storage.local.get('skills');
  if (!Array.isArray(skills)) return starters.map((item, index) => ({ ...item, id: `00000000-0000-4000-8000-00000000000${index}`, enabled: true }));
  return skills.flatMap(item => skill.safeParse(item).data ?? []);
}

export const saveSkills = (skills: Skill[]) => browser.storage.local.set({ skills: skills.slice(0, maxSkills).map(item => skill.parse(item)) });

export async function getInstructions(): Promise<string> {
  const { customInstructions } = await browser.storage.local.get('customInstructions');
  return typeof customInstructions === 'string' ? customInstructions.slice(0, maxInstructions) : '';
}
export const saveInstructions = (text: string) => browser.storage.local.set({ customInstructions: text.trim().slice(0, maxInstructions) });
