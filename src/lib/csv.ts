/**
 * CSV para Excel en español: separador «;» (la coma es el decimal en Chile) y BOM UTF-8 para
 * que Excel lea bien las tildes y la ñ. Los números van sin separador de miles.
 */
export type FilaCsv = Record<string, string | number | boolean | null | undefined>

const SEPARADOR = ';'

function celda(v: FilaCsv[string]): string {
  if (v === null || v === undefined) return ''
  let s = String(v)
  // Evita que Excel ejecute una fórmula escrita en un dato (inyección CSV)
  if (/^[=+\-@\t\r]/.test(s) && typeof v !== 'number') s = `'${s}`
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** Convierte filas en texto CSV. Las columnas salen del orden de la primera fila. */
export function aCsv(filas: FilaCsv[]): string {
  if (filas.length === 0) return ''
  const columnas = Object.keys(filas[0])
  const lineas = [columnas.map(celda).join(SEPARADOR)]
  for (const f of filas) lineas.push(columnas.map((c) => celda(f[c])).join(SEPARADOR))
  return lineas.join('\r\n')
}

/** Descarga un texto CSV como archivo. */
export function descargarCsv(nombre: string, contenido: string) {
  const blob = new Blob(['﻿' + contenido], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nombre.endsWith('.csv') ? nombre : `${nombre}.csv`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Nombre de archivo seguro: minúsculas, sin tildes ni espacios. */
export function nombreArchivo(texto: string): string {
  return (
    texto
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'empresa'
  )
}
