// Only stable, three-part release tags. Never follow links from a release body.
export function compareRelayRelease(tag: string, installed: string) {
  const parse = (value: string) => {
    const match = /^v?(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/.exec(value);
    if (!match) throw new Error('invalid');
    return match.slice(1).map(Number);
  };
  const remote = parse(tag);
  const local = parse(installed);
  const different = remote.findIndex((part, i) => part !== local[i]);
  return {
    tag,
    version: remote.join('.'),
    state: different === -1 ? 'current' : remote[different] > local[different] ? 'available' : 'ahead',
  } as const;
}
