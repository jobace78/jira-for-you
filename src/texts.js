// Every text of the page, one block per language. To add a language, copy a block and translate it.

export const TEXTS = {
  en: {
    blockedBy: (keys) => `Blocked by ${list('en', keys)}`,
    columns: {
      doing: { name: 'In progress', tooltip: 'You have started them' },
      done: { name: 'Done', tooltip: 'Finished in the last 7 days' },
      review: { name: 'In review', tooltip: 'Somebody is reviewing them' },
      todo: { name: 'To do', tooltip: 'Not started yet' },
    },
    commented: (name) => `${name} commented`,
    deletedUser: 'Deleted user',
    hasCommits: 'Has commits',
    incomplete: 'Jira did not say which tasks have commits: that label is missing.',
    invalidCloudId: 'It does not look like a cloud ID. Copy all the text that the address shows.',
    language: 'en',
    leave: 'Delete the token from this browser',
    leaveDemo: 'Leave the demo',
    loading: 'Loading your tasks…',
    noAnswer: 'Jira is not responding. The page will try again in 5 minutes. If it is the first time, check the cloud ID.',
    noAnswerSince: (when) => `Jira is not responding. Last list loaded: ${when}.`,
    page: {
      cloudId: 'Cloud ID of your Jira',
      cloudIdCopy: 'Open this address with the name of your site and copy all the text it shows:',
      cloudIdHow: 'How do I get the cloud ID?',
      commented: 'has commented',
      createToken: 'Create it with these permissions:',
      demo: 'See a demo',
      email: 'Atlassian email',
      none: 'has not commented',
      privacy: 'Note: the token is kept in this browser and is only sent to Jira.',
      save: 'Save',
      token: 'Jira token',
      tokenDocs: 'Atlassian documentation',
      tokenHow: 'How do I get the token?',
    },
    rejected: 'Jira does not accept the token. Check the email, the permissions and whether it has expired.',
    search: 'Search',
    stale: 'No activity',
    staleTooltip: 'More than 30 days without changes',
    unanswered: 'No answer yet',
    unexpected: (detail) => `Jira answered, but the page did not understand it (${detail}).`,
    waitingFor: (names) => `Waiting for ${list('en', names)}`,
    waitingTime: 'Waiting time',
    yourTurn: 'Waiting for you',
    yours: 'yours',
  },
  es: {
    blockedBy: (keys) => `Bloqueada por ${list('es', keys)}`,
    columns: {
      doing: { name: 'En curso', tooltip: 'Ya las has empezado' },
      done: { name: 'Hecho', tooltip: 'Terminadas en los últimos 7 días' },
      review: { name: 'En revisión', tooltip: 'Alguien las está revisando' },
      todo: { name: 'Por hacer', tooltip: 'Todavía sin empezar' },
    },
    commented: (name) => `${name} ha comentado`,
    deletedUser: 'Usuario eliminado',
    hasCommits: 'Tiene commits',
    incomplete: 'Jira no ha dicho qué tareas tienen commits: falta esa etiqueta.',
    invalidCloudId: 'No parece un cloud ID. Copia todo el texto que muestra la dirección.',
    language: 'es',
    leave: 'Borrar el token de este navegador',
    leaveDemo: 'Salir de la demo',
    loading: 'Cargando tus tareas…',
    noAnswer: 'Jira no responde. Se volverá a intentar en 5 minutos. Si es la primera vez, revisa el cloud ID.',
    noAnswerSince: (when) => `Jira no responde. Última lista cargada: ${when}.`,
    page: {
      cloudId: 'Cloud ID de tu Jira',
      cloudIdCopy: 'Abre esta dirección con el nombre de tu sitio y copia todo el texto que muestra:',
      cloudIdHow: '¿Cómo consigo el cloud ID?',
      commented: 'ha comentado',
      createToken: 'Créalo con estos permisos:',
      demo: 'Ver una demo',
      email: 'Email de Atlassian',
      none: 'no ha comentado',
      privacy: 'Nota: el token se guarda en este navegador y solo se envía a Jira.',
      save: 'Guardar',
      token: 'Token de Jira',
      tokenDocs: 'Documentación de Atlassian',
      tokenHow: '¿Cómo consigo el token?',
    },
    rejected: 'Jira no acepta el token. Revisa el email, los permisos y si ha caducado.',
    search: 'Buscar',
    stale: 'Sin movimiento',
    staleTooltip: 'Más de 30 días sin cambios',
    unanswered: 'Sin respuesta',
    unexpected: (detail) => `Jira responde, pero la página no ha entendido la respuesta (${detail}).`,
    waitingFor: (names) => `Esperando a ${list('es', names)}`,
    waitingTime: 'Tiempo de espera',
    yourTurn: 'Pendiente de ti',
    yours: 'tuya',
  },
};

/** The texts of the first language of the browser that exists here, or the English ones. */
export function textsFor(languages) {
  const found = languages.map((language) => language.split('-')[0]).find((language) => Object.hasOwn(TEXTS, language));

  return TEXTS[found ?? 'en'];
}

function list(language, names) {
  return new Intl.ListFormat(language).format(names);
}
