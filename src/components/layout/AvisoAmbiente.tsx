// Distingue QAS de producción a simple vista. En producción VITE_AMBIENTE va vacío.
export function AvisoAmbiente() {
  if (import.meta.env.VITE_AMBIENTE !== 'qas') return null
  return (
    <div
      role="status"
      className="pointer-events-none fixed left-1/2 top-[env(safe-area-inset-top)] z-[100] -translate-x-1/2 whitespace-nowrap rounded-b-md bg-amber-400 px-3 py-0.5 text-xs font-bold text-black shadow"
    >
      QAS: datos de prueba
    </div>
  )
}
