export function Envelope({ open }: { open: boolean }) {
  return (
    <svg className="envelope" data-open={open || undefined} viewBox="0 0 60 48" aria-hidden="true">
      <path className="env-flap-back" d="M4 18h52L30 0z" fill="#c2b1b6" />
      <rect className="env-card" x="10" y="20" width="40" height="22" fill="var(--velvet)" />
      <path d="M4 18h52v28H4z" fill="#f4eef0" />
      <path d="M4 46l26-17 26 17z" fill="#e0d5d8" />
      <path className="env-flap" d="M4 18h52L30 36z" fill="#cdbfc3" />
      <circle className="env-seal" cx="30" cy="34" r="5" fill="var(--velvet)" />
    </svg>
  )
}

export function Lamps({ left, total }: { left: number; total: number }) {
  return (
    <div className="misses-left">
      <div className="lamps" aria-hidden="true">
        {Array.from({ length: total }, (_, i) => (
          <i key={i} data-out={i >= left || undefined} />
        ))}
      </div>
      <p>
        <b>{left}</b> {left === 1 ? 'miss' : 'misses'} left
      </p>
    </div>
  )
}

export function Star() {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
      <path d="M12 2l3 6.600 7.200.800-5.400 4.900 1.500 7.100L12 17.800 5.700 21.400l1.500-7.100L1.800 9.400 9 8.600z" />
    </svg>
  )
}
