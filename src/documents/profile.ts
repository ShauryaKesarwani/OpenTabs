// Exact, reviewable labels only. Never infer identity from arbitrary prose or page values.
const fields = ['Full name', 'Email', 'University', 'Degree', 'Major', 'Graduation year',
  'Employer', 'Job title', 'City', 'Skills', 'Industry'] as const;

export function profileFacts(text: string) {
  const lines = text.split(/\r?\n/).map(line => line.trim());
  return fields.flatMap(field => {
    const prefix = field.toLowerCase() + ':';
    const values = lines.filter(line => line.toLowerCase().startsWith(prefix))
      .map(line => line.slice(prefix.length).trim());
    const value = values[0];
    return values.length === 1 && value && value.length <= 100 ? [{ field, value }] : [];
  });
}

export type Profile = { id: string; name: string; share: boolean; sharingRevision?: string; USERINFO?: ReturnType<typeof profileFacts> };

export function wantsProfile(goal: string) {
  return /\b(resume|cv|profile)\b|résumé/i.test(goal);
}

export function profileContext(records: Profile[], goal: string, labels: string[]) {
  const profiles = records.filter(record => record.share && record.USERINFO?.length);
  const form = resumeFill(goal);
  if (!wantsProfile(goal)) return [];
  if (profiles.length > 1) return ['Multiple shared resumes. Ask the user to share only the intended one.'];
  const source = profiles[0];
  if (!source?.USERINFO) return [];
  const requested = labels.slice(0, 40).map(label => label.replace(/[ *:]+$/, '').toLowerCase());
  const relevant = source.USERINFO.filter(({ field }) => new RegExp('\\b' + field + '\\b', 'i').test(goal) ||
    (form && requested.includes(field.toLowerCase()))).slice(0, 8);
  return [`USERINFO resume ${JSON.stringify(source.name.slice(0, 100))} #${source.id.slice(0, 8)}. Available fields: ${source.USERINFO.map(f => f.field).join(', ')}`,
    ...relevant.map(({ field, value }) => `${field}: ${value}`)];
}

export function resumeFill(goal: string) {
  return /\b(fill|complete|populate)\b/i.test(goal) && /\b(resume|cv)\b|résumé/i.test(goal);
}

// Old records have no revision until the user next changes sharing.
export function profileGrant(records: Profile[]) {
  const shared = records.filter(item => item.share && item.USERINFO?.length);
  if (shared.length !== 1) return;
  const source = shared[0]!;
  return source.id + '/' + (source.sharingRevision ?? 'legacy');
}

export function matchesFact(records: Profile[], label: string, value: string) {
  const shared = records.filter(item => item.share && item.USERINFO?.length);
  return shared.length === 1 && !!shared[0]?.USERINFO?.some(f =>
    f.field.toLowerCase() === label.replace(/[ *:]+$/, '').toLowerCase() && f.value === value);
}
