export function ArtifactsIcon({ className }: { className?: string }) {
  return (
    <svg className={className} aria-hidden='true' viewBox='0 0 24 24' fill='none' stroke='currentColor'
      strokeWidth='1.85' strokeLinecap='round' strokeLinejoin='round'>
      <rect x='3' y='3' width='7' height='7' rx='1.8' />
      <rect x='3' y='14' width='7' height='7' rx='1.8' />
      <rect x='14' y='14' width='7' height='7' rx='1.8' />
      <path d='M17.6 1.5C18.2 5 19 5.8 22.5 6.4C19 7 18.2 7.8 17.6 11.3C17 7.8 16.2 7 12.7 6.4C16.2 5.8 17 5 17.6 1.5Z'
        fill='currentColor' strokeWidth='0.75' />
    </svg>
  );
}

export function SidebarIcon({ expanded = false }: { expanded?: boolean }) {
  return (
    <svg
      aria-hidden='true'
      viewBox='0 0 24 24'
      fill='none'
      stroke='currentColor'
      strokeWidth='1.75'
      strokeLinecap='round'
      className='!size-[21px] text-zinc-700 dark:text-zinc-200'
    >
      <rect x='2.25' y='3.5' width='19.5' height='17' rx='4' />
      <path d='M9.5 4v16' />
      <path d='M5.3 8h1.2m-1.2 3h1.2' strokeWidth='1.45' />
      {expanded && <path d='M3 7.5A3.25 3.25 0 0 1 6.25 4.25H9v15.5H6.25A3.25 3.25 0 0 1 3 16.5Z' fill='currentColor' opacity='.12' stroke='none' />}
    </svg>
  );
}

export const LoaderIcon = ({ size = 16 }: { size?: number }) => {
  return (
    <svg
      height={size}
      strokeLinejoin='round'
      viewBox='0 0 16 16'
      width={size}
      style={{ color: 'currentcolor' }}
    >
      <g clipPath='url(#clip0_2393_1490)'>
        <path d='M8 0V4' stroke='currentColor' strokeWidth='1.5' />
        <path
          opacity='0.5'
          d='M8 16V12'
          stroke='currentColor'
          strokeWidth='1.5'
        />
        <path
          opacity='0.9'
          d='M3.29773 1.52783L5.64887 4.7639'
          stroke='currentColor'
          strokeWidth='1.5'
        />
        <path
          opacity='0.1'
          d='M12.7023 1.52783L10.3511 4.7639'
          stroke='currentColor'
          strokeWidth='1.5'
        />
        <path
          opacity='0.4'
          d='M12.7023 14.472L10.3511 11.236'
          stroke='currentColor'
          strokeWidth='1.5'
        />
        <path
          opacity='0.6'
          d='M3.29773 14.472L5.64887 11.236'
          stroke='currentColor'
          strokeWidth='1.5'
        />
        <path
          opacity='0.2'
          d='M15.6085 5.52783L11.8043 6.7639'
          stroke='currentColor'
          strokeWidth='1.5'
        />
        <path
          opacity='0.7'
          d='M0.391602 10.472L4.19583 9.23598'
          stroke='currentColor'
          strokeWidth='1.5'
        />
        <path
          opacity='0.3'
          d='M15.6085 10.4722L11.8043 9.2361'
          stroke='currentColor'
          strokeWidth='1.5'
        />
        <path
          opacity='0.8'
          d='M0.391602 5.52783L4.19583 6.7639'
          stroke='currentColor'
          strokeWidth='1.5'
        />
      </g>
      <defs>
        <clipPath id='clip0_2393_1490'>
          <rect width='16' height='16' fill='white' />
        </clipPath>
      </defs>
    </svg>
  );
};
