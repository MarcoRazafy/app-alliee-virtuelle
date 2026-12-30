/*
 * Icônes de l'application, style « Pleines » : les objets (dossier, personne, cloche…) sont des formes
 * pleines, les signes (flèches, croix, plus…) sont des traits épais. Tout suit la couleur du texte.
 * Une nouvelle icône se dessine sur une grille de 24 × 24 avec solid() ou line().
 */
function base(children, props) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      {children}
    </svg>
  );
}

/** Forme pleine : dans un même tracé, une forme posée sur une autre y fait un trou (evenodd). */
const solid =
  (...shapes) =>
  (props) =>
    base(
      shapes.map((d) => <path key={d} d={d} fill="currentColor" fillRule="evenodd" />),
      props
    );

const line =
  (d, width = 2.6) =>
  (props) =>
    base(<path d={d} stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />, props);

/* ---------- Formes pleines ---------- */
/** Espace de l’arborescence. */
export const IconSpace = solid(
  'M4.9 2.5h3.6a2.4 2.4 0 012.4 2.4v3.6a2.4 2.4 0 01-2.4 2.4h-3.6a2.4 2.4 0 01-2.4-2.4v-3.6a2.4 2.4 0 012.4-2.4z',
  'M15.5 2.5h3.6a2.4 2.4 0 012.4 2.4v3.6a2.4 2.4 0 01-2.4 2.4h-3.6a2.4 2.4 0 01-2.4-2.4v-3.6a2.4 2.4 0 012.4-2.4z',
  'M4.9 13.1h3.6a2.4 2.4 0 012.4 2.4v3.6a2.4 2.4 0 01-2.4 2.4h-3.6a2.4 2.4 0 01-2.4-2.4v-3.6a2.4 2.4 0 012.4-2.4z',
  'M15.5 13.1h3.6a2.4 2.4 0 012.4 2.4v3.6a2.4 2.4 0 01-2.4 2.4h-3.6a2.4 2.4 0 01-2.4-2.4v-3.6a2.4 2.4 0 012.4-2.4z'
);

export const IconWorkspace = solid(
  'M4.8 2.8h14.4a3 3 0 013 3v7.8a3 3 0 01-3 3h-14.4a3 3 0 01-3-3v-7.8a3 3 0 013-3zM6.3 6.2h6.2a1.1 1.1 0 011.1 1.1a1.1 1.1 0 01-1.1 1.1h-6.2a1.1 1.1 0 01-1.1-1.1a1.1 1.1 0 011.1-1.1zM6.3 10.4h3a1.1 1.1 0 011.1 1.1a1.1 1.1 0 01-1.1 1.1h-3a1.1 1.1 0 01-1.1-1.1a1.1 1.1 0 011.1-1.1z',
  'M10.1 16.6h3.8v2.6h-3.8z',
  'M7.9 18.8h8.2a1.3 1.3 0 011.3 1.3a1.3 1.3 0 01-1.3 1.3h-8.2a1.3 1.3 0 01-1.3-1.3a1.3 1.3 0 011.3-1.3z'
);

export const IconDashboard = solid(
  'M4.9 2.5h3.6a2.4 2.4 0 012.4 2.4v6.2a2.4 2.4 0 01-2.4 2.4h-3.6a2.4 2.4 0 01-2.4-2.4v-6.2a2.4 2.4 0 012.4-2.4z',
  'M15.5 2.5h3.6a2.4 2.4 0 012.4 2.4v1.2a2.4 2.4 0 01-2.4 2.4h-3.6a2.4 2.4 0 01-2.4-2.4v-1.2a2.4 2.4 0 012.4-2.4z',
  'M4.9 15.7h3.6a2.4 2.4 0 012.4 2.4v1a2.4 2.4 0 01-2.4 2.4h-3.6a2.4 2.4 0 01-2.4-2.4v-1a2.4 2.4 0 012.4-2.4z',
  'M15.5 10.7h3.6a2.4 2.4 0 012.4 2.4v6a2.4 2.4 0 01-2.4 2.4h-3.6a2.4 2.4 0 01-2.4-2.4v-6a2.4 2.4 0 012.4-2.4z'
);

export const IconCalendarCheck = solid(
  'M2.5 8.6V7a3 3 0 013-3h13a3 3 0 013 3v1.6z',
  'M2.5 10.5h19v8a3 3 0 01-3 3h-13a3 3 0 01-3-3zM7.64 16.69L10.92 19.84L16.48 14.28A1.1 1.1 0 0014.92 12.72L10.88 16.76L9.16 15.11A1.1 1.1 0 007.64 16.69z',
  'M7.9 1.7a1.3 1.3 0 011.3 1.3v1.8a1.3 1.3 0 01-1.3 1.3a1.3 1.3 0 01-1.3-1.3v-1.8a1.3 1.3 0 011.3-1.3z',
  'M16.1 1.7a1.3 1.3 0 011.3 1.3v1.8a1.3 1.3 0 01-1.3 1.3a1.3 1.3 0 01-1.3-1.3v-1.8a1.3 1.3 0 011.3-1.3z'
);

export const IconCalendarWeek = solid(
  'M2.5 8.6V7a3 3 0 013-3h13a3 3 0 013 3v1.6z',
  'M2.5 10.5h19v8a3 3 0 01-3 3h-13a3 3 0 01-3-3zM6.8 13h1.6a0.8 0.8 0 010.8 0.8v0.8a0.8 0.8 0 01-0.8 0.8h-1.6a0.8 0.8 0 01-0.8-0.8v-0.8a0.8 0.8 0 010.8-0.8zM11.2 13h1.6a0.8 0.8 0 010.8 0.8v0.8a0.8 0.8 0 01-0.8 0.8h-1.6a0.8 0.8 0 01-0.8-0.8v-0.8a0.8 0.8 0 010.8-0.8zM15.6 13h1.6a0.8 0.8 0 010.8 0.8v0.8a0.8 0.8 0 01-0.8 0.8h-1.6a0.8 0.8 0 01-0.8-0.8v-0.8a0.8 0.8 0 010.8-0.8zM6.8 17h1.6a0.8 0.8 0 010.8 0.8v0.8a0.8 0.8 0 01-0.8 0.8h-1.6a0.8 0.8 0 01-0.8-0.8v-0.8a0.8 0.8 0 010.8-0.8zM11.2 17h1.6a0.8 0.8 0 010.8 0.8v0.8a0.8 0.8 0 01-0.8 0.8h-1.6a0.8 0.8 0 01-0.8-0.8v-0.8a0.8 0.8 0 010.8-0.8z',
  'M7.9 1.7a1.3 1.3 0 011.3 1.3v1.8a1.3 1.3 0 01-1.3 1.3a1.3 1.3 0 01-1.3-1.3v-1.8a1.3 1.3 0 011.3-1.3z',
  'M16.1 1.7a1.3 1.3 0 011.3 1.3v1.8a1.3 1.3 0 01-1.3 1.3a1.3 1.3 0 01-1.3-1.3v-1.8a1.3 1.3 0 011.3-1.3z'
);

export const IconChecklist = solid(
  'M6.8 3.4h10.4a3 3 0 013 3v12.8a3 3 0 01-3 3h-10.4a3 3 0 01-3-3v-12.8a3 3 0 013-3zM7.4 3.4h9.2v3a1.3 1.3 0 01-1.3 1.3H8.7a1.3 1.3 0 01-1.3-1.3zM7.54 14.99L11.04 18.36L16.7 12.35A1.1 1.1 0 0015.1 10.85L10.96 15.24L9.06 13.41A1.1 1.1 0 007.54 14.99z',
  'M10.3 1.4h3.4a1.5 1.5 0 011.5 1.5v1.8a1.5 1.5 0 01-1.5 1.5h-3.4a1.5 1.5 0 01-1.5-1.5v-1.8a1.5 1.5 0 011.5-1.5z'
);

export const IconChat = solid('M5 3h14a3 3 0 013 3v9a3 3 0 01-3 3h-7.5l-4.7 3.9c-.6.5-1.5.1-1.5-.7V18H5a3 3 0 01-3-3V6a3 3 0 013-3zM6.2 10.5a1.4 1.4 0 102.8 0a1.4 1.4 0 10-2.8 0zM10.6 10.5a1.4 1.4 0 102.8 0a1.4 1.4 0 10-2.8 0zM15 10.5a1.4 1.4 0 102.8 0a1.4 1.4 0 10-2.8 0z');

export const IconSend = solid('M3.5 3.2c-.9-.4-1.8.4-1.5 1.3L4.6 10.8h8.3a1.2 1.2 0 010 2.4H4.6L2 19.5c-.3.9.6 1.7 1.5 1.3l18-7.7c1-.4 1-1.8 0-2.2z');

export const IconBarChart = solid(
  'M4.4 11.5h1.6a1.6 1.6 0 011.6 1.6v6.8a1.6 1.6 0 01-1.6 1.6h-1.6a1.6 1.6 0 01-1.6-1.6v-6.8a1.6 1.6 0 011.6-1.6z',
  'M11.2 2.5h1.6a1.6 1.6 0 011.6 1.6v15.8a1.6 1.6 0 01-1.6 1.6h-1.6a1.6 1.6 0 01-1.6-1.6v-15.8a1.6 1.6 0 011.6-1.6z',
  'M18 7.5h1.6a1.6 1.6 0 011.6 1.6v10.8a1.6 1.6 0 01-1.6 1.6h-1.6a1.6 1.6 0 01-1.6-1.6v-10.8a1.6 1.6 0 011.6-1.6z'
);

export const IconFolder = solid('M1.8 6.3a2.7 2.7 0 012.7-2.7h4.2c.8 0 1.5.3 2 .9l1.5 1.7h7.3a2.7 2.7 0 012.7 2.7v8.8a2.7 2.7 0 01-2.7 2.7h-15a2.7 2.7 0 01-2.7-2.7z');

export const IconFolderOpen = solid(
  'M1.6 6.3a2.7 2.7 0 012.7-2.7h4.2c.8 0 1.5.3 2 .9L12 6.2h5.4a2.7 2.7 0 012.7 2.7v.4H7.2a3.3 3.3 0 00-3.1 2.2l-2.5 6.6z',
  'M7.2 11h14.6c.9 0 1.5.9 1.2 1.7l-2.2 6a2.6 2.6 0 01-2.5 1.7H3.1l2.9-8.5c.2-.5.7-.9 1.2-.9z'
);

export const IconUser = solid(
  'M7.1 7.4a4.9 4.9 0 109.8 0a4.9 4.9 0 10-9.8 0z',
  'M3.6 20.1c.3-3.8 3.8-6.3 8.4-6.3s8.1 2.5 8.4 6.3c.1.9-.6 1.6-1.4 1.6H5c-.8 0-1.5-.7-1.4-1.6z'
);

export const IconUsers = solid(
  'M4.6 7.8a4.2 4.2 0 108.4 0a4.2 4.2 0 10-8.4 0z',
  'M1.2 19.3c.2-3.4 3.3-5.7 7.6-5.7s7.4 2.3 7.6 5.7c.1.8-.5 1.5-1.3 1.5H2.5c-.8 0-1.4-.7-1.3-1.5z',
  'M14.1 8.9a3.2 3.2 0 106.4 0a3.2 3.2 0 10-6.4 0z',
  'M18.3 20.8h3.2c.8 0 1.4-.7 1.3-1.5-.3-2.9-2.6-5-5.9-5.2 1.2 1.3 1.9 3 1.9 5 0 .6-.2 1.2-.5 1.7z'
);

export const IconBriefcase = solid(
  'M7.3 6.4V5.3A3.3 3.3 0 0110.6 2h2.8a3.3 3.3 0 013.3 3.3v1.1h-2.5V5.5a1 1 0 00-1-1h-2.4a1 1 0 00-1 1v.9z',
  'M4.8 6.4h14.4a3 3 0 013 3v9a3 3 0 01-3 3h-14.4a3 3 0 01-3-3v-9a3 3 0 013-3zM1.8 13h7.6v1.9H1.8zM14.6 13h7.6v1.9h-7.6z'
);

export const IconAlert = solid('M9.8 3.2a2.55 2.55 0 014.4 0l8 13.9a2.55 2.55 0 01-2.2 3.8H4a2.55 2.55 0 01-2.2-3.8zM12 7.8a1.2 1.2 0 011.2 1.2v3.8a1.2 1.2 0 01-1.2 1.2a1.2 1.2 0 01-1.2-1.2v-3.8a1.2 1.2 0 011.2-1.2zM10.6 17a1.4 1.4 0 102.8 0a1.4 1.4 0 10-2.8 0z');

export const IconAlertCircle = solid('M2 12a10 10 0 1020 0a10 10 0 10-20 0zM12 6.2a1.2 1.2 0 011.2 1.2v5a1.2 1.2 0 01-1.2 1.2a1.2 1.2 0 01-1.2-1.2v-5a1.2 1.2 0 011.2-1.2zM10.6 16.7a1.4 1.4 0 102.8 0a1.4 1.4 0 10-2.8 0z');

export const IconInfo = solid('M2 12a10 10 0 1020 0a10 10 0 10-20 0zM12 10.4a1.2 1.2 0 011.2 1.2v5a1.2 1.2 0 01-1.2 1.2a1.2 1.2 0 01-1.2-1.2v-5a1.2 1.2 0 011.2-1.2zM10.6 7.3a1.4 1.4 0 102.8 0a1.4 1.4 0 10-2.8 0z');

export const IconPlay = solid('M6 4.7c0-1.4 1.5-2.2 2.6-1.5l12.2 7.3c1.1.7 1.1 2.3 0 3L8.6 20.8C7.5 21.5 6 20.7 6 19.3z');

export const IconStop = solid('M8 5h8a3 3 0 013 3v8a3 3 0 01-3 3h-8a3 3 0 01-3-3v-8a3 3 0 013-3z');

export const IconClock = solid('M2 12a10 10 0 1020 0a10 10 0 10-20 0zM10.85 6.6L10.85 13.06L15.02 15.49A1.15 1.15 0 0016.18 13.51L13.15 11.74L13.15 6.6A1.15 1.15 0 0010.85 6.6z');

export const IconTimer = solid(
  'M3.2 13.6a8.8 8.8 0 1017.6 0a8.8 8.8 0 10-17.6 0zM10.9 9.2L10.9 14.55L14.17 16.36A1.1 1.1 0 0015.23 14.44L13.1 13.25L13.1 9.2A1.1 1.1 0 0010.9 9.2z',
  'M9.6 1.4h4.8a1.2 1.2 0 011.2 1.2v0.1a1.2 1.2 0 01-1.2 1.2h-4.8a1.2 1.2 0 01-1.2-1.2v-0.1a1.2 1.2 0 011.2-1.2z'
);

export const IconLightbulb = solid(
  'M12 1.8a7.3 7.3 0 00-4.5 13.1c.9.7 1.4 1.4 1.4 2.3h6.2c0-.9.5-1.6 1.4-2.3A7.3 7.3 0 0012 1.8z',
  'M9.8 18.4h4.4a0.9 0.9 0 010.9 0.9v0.1a0.9 0.9 0 01-0.9 0.9h-4.4a0.9 0.9 0 01-0.9-0.9v-0.1a0.9 0.9 0 010.9-0.9z',
  'M10.8 21h2.4a0.8 0.8 0 010.8 0.8v0.1a0.8 0.8 0 01-0.8 0.8h-2.4a0.8 0.8 0 01-0.8-0.8v-0.1a0.8 0.8 0 010.8-0.8z'
);

export const IconCheckCircle = solid('M2 12a10 10 0 1020 0a10 10 0 10-20 0zM6.87 13.36L10.76 17.13L17.19 10A1.2 1.2 0 0015.41 8.4L10.64 13.67L8.53 11.64A1.2 1.2 0 006.87 13.36z');

export const IconBell = solid(
  'M12 2a6.7 6.7 0 00-6.7 6.7c0 3.4-1 5-2.1 6.3-.8.9-.2 2.4 1.1 2.4h15.4c1.3 0 1.9-1.5 1.1-2.4-1.1-1.3-2.1-2.9-2.1-6.3A6.7 6.7 0 0012 2z',
  'M8.9 19h6.2a3.1 3.1 0 01-6.2 0z'
);

export const IconMail = solid(
  'M2 9v7.5a3 3 0 003 3h14a3 3 0 003-3V9l-8.5 5.2a2.9 2.9 0 01-3 0z',
  'M2 7.2c.2-1.5 1.5-2.7 3-2.7h14c1.5 0 2.8 1.2 3 2.7l-9.4 5.7a1.2 1.2 0 01-1.2 0z'
);

export const IconMegaphone = solid(
  'M3.6 8.7L20 3.5a1.55 1.55 0 012 1.5v12a1.55 1.55 0 01-2 1.5L3.6 13.3A2.2 2.2 0 012 11.2v-.4a2.2 2.2 0 011.6-2.1z',
  'M6.1 16l6.6 2.1a3.5 3.5 0 01-6.6-2.1z'
);

export const IconFileText = solid(
  'M7 2h6.3v4.7a2 2 0 002 2H20V19a3 3 0 01-3 3H7a3 3 0 01-3-3V5a3 3 0 013-3zM8.5 11.8h7a1.1 1.1 0 011.1 1.1a1.1 1.1 0 01-1.1 1.1h-7a1.1 1.1 0 01-1.1-1.1a1.1 1.1 0 011.1-1.1zM8.5 16h3.8a1.1 1.1 0 011.1 1.1a1.1 1.1 0 01-1.1 1.1h-3.8a1.1 1.1 0 01-1.1-1.1a1.1 1.1 0 011.1-1.1z',
  'M15.2 2.4l4.5 4.5h-4.2a.3.3 0 01-.3-.3z'
);

export const IconEye = solid('M12 4.5c-6.1 0-9.5 4.8-10.5 6.6a1.85 1.85 0 000 1.8c1 1.8 4.4 6.6 10.5 6.6s9.5-4.8 10.5-6.6a1.85 1.85 0 000-1.8c-1-1.8-4.4-6.6-10.5-6.6zM7.5 12a4.5 4.5 0 109 0a4.5 4.5 0 10-9 0zM9.6 12a2.4 2.4 0 104.8 0a2.4 2.4 0 10-4.8 0z');

export const IconTrash = solid(
  'M8.2 4.2V4a2.2 2.2 0 012.2-2.2h3.2A2.2 2.2 0 0115.8 4v.2h3.5a1.4 1.4 0 010 2.8H4.7a1.4 1.4 0 010-2.8zM10.3 4.2h3.4V4a.3.3 0 00-.3-.3h-2.8a.3.3 0 00-.3.3z',
  'M5 8.8h14l-.9 10.7a3 3 0 01-3 2.7H8.9a3 3 0 01-3-2.7zM9.7 11.7h0.1a1 1 0 011 1v5.2a1 1 0 01-1 1h-0.1a1 1 0 01-1-1v-5.2a1 1 0 011-1zM14.2 11.7h0.1a1 1 0 011 1v5.2a1 1 0 01-1 1h-0.1a1 1 0 01-1-1v-5.2a1 1 0 011-1z'
);

export const IconPencil = solid(
  'M4 14.9l9.8-9.8 5.1 5.1L9.1 20l-5.4 1.4a.9.9 0 01-1.1-1.1z',
  'M15.2 3.7l1-1a2.6 2.6 0 013.7 0l1.4 1.4a2.6 2.6 0 010 3.7l-1 1z'
);

export const IconImage = solid('M5.2 3.5h13.6a3 3 0 013 3v11a3 3 0 01-3 3h-13.6a3 3 0 01-3-3v-11a3 3 0 013-3zM6 8.9a2 2 0 104 0a2 2 0 10-4 0zM5 17.6l4.5-5.2 3.2 3.5 2.7-2.9 3.7 4.6z');

export const IconCamera = solid('M9.3 3.5h5.4c.9 0 1.7.4 2.2 1.2l.9 1.4H19a3 3 0 013 3v8.4a3 3 0 01-3 3H5a3 3 0 01-3-3V9.1a3 3 0 013-3h1.2l.9-1.4c.5-.8 1.3-1.2 2.2-1.2zM7.6 13a4.4 4.4 0 108.8 0a4.4 4.4 0 10-8.8 0zM9.7 13a2.3 2.3 0 104.6 0a2.3 2.3 0 10-4.6 0z');

export const IconVideo = solid(
  'M4.8 5.2h8.4a3 3 0 013 3v7.6a3 3 0 01-3 3h-8.4a3 3 0 01-3-3v-7.6a3 3 0 013-3z',
  'M17.7 10.5l3-2.2c.7-.5 1.6 0 1.6.8v5.8c0 .8-.9 1.3-1.6.8l-3-2.2z'
);

export const IconMoon = solid('M10.2 2.9a.9.9 0 00-1.1-1.1 10.3 10.3 0 1013.1 13.1.9.9 0 00-1.1-1.1A8.8 8.8 0 0110.2 2.9z');

export const IconCopy = solid(
  'M11 8h8a3 3 0 013 3v8a3 3 0 01-3 3h-8a3 3 0 01-3-3v-8a3 3 0 013-3z',
  'M5 2h8.2a3 3 0 013 3v1H9a3 3 0 00-3 3v7.2H5a3 3 0 01-3-3V5a3 3 0 013-3z'
);

export const IconInbox = solid(
  'M5.9 3.5h12.2c1 0 2 .6 2.3 1.6l2 5.2h-5.5c-.6 0-1.1.3-1.4.8l-.8 1.5H9.3l-.8-1.5c-.3-.5-.8-.8-1.4-.8H1.6l2-5.2c.3-1 1.3-1.6 2.3-1.6z',
  'M1.5 12.4h5.2l.8 1.5c.3.5.8.8 1.4.8h6.2c.6 0 1.1-.3 1.4-.8l.8-1.5h5.2v5.1a3 3 0 01-3 3h-15a3 3 0 01-3-3z'
);

export const IconSmiley = solid('M2 12a10 10 0 1020 0a10 10 0 10-20 0zM7.2 9.6a1.4 1.4 0 102.8 0a1.4 1.4 0 10-2.8 0zM14 9.6a1.4 1.4 0 102.8 0a1.4 1.4 0 10-2.8 0zM7.6 13.4h8.8a4.45 4.45 0 01-8.8 0z');

export const IconTarget = solid('M1.8 12a10.2 10.2 0 1020.4 0a10.2 10.2 0 10-20.4 0zM4.7 12a7.3 7.3 0 1014.6 0a7.3 7.3 0 10-14.6 0zM7.4 12a4.6 4.6 0 109.2 0a4.6 4.6 0 10-9.2 0z');

export const IconShield = solid('M10.9 1.9a3 3 0 012.2 0l5.9 2.3a2.5 2.5 0 011.6 2.3v4.8c0 4.7-2.9 8.3-7.5 10.5a2.6 2.6 0 01-2.2 0c-4.6-2.2-7.5-5.8-7.5-10.5V6.5A2.5 2.5 0 015 4.2zM7.19 12.61L10.84 16.26L16.85 9.68A1.15 1.15 0 0015.15 8.12L10.76 12.94L8.81 10.99A1.15 1.15 0 007.19 12.61z');

/* ---------- Traits épais ---------- */
export const IconLogout = line('M14.5 3.5h2.5a3 3 0 013 3v11a3 3 0 01-3 3h-2.5M8.8 7.5L4.3 12l4.5 4.5M4.5 12h10.5');
export const IconLogin = line('M14.5 3.5h2.5a3 3 0 013 3v11a3 3 0 01-3 3h-2.5M10 7.5l4.5 4.5-4.5 4.5M14.3 12H4');
export const IconSearch = line('M4 10.8a6.8 6.8 0 1013.6 0 6.8 6.8 0 10-13.6 0zM20.5 20.5l-4.7-4.7', 2.8);
export const IconZoomIn = line('M4 10.8a6.8 6.8 0 1013.6 0 6.8 6.8 0 10-13.6 0zM20.5 20.5l-4.7-4.7M8.3 10.8h5M10.8 8.3v5', 2.4);
export const IconChevronDown = line('M6 9l6 6 6-6', 2.8);
export const IconChevronLeft = line('M15 6l-6 6 6 6', 2.8);
export const IconChevronRight = line('M9 6l6 6-6 6', 2.8);
export const IconExternalLink = line('M10.5 13.5L20 4M20 4h-6M20 4v6M18.5 14v3.5a3 3 0 01-3 3h-9a3 3 0 01-3-3v-9a3 3 0 013-3H10');
export const IconX = line('M6 6l12 12M18 6L6 18', 2.8);
export const IconArrowRight = line('M5 12h14M13 6l6 6-6 6', 2.8);
export const IconArrowLeft = line('M19 12H5M11 6l-6 6 6 6', 2.8);
export const IconArrowUp = line('M12 19V5M6 11l6-6 6 6', 2.8);
export const IconArrowDown = line('M12 5v14M6 13l6 6 6-6', 2.8);
export const IconTrendingUp = line('M3 17l6-6 4 4 8-8M21 12.5V7h-5.5', 2.8);
export const IconCheck = line('M4.5 12.5l4.5 4.5L20 6', 3);
export const IconRefresh = line('M3.5 12a8.5 8.5 0 0114.3-6.2L20.5 8.3M20.5 3.5v5h-5M20.5 12a8.5 8.5 0 01-14.3 6.2l-2.7-2.5M3.5 20.5v-5h5');
export const IconReply = line('M9.5 14.5L4.5 9.5l5-5M5 9.5h9.2a5.8 5.8 0 015.8 5.8v3.7');
export const IconForward = line('M14.5 7l5 5-5 5M19 12H9.5a5 5 0 00-5 5v1');
export const IconLink = line('M10 13.5a4.7 4.7 0 007.1.5l3-3a4.7 4.7 0 00-6.7-6.7l-1.6 1.6M14 10.5a4.7 4.7 0 00-7.1-.5l-3 3a4.7 4.7 0 006.7 6.7l1.6-1.6');
export const IconPanelOpen = line('M4 5h16v14H4zM9.5 5v14M13.5 9.5L16 12l-2.5 2.5', 2.2);
export const IconPanelClose = line('M4 5h16v14H4zM9.5 5v14M16 9.5L13.5 12l2.5 2.5', 2.2);
export const IconMenu = line('M4 6h16M4 12h16M4 18h16', 2.8);
export const IconFilter = line('M3 5.5h18M6.5 12h11M10 18.5h4', 2.8);
export const IconDownload = line('M12 3.5v11M7.5 10.3l4.5 4.5 4.5-4.5M4.5 20.5h15');
export const IconPlus = line('M12 5v14M5 12h14', 3);
export const IconRestore = line('M4 7.5v5.5h5.5M5 12.5a7.3 7.3 0 111.9 5.4');
export const IconPaperclip = line('M17 8l-7.5 7.5a2.5 2.5 0 003.5 3.5L21 11a4.5 4.5 0 00-6.5-6.5L6 13', 2.4);
export const IconBold = line('M7 5h6a3.5 3.5 0 010 7H7zM7 12h7a3.5 3.5 0 010 7H7z', 2.8);
export const IconItalic = line('M10 5h8M6 19h8M14 5l-4 14');
export const IconUnderline = line('M7 4v7a5 5 0 0010 0V4M5 20h14');
export const IconStrikethrough = line('M4 12h16M16.5 7.5a4 3.2 0 00-4-2.8c-2.6 0-4.4 1.2-4.4 3.2M7.5 16.5a4.3 3.2 0 004.5 2.8c2.7 0 4.5-1.2 4.5-3.3', 2.4);
export const IconUndo = line('M8.5 4.5L4 9l4.5 4.5M4.5 9H14a5.5 5.5 0 010 11h-3.5');
export const IconRedo = line('M15.5 4.5L20 9l-4.5 4.5M19.5 9H10a5.5 5.5 0 000 11h3.5');
export const IconEyedropper = line('M13 6.5l4.5 4.5M14.8 8.2l2.7-2.7a2.1 2.1 0 013 3l-2.7 2.7M13.8 7.8L5.5 16.1 4.5 20l3.9-1 8.3-8.3', 2.4);
export const IconAlignLeft = line('M4 6h16M4 10h10M4 14h16M4 18h10', 2.4);
export const IconAlignCenter = line('M4 6h16M7 10h10M4 14h16M7 18h10', 2.4);
export const IconAlignRight = line('M4 6h16M10 10h10M4 14h16M10 18h10', 2.4);

/* ---------- Pleines et traits ---------- */
const stroke = { stroke: 'currentColor', strokeLinecap: 'round', strokeLinejoin: 'round' };

export const IconLayers = (props) =>
  base(
    <>
      <path d="M10.8 2.5a2.6 2.6 0 012.4 0l8 4.2c1 .5 1 1.9 0 2.4l-8 4.2a2.6 2.6 0 01-2.4 0l-8-4.2c-1-.5-1-1.9 0-2.4z" fill="currentColor" />
      <path d="M3 14.6l7.7 4.5c.8.5 1.8.5 2.6 0l7.7-4.5" {...stroke} strokeWidth="2.6" />
    </>,
    props
  );

export const IconEyeOff = (props) =>
  base(
    <>
      <path d="M2.5 12S5.8 5.5 12 5.5 21.5 12 21.5 12 18.2 18.5 12 18.5 2.5 12 2.5 12z" {...stroke} strokeWidth="2.2" />
      <path d="M4 4l16 16" {...stroke} strokeWidth="2.6" />
    </>,
    props
  );

export const IconStar = (props) =>
  base(
    <path
      d="M12 3.2l2.6 5.27 5.82.85-4.21 4.1.99 5.79L12 16.9l-5.2 2.31.99-5.79-4.21-4.1 5.82-.85z"
      fill="currentColor"
      {...stroke}
      strokeWidth="2"
    />,
    props
  );

export const IconPin = (props) =>
  base(
    <>
      <path d="M12 17v5" {...stroke} strokeWidth="2.4" />
      <path
        d="M5 17h14v-1.76a2 2 0 00-1.11-1.79l-1.78-.9A2 2 0 0115 10.76V6h1a2 2 0 000-4H8a2 2 0 000 4h1v4.76a2 2 0 01-1.11 1.79l-1.78.9A2 2 0 005 15.24z"
        fill="currentColor"
      />
    </>,
    props
  );

export const IconLock = (props) =>
  base(
    <>
      <path d="M7 10h10a3 3 0 013 3v6a3 3 0 01-3 3h-10a3 3 0 01-3-3v-6a3 3 0 013-3zM12 13.7a1.2 1.2 0 011.2 1.2v2.2a1.2 1.2 0 01-1.2 1.2a1.2 1.2 0 01-1.2-1.2v-2.2a1.2 1.2 0 011.2-1.2z" fill="currentColor" fillRule="evenodd" />
      <path d="M7.8 10.5V7.2a4.2 4.2 0 018.4 0v3.3" {...stroke} strokeWidth="2.6" />
    </>,
    props
  );

export const IconSparkle = (props) =>
  base(
    <path
      d="M12 3l1.6 5.2a3 3 0 002.2 2.2L21 12l-5.2 1.6a3 3 0 00-2.2 2.2L12 21l-1.6-5.2a3 3 0 00-2.2-2.2L3 12l5.2-1.6a3 3 0 002.2-2.2z"
      fill="currentColor"
      {...stroke}
      strokeWidth="1.6"
    />,
    props
  );

export const IconSettings = (props) =>
  base(
    <path
      d="M12 3.3l1.5 2.4 2.8-.6.6 2.8 2.4 1.5-1 2.6 1 2.6-2.4 1.5-.6 2.8-2.8-.6L12 20.7l-1.5-2.4-2.8.6-.6-2.8-2.4-1.5 1-2.6-1-2.6 2.4-1.5.6-2.8 2.8.6zM8.4 12a3.6 3.6 0 107.2 0a3.6 3.6 0 10-7.2 0z"
      fill="currentColor"
      fillRule="evenodd"
      {...stroke}
      strokeWidth="1.4"
    />,
    props
  );

export const IconSun = (props) =>
  base(
    <>
      <circle cx="12" cy="12" r="5" fill="currentColor" />
      <path d="M12 2v1.6M12 20.4V22M4.9 4.9L6 6M18 18l1.1 1.1M2 12h1.6M20.4 12H22M4.9 19.1L6 18M18 6l1.1-1.1" {...stroke} strokeWidth="2.6" />
    </>,
    props
  );

export const IconMic = (props) =>
  base(
    <>
      <rect x="8" y="1.8" width="8" height="13" rx="4" fill="currentColor" />
      <path d="M4.8 11a7.2 7.2 0 0014.4 0M12 18.5v3M8.5 21.5h7" {...stroke} strokeWidth="2.4" />
    </>,
    props
  );

export const IconSave = (props) =>
  base(
    <path
      d="M5 2.5h10.6a3 3 0 012.1.9l2.9 2.9a3 3 0 01.9 2.1V19a2.5 2.5 0 01-2.5 2.5H5A2.5 2.5 0 012.5 19V5A2.5 2.5 0 015 2.5zM8 5.4h5.6a1 1 0 011 1v2.2a1 1 0 01-1 1h-5.6a1 1 0 01-1-1v-2.2a1 1 0 011-1zM9.3 15.2a2.7 2.7 0 105.4 0a2.7 2.7 0 10-5.4 0z"
      fill="currentColor"
      fillRule="evenodd"
    />,
    props
  );

export const IconListUl = (props) =>
  base(
    <>
      <path d="M9 6h12M9 12h12M9 18h12" {...stroke} strokeWidth="2.6" />
      {[6, 12, 18].map((y) => (
        <circle key={y} cx="3.6" cy={y} r="1.8" fill="currentColor" />
      ))}
    </>,
    props
  );

export const IconListOl = (props) =>
  base(
    <>
      <path d="M10.5 6h10.5M10.5 12h10.5M10.5 18h10.5" {...stroke} strokeWidth="2.6" />
      <path d="M3.6 5.5L5 4.5v5M3 9.5h4M3.2 15.2c.6-.8 3-.8 3 .8 0 1.3-1.7 2-3 3.5h3.4" {...stroke} strokeWidth="1.8" />
    </>,
    props
  );

export const IconDots = (props) =>
  base(
    <>
      {[5, 12, 19].map((y) => (
        <circle key={y} cx="12" cy={y} r="2.1" fill="currentColor" />
      ))}
    </>,
    props
  );

export const IconGrip = (props) =>
  base(
    <>
      {[6, 12, 18].map((y) => (
        <g key={y}>
          <circle cx="9" cy={y} r="1.7" fill="currentColor" />
          <circle cx="15" cy={y} r="1.7" fill="currentColor" />
        </g>
      ))}
    </>,
    props
  );
