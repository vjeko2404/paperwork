import enCommon from './en/common.json'
import enAuth from './en/auth.json'
import enInbox from './en/inbox.json'
import enArchive from './en/archive.json'
import enDocument from './en/document.json'
import enSettings from './en/settings.json'
import deCommon from './de/common.json'
import deAuth from './de/auth.json'
import deInbox from './de/inbox.json'
import deArchive from './de/archive.json'
import deDocument from './de/document.json'
import deSettings from './de/settings.json'
import hrCommon from './hr/common.json'
import hrAuth from './hr/auth.json'
import hrInbox from './hr/inbox.json'
import hrArchive from './hr/archive.json'
import hrDocument from './hr/document.json'
import hrSettings from './hr/settings.json'

export const NAMESPACES = ['common', 'auth', 'inbox', 'archive', 'document', 'settings'] as const

export const resources = {
  en: { common: enCommon, auth: enAuth, inbox: enInbox, archive: enArchive, document: enDocument, settings: enSettings },
  de: { common: deCommon, auth: deAuth, inbox: deInbox, archive: deArchive, document: deDocument, settings: deSettings },
  hr: { common: hrCommon, auth: hrAuth, inbox: hrInbox, archive: hrArchive, document: hrDocument, settings: hrSettings },
}
