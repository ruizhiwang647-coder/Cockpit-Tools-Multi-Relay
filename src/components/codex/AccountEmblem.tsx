// A stable graphic for each account, independent of email and key contents.
export function AccountEmblem({ id }: { id: string }) {
  let mark = 0;
  for (const unit of id) mark = (mark * 31 + unit.charCodeAt(0)) >>> 0;
  const hue = [258, 330, 201, 22, 164, 229, 286][mark % 7];
  const petals = 4 + (mark % 5);
  return <svg className="account-emblem" width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
    <rect x="0" y="0" width="40" height="40" rx="14" fill={`hsl(${hue}, 85%, 92%)`}/>
    <g fill={`hsl(${hue}, 64%, 47%)`} transform={`rotate(${mark % 45} 20 20)`}>
      {Array.from({length:petals},(_, i) =>
        <ellipse key={i} cx="20" cy="13" rx={petals === 4 ? 5.5 : 4} ry="6"
          transform={`rotate(${360*i/petals} 20 20)`}/>)}
      <circle cx="20" cy="20" r="5" fill="white"/>
      <circle cx="20" cy="20" r="2.6"/>
    </g>
  </svg>;
}
