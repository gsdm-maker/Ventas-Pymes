/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/react" />

interface ImportMetaEnv {
  readonly VITE_PG_URL: string
  readonly VITE_PG_KEY: string
  readonly VITE_WHATSAPP_VENTAS?: string
  readonly VITE_TURNSTILE_SITE_KEY?: string
  readonly VITE_AMBIENTE?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
