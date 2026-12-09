import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import type { Language } from '../domain/types'
import { enSingular } from './enSingular'
import { id as idDict } from './id'

// Source strings are English and double as keys; Indonesian comes from the
// dictionary. A missing translation falls back to English (NFR-040).
export type Params = Record<string, string | number>
export type T = (key: string, params?: Params) => string

const LANG_KEY = 'ewpo.lang'

function interpolate(text: string, params?: Params): string {
  if (!params) return text
  return text.replace(/\{(\w+)\}/g, (_, k: string) => (params[k] === undefined ? `{${k}}` : String(params[k])))
}

export function translate(lang: Language, key: string, params?: Params): string {
  const singular = params?.count === 1 ? enSingular[key] : undefined
  const text = lang === 'id' ? (idDict[key] ?? key) : (singular ?? key)
  return interpolate(text, params)
}

interface LangState {
  lang: Language
  setLang: (l: Language) => void
  t: T
}

const LangContext = createContext<LangState | null>(null)

function initialLang(): Language {
  const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(LANG_KEY) : null
  return saved === 'en' || saved === 'id' ? saved : 'id'
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Language>(initialLang)
  const setLang = useCallback((l: Language) => {
    localStorage.setItem(LANG_KEY, l)
    document.documentElement.lang = l
    setLangState(l)
  }, [])
  const t = useCallback<T>((key, params) => translate(lang, key, params), [lang])
  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t])
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>
}

export function useLang(): LangState {
  const ctx = useContext(LangContext)
  if (!ctx) throw new Error('LanguageProvider missing')
  return ctx
}

export function useT(): T {
  return useLang().t
}
