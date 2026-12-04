// ES-135 / ES-174: textos de «Mis datos» (ES con tuteo / EN). Sin promesas de plazo: el servidor declara que los plazos de borrado no están verificados.
export const dataCopy = {
  es: {
    title: 'Mis datos',
    menu: 'Mis datos',
    intro: 'Aquí puedes llevarte una copia de tus datos o pedir que cerremos tu cuenta.',
    exportTitle: 'Descargar mis datos',
    exportBody: 'Un archivo JSON con lo que guardamos de ti. Prepara el archivo y luego descárgalo; queda disponible unos minutos.',
    prepare: 'Preparar mi archivo',
    preparing: 'Preparando…',
    sections: 'Qué incluye: {list}',
    noSections: 'El archivo no trae secciones con datos.',
    validUntil: 'Disponible hasta las {time}.',
    download: 'Descargar archivo',
    downloading: 'Descargando…',
    downloaded: 'Archivo descargado.',
    expiredNote: 'El archivo venció. Prepáralo de nuevo.',
    prepareAgain: 'Preparar de nuevo',
    retry: 'Reintentar',
    deleteTitle: 'Eliminar mi cuenta',
    deleteBody: 'Se cierra tu cuenta y se borran tus datos. No se puede deshacer. Si quieres conservar algo, descárgalo antes.',
    deleteStart: 'Quiero eliminar mi cuenta',
    dialogTitle: '¿Eliminar tu cuenta?',
    consequences: ['Cerramos tu sesión y tu cuenta queda en proceso de eliminación.', 'Se borran tus datos en Elevation, incluidos los que se usan para generar respuestas con IA. Lo que ya se envió al proveedor de IA se rige por los plazos de ese proveedor, que aún no podemos confirmar.', 'No se puede deshacer. Si quieres conservar algo, descárgalo antes.', 'Todavía no podemos indicarte una fecha para completar el borrado.'],
    typeLabel: 'Escribe {word} para confirmar',
    confirmWord: 'ELIMINAR',
    deleteConfirm: 'Eliminar mi cuenta',
    deleting: 'Eliminando…',
    deleteCancel: 'Cancelar',
    deleteDone: 'Recibimos tu solicitud. Cerramos tu sesión y tu cuenta queda en proceso de eliminación. Todavía no podemos indicarte una fecha para completar el borrado.',
    backHome: 'Volver al inicio',
    unavailable: 'Esta función aún no está disponible.',
    rate: 'Demasiadas solicitudes. Espera un minuto e inténtalo de nuevo.',
    expired: 'La vista previa venció. Prepárala de nuevo.',
    concurrent: 'Tu cuenta cambió mientras procesábamos la solicitud. Inténtalo de nuevo.',
    review: 'Tu cuenta requiere una revisión antes de exportar.',
    pending: 'Tu cuenta ya tiene una solicitud de eliminación.',
    session: 'Tu sesión venció. Inicia sesión para continuar.',
    login: 'Iniciar sesión',
    error: 'No pudimos completar la operación. Inténtalo de nuevo.',
  },
  en: {
    title: 'My data',
    menu: 'My data',
    intro: 'Here you can take a copy of your data or ask us to close your account.',
    exportTitle: 'Download my data',
    exportBody: 'A JSON file with what we keep about you. Prepare the file, then download it; it stays available for a few minutes.',
    prepare: 'Prepare my file',
    preparing: 'Preparing…',
    sections: 'What it includes: {list}',
    noSections: 'The file has no sections with data.',
    validUntil: 'Available until {time}.',
    download: 'Download file',
    downloading: 'Downloading…',
    downloaded: 'File downloaded.',
    expiredNote: 'The file expired. Prepare it again.',
    prepareAgain: 'Prepare again',
    retry: 'Try again',
    deleteTitle: 'Delete my account',
    deleteBody: 'Your account is closed and your data is deleted. This cannot be undone. If you want to keep something, download it first.',
    deleteStart: 'I want to delete my account',
    dialogTitle: 'Delete your account?',
    consequences: ['We sign you out and your account is being deleted.', 'Your data in Elevation is deleted, including what is used to generate AI replies. What was already sent to the AI provider follows that provider’s own timelines, which we cannot confirm yet.', 'This cannot be undone. If you want to keep something, download it first.', 'We cannot give you a date for completing the deletion yet.'],
    typeLabel: 'Type {word} to confirm',
    confirmWord: 'DELETE',
    deleteConfirm: 'Delete my account',
    deleting: 'Deleting…',
    deleteCancel: 'Cancel',
    deleteDone: 'We received your request. We signed you out and your account is being deleted. We cannot give you a date for completing the deletion yet.',
    backHome: 'Back to home',
    unavailable: 'This feature is not available yet.',
    rate: 'Too many requests. Wait a minute and try again.',
    expired: 'The preview expired. Prepare it again.',
    concurrent: 'Your account changed while we processed the request. Try again.',
    review: 'Your account needs a review before exporting.',
    pending: 'Your account already has a deletion request.',
    session: 'Your session expired. Sign in to continue.',
    login: 'Sign in',
    error: 'We could not complete the operation. Try again.',
  },
} as const
// Nombres legibles de las secciones del archivo; una clave desconocida se muestra tal cual, sin inventar una etiqueta.
export const sectionLabels = {
  es: { profile: 'Perfil', messages: 'Mensajes', chatTurns: 'Turnos del chat', diary: 'Diario', moods: 'Estados de ánimo', ratings: 'Valoraciones', recommendations: 'Recomendaciones', consents: 'Autorizaciones', consentHistory: 'Historial de autorizaciones', planRequests: 'Solicitudes de plan', aiUsage: 'Uso de IA', aiBudget: 'Presupuesto de IA', careerContext: 'Contexto profesional', bridgeTransfers: 'Transferencias de El Puente', evidence: 'Evidencias', evidenceVersions: 'Versiones de evidencias', professionalProfile: 'Perfil profesional', participantContext: 'Contexto personal', participantResumes: 'Hojas de vida', skillAssessments: 'Autoevaluaciones de competencias', skillCandidates: 'Competencias propuestas', aiJobs: 'Tareas de IA', routeConstraints: 'Restricciones de ruta', routeChoices: 'Rutas elegidas', routeReviewRequests: 'Solicitudes de revisión de ruta', invalidations: 'Marcas de revisión', careerReminders: 'Recordatorios', careerPlans: 'Planes', careerReviews: 'Revisiones', careerExperimentVersions: 'Versiones de experimentos', careerExperiments: 'Experimentos', passwordResets: 'Solicitudes de recuperación de contraseña', therapistOrdinals: 'Número de persona asignado por un profesional', reviewResponses: 'Respuestas a revisiones profesionales', reviewObjections: 'Objeciones a revisiones profesionales', professionalReviews: 'Revisiones profesionales recibidas', reviewShares: 'Autorizaciones a revisores', pilotFeedbacks: 'Opinión sobre el piloto', invitations: 'Invitación con la que creaste tu cuenta', reviewerInvitesRedeemed: 'Invitaciones de revisor canjeadas' },
  en: { profile: 'Profile', messages: 'Messages', chatTurns: 'Chat turns', diary: 'Journal', moods: 'Moods', ratings: 'Ratings', recommendations: 'Recommendations', consents: 'Consents', consentHistory: 'Consent history', planRequests: 'Plan requests', aiUsage: 'AI use', aiBudget: 'AI budget', careerContext: 'Career context', bridgeTransfers: 'Bridge transfers', evidence: 'Evidence', evidenceVersions: 'Evidence versions', professionalProfile: 'Professional profile', participantContext: 'Personal context', participantResumes: 'Resumes', skillAssessments: 'Skill self-assessments', skillCandidates: 'Suggested skills', aiJobs: 'AI tasks', routeConstraints: 'Route constraints', routeChoices: 'Chosen routes', routeReviewRequests: 'Route review requests', invalidations: 'Review marks', careerReminders: 'Reminders', careerPlans: 'Plans', careerReviews: 'Reviews', careerExperimentVersions: 'Experiment versions', careerExperiments: 'Experiments', passwordResets: 'Password reset requests', therapistOrdinals: 'Person number assigned by a professional', reviewResponses: 'Replies to professional reviews', reviewObjections: 'Objections to professional reviews', professionalReviews: 'Professional reviews received', reviewShares: 'Reviewer authorizations', pilotFeedbacks: 'Pilot feedback', invitations: 'Invitation you used to create your account', reviewerInvitesRedeemed: 'Reviewer invitations redeemed' },
} as const satisfies Record<'es' | 'en', Record<string, string>>
export const hiddenSections = ['schemaVersion', 'type', 'locale']
// ES-401: una clave que el servidor añada sin etiqueta NUNCA se muestra cruda: todas las desconocidas se agrupan en una sola «Otros datos (n)» (n = suma de sus conteos).
export const otherSections = { es: 'Otros datos', en: 'Other data' } as const
export function describeSections(sections: readonly { name: string; count: number | null }[], lang: 'es' | 'en'): string[] {
  const labels: Record<string, string> = sectionLabels[lang]
  const known = sections.filter(s => Object.hasOwn(labels, s.name)); const unknown = sections.filter(s => !Object.hasOwn(labels, s.name))
  const line = (name: string, count: number | null) => (count === null ? name : `${name} (${count})`)
  const lines = known.map(s => line(labels[s.name], s.count))
  if (unknown.length) lines.push(line(otherSections[lang], unknown.every(s => s.count === null) ? null : unknown.reduce((sum, s) => sum + (s.count ?? 0), 0)))
  return lines
}
