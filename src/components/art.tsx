const icons = {
  archive: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7.5 3v4m9-4v4M3 10h18M7 14h2m3 0h2m-7 3.5h2" /></>,
  stats: <><path d="M3 21h18M5 17v-6h3v6m2.5 0V4h3v13m2.5 0V8h3v9" /></>,
  help: <><circle cx="12" cy="12" r="9.5" /><path d="M9 9a3 3 0 0 1 6 0c0 2-3 2.3-3 4.5m0 3.2v.1" /></>,
  search: <><circle cx="10" cy="10" r="7" /><path d="m15.2 15.2 5.3 5.3" /></>,
  arrow: <path d="M4 12h16m-7-7 7 7-7 7" />,
  bulb: <path d="M8.5 16c0-3-3.2-3.6-3.2-8a6.7 6.7 0 0 1 13.4 0c0 4.4-3.2 5-3.2 8zm1 3h5M11 22h2" />,
  check: <path d="m4 13 5 5L20 6" />,
  copy: <><rect x="8" y="8" width="12" height="13" rx="2" /><path d="M5 16H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" /></>,
}

export function Icon({ name }: { name: keyof typeof icons }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {icons[name]}
    </svg>
  )
}

export function Mark() {
  return (
    <svg className="mark" viewBox="0 0 56 42" fill="currentColor" aria-hidden="true">
      <path d="m39 1 3.1 13.1 13.6 2-12.2 8.4.3 14.7-10.6-8.6-14.5 6 6.1-13.2L17 13.1l14.5.7Z" />
      <path d="m2 5 28 4.7-1.5 2.4L2 6ZM0 15l16.4 1.3 2.6 3.4L0 15.9Zm2 10 19.3-2.1-1.6 3.8L2 26Z" />
    </svg>
  )
}

export function Star() {
  return (
    <svg className="icon star" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="m12 1 3.1 7.2 7.9.9-5.9 5.4 1.7 7.8-6.8-4-6.8 4 1.7-7.8L1 9.1l7.9-.9Z" />
    </svg>
  )
}

export function Envelope({ open }: { open: boolean }) {
  return (
    <svg className="envelope" viewBox="0 0 42 36" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round">
      {open ? (
        <>
          <path d="m2 13 19-11 19 11v20H2Z" fill="var(--sand)" />
          <rect x="6" y="6" width="30" height="25" rx="1" fill="var(--white)" />
          <path d="m16 13 3.5 3.5 7-7" strokeWidth="2.2" />
          <path d="m2 13 19 12 19-12v20H2Z" fill="var(--paper)" />
        </>
      ) : (
        <rect x="2" y="6" width="38" height="25" rx="2" fill="var(--white)" />
      )}
      <path d={open ? 'm3 32 13-10m10 0 13 10' : 'M3 30 17 19m8 0 14 11'} />
      {!open && (
        <>
          <path d="m3 7 18 15L39 7" fill="var(--paper)" />
          <circle cx="21" cy="21" r="4.4" fill="var(--red)" strokeWidth="1.25" />
        </>
      )}
    </svg>
  )
}

export function PrizeEnvelope({ open }: { open: boolean }) {
  return (
    <svg className="prize" data-open={open || undefined} viewBox="0 0 212 138" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" aria-hidden="true">
      <g fill="currentColor" stroke="none">
        <path d="M35 23q-1 12-10 13 9 1 10 13 1-12 10-13-9-1-10-13M180 85q-1 12-10 13 9 1 10 13 1-12 10-13-9-1-10-13" />
        <path d="M143 8q-1 8-7 9 6 1 7 9 1-8 7-9-6-1-7-9M23 91q-1 7-6 8 5 1 6 8 1-7 6-8-5-1-6-8" />
      </g>
      <path d="m13 62 17 5M8 79l20-3m147-32 15-10m-10 21 19-4m-18 15 12 3M71 26l-7-10m20 6-2-9" strokeLinecap="round" />
      <g transform="rotate(-9 106 75)">
        <rect x="51" y="45" width="119" height="75" rx="4" fill="currentColor" />
        {open && (
          <>
            <path d="m46 44 59-38 60 38" fill="#e89a24" />
            <rect x="55" y="23" width="100" height="70" rx="3" fill="var(--white)" />
            <path fill="var(--red)" d="m105 30 5 11 12 1-9 8 3 12-11-6-10 6 2-12-9-8 12-1Z" />
          </>
        )}
        <path d={open ? 'M46 43 105 85 165 43v69q0 3-3 3H49q-3 0-3-3Z' : 'M46 43q0-3 3-3h113q3 0 3 3v69q0 3-3 3H49q-3 0-3-3Z'} fill="#f2ae35" />
        <path d="m47 113 54-42q4-4 9 0l54 42q-1 2-3 2H49Z" fill="#ffc955" />
        <path d="m51 111 44-33m20-1 45 33" strokeWidth=".9" />
        {!open && (
          <>
            <path d="m46 42 54 43q5 4 11 0l54-43-2-2H48Z" fill="#ffda78" />
            <path d="m51 43 54 42 56-42" strokeWidth=".95" />
            <path d="M89 80c-3-8 0-13 4-15 2-5 5-7 11-6 6-2 14 2 15 8 6 4 5 13 1 17-2 6-7 9-13 8-6 2-16-2-18-12Z" fill="var(--red)" />
            <circle cx="105.5" cy="75" r="12" strokeWidth="1.4" />
            <path d="m106 66 2 6 7 .8-5 4 1 7-5-3.7-6 3.7 1.7-7-5-4 6.7-.8Z" fill="#ffda78" strokeWidth="1" />
          </>
        )}
      </g>
    </svg>
  )
}
