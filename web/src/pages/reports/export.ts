// FR-104: Excel export as SpreadsheetML 2003. Excel opens it natively and the
// numbers stay numeric whatever the reader's locale, which plain CSV cannot
// promise (Indonesian Excel expects ';' and ',' decimals).
export type Cell = string | { n: string | number; bold?: boolean } | { s: string; bold: true }

function esc(v: string): string {
  return v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function cell(c: Cell): string {
  if (typeof c === 'string') return `<Cell><Data ss:Type="String">${esc(c)}</Data></Cell>`
  if ('n' in c) return `<Cell ss:StyleID="${c.bold ? 'bn' : 'n'}"><Data ss:Type="Number">${Number(c.n)}</Data></Cell>`
  return `<Cell ss:StyleID="b"><Data ss:Type="String">${esc(c.s)}</Data></Cell>`
}

export function downloadExcel(fileName: string, sheet: string, rows: Cell[][]): void {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
<Styles>
<Style ss:ID="b"><Font ss:Bold="1"/></Style>
<Style ss:ID="n"><NumberFormat ss:Format="#,##0.00"/></Style>
<Style ss:ID="bn"><Font ss:Bold="1"/><NumberFormat ss:Format="#,##0.00"/></Style>
</Styles>
<Worksheet ss:Name="${esc(sheet.slice(0, 31))}"><Table>
${rows.map((r) => `<Row>${r.map(cell).join('')}</Row>`).join('\n')}
</Table></Worksheet></Workbook>`
  const blob = new Blob([xml], { type: 'application/vnd.ms-excel' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${fileName}.xls`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const b = (s: string): Cell => ({ s, bold: true })
export const n = (v: { toFixed: (d: number) => string } | string, bold = false): Cell => ({ n: typeof v === 'string' ? v : v.toFixed(2), bold })
