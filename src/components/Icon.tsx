const paths = {
  plan: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15',
  budget: 'M3 6h16a2 2 0 0 1 2 2v11H5a2 2 0 0 1-2-2zM3 6l14-3v3M21 11h-6v4h6M17 13h.01',
  pack: 'M7 5H4v16h16V5h-3M8 3h8v4H8zM8 13l2 2 5-5',
  scraps: 'M4 4h16v16H4zM4 16l5-5 4 4 2-2 5 5M16 8h.01',
  notes: 'M4 4h16v12H9l-5 4zM8 9h8M8 12h5',
  timeline: 'M12 4v16M12 6H6M12 12h6M12 18H6M4 6h.01M20 12h.01M4 18h.01',
  profile: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM4 21v-2a8 5 0 0 1 16 0v2',
  compass: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0zM16 8l-2 6-6 2 2-6z',
  pin: 'M19 10c0 5-7 10-7 10S5 15 5 10a7 7 0 0 1 14 0zM14 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
}

export type IconName = keyof typeof paths

export function Icon({ name }: { name: IconName }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  )
}
