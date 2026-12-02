const paths = {
  plan: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15',
  budget: 'M3 6h16a2 2 0 0 1 2 2v11H5a2 2 0 0 1-2-2zM3 6l14-3v3M21 11h-6v4h6M17 13h.01',
  scraps: 'M4 4h16v16H4zM4 16l5-5 4 4 2-2 5 5M16 8h.01',
  notes: 'M4 4h16v12H9l-5 4zM8 9h8M8 12h5',
  timeline: 'M12 4v16M12 6H6M12 12h6M12 18H6M4 6h.01M20 12h.01M4 18h.01',
  people: 'M16 20v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2m20 0v-2a5 5 0 0 0-4-5M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0zm4-4a4 4 0 0 1 0 8',
  plane: 'M22 2 9 15m13-13-5 20-5-9-9-5 19-6z',
  walk: 'M14 4a2 2 0 1 1-4 0 2 2 0 0 1 4 0zm-7 8 3-3 3 1 3 4h4M12 10l-2 7-4 4m5-6 4 2 2 4',
  stay: 'M3 20V7m0 10h18v3m0-3v-4a2 2 0 0 0-2-2h-7v6M3 13h9m-7-3a2 2 0 1 1 4 0 2 2 0 0 1-4 0z',
  eat: 'M4 3v6a3 3 0 0 0 6 0V3M7 3v18m12 0V3c-3 2-4 5-4 10h4',
  book: 'M4 5h16v15H4zM4 9h16M8 3v4m8-4v4m-8 7 2 2 5-4',
  compass: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0zM16 8l-2 6-6 2 2-6z',
  pin: 'M19 10c0 5-7 10-7 10S5 15 5 10a7 7 0 0 1 14 0zM14 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',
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
