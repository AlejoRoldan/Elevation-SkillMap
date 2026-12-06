// ES-444: textos de interfaz NUEVOS de las páginas legales con el estilo v7 (diseño aprobado el 6-dic-2026, ES-408/PR #481). El texto legal NO está aquí: sale de legalCopy.ts / de la base (ES-336).
// EN sin revisión nativa. Se registran en el catálogo (i18n/es.ts y en.ts) con el prefijo «legalui.».
export const legalUiCopy = {
  es: {
    toc: 'En esta página',
    pending: 'Pendientes en este texto',
    kindC: 'Por completar',
    kindV: 'Por verificar',
    kindL: 'Por revisar legal',
    countC: 'por completar',
    countV: 'por verificar',
    countL: 'por revisar legal',
    footerAria: 'Textos legales',
    footerPrivacy: 'Aviso de privacidad',
    footerTerms: 'Términos de uso',
    footerManifest: 'Manifiesto ético',
    dawnAlt: 'Paisaje antes del amanecer: aún no ha salido el sol.',
  },
  en: {
    toc: 'On this page',
    pending: 'Pending in this text',
    kindC: 'To complete',
    kindV: 'To verify',
    kindL: 'For legal review',
    countC: 'to complete',
    countV: 'to verify',
    countL: 'for legal review',
    footerAria: 'Legal texts',
    footerPrivacy: 'Privacy notice',
    footerTerms: 'Terms of use',
    footerManifest: 'Ethical manifesto',
    dawnAlt: 'Landscape before dawn: the sun has not risen yet.',
  },
} as const
export type LegalUiKey = keyof typeof legalUiCopy.es
