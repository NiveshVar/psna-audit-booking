// Table downloads as PDF (jsPDF + autoTable) and Excel (.xlsx built directly, zipped with fflate).
// Both libraries are loaded only when a download is requested.

const COLLEGE = 'PSNA College of Engineering and Technology'

function triggerDownload(blob, fileName) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

const cellText = (v) => (v === null || v === undefined ? '' : String(v))

let logoCache = null
// The PSNA logo as a data URL (loaded once), for the PDF header
async function loadLogo() {
  if (logoCache) return logoCache
  try {
    const res = await fetch('/psna-logo.png')
    if (!res.ok) return null
    const blob = await res.blob()
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result)
      reader.onerror = reject
      reader.readAsDataURL(blob)
    })
    const size = await new Promise((resolve) => {
      const img = new Image()
      img.onload = () => resolve({ w: img.naturalWidth || 1, h: img.naturalHeight || 1 })
      img.onerror = () => resolve({ w: 1, h: 1 })
      img.src = dataUrl
    })
    logoCache = { dataUrl, ...size }
    return logoCache
  } catch {
    return null
  }
}

const NAVY = [35, 64, 96]
const INK = [15, 23, 42]
const MUTED = [100, 116, 139]
const LINE = [226, 232, 240]

/**
 * Professional table report: logo header, filter summary, table, page footer.
 * @param {object} opts
 * @param {string} opts.title        e.g. "Booking History"
 * @param {[string, string][]} opts.filters  label/value pairs shown under the header
 * @param {{key: string, label: string, width?: number}[]} opts.columns
 * @param {object[]} opts.rows
 * @param {string} opts.fileName     without extension
 * @param {Window|null} opts.previewWindow  open the PDF in this tab instead of downloading
 */
export async function downloadTablePdf({ title, filters = [], columns, rows, fileName, previewWindow = null }) {
  const [{ jsPDF }, { default: autoTable }, logo] = await Promise.all([import('jspdf'), import('jspdf-autotable'), loadLogo()])
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' })
  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const M = 36 // page margin
  const generated = new Date().toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
  const totalPagesAlias = '{total_pages}'

  const drawLogo = (x, y, h) => {
    if (!logo) return 0
    const w = (logo.w / logo.h) * h
    // Same alias on every page so the image is embedded in the file only once
    doc.addImage(logo.dataUrl, 'PNG', x, y, w, h, 'psna-logo', 'FAST')
    return w
  }

  // ---- First-page header
  const logoW = drawLogo(M, 26, 48)
  const textX = M + (logoW ? logoW + 12 : 0)
  doc.setTextColor(...INK)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(14)
  doc.text(COLLEGE, textX, 46)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9.5)
  doc.setTextColor(...MUTED)
  doc.text('Auditorium Booking System', textX, 62)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(15)
  doc.setTextColor(...NAVY)
  doc.text(title, pageWidth - M, 46, { align: 'right' })
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.5)
  doc.setTextColor(...MUTED)
  doc.text(`Generated on ${generated}`, pageWidth - M, 62, { align: 'right' })
  doc.setDrawColor(...NAVY)
  doc.setLineWidth(1.5)
  doc.line(M, 86, pageWidth - M, 86)

  // ---- Filter summary (label / value pairs in a light box)
  let y = 100
  const pairs = [...filters, ['Records', String(rows.length)]].filter(([, v]) => v !== undefined && v !== null && v !== '')
  if (pairs.length) {
    const cols = Math.min(pairs.length, 5)
    const colW = (pageWidth - 2 * M - 24) / cols
    const rowsNeeded = Math.ceil(pairs.length / cols)
    const boxH = 16 + rowsNeeded * 30
    doc.setFillColor(247, 249, 251)
    doc.setDrawColor(...LINE)
    doc.setLineWidth(0.6)
    doc.roundedRect(M, y, pageWidth - 2 * M, boxH, 4, 4, 'FD')
    pairs.forEach(([label, value], i) => {
      const cx = M + 12 + (i % cols) * colW
      const cy = y + 20 + Math.floor(i / cols) * 30
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(7.5)
      doc.setTextColor(...MUTED)
      doc.text(String(label).toUpperCase(), cx, cy)
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(9.5)
      doc.setTextColor(...INK)
      doc.text(doc.splitTextToSize(String(value), colW - 10)[0], cx, cy + 13)
    })
    y += boxH + 16
  }

  // ---- Table
  autoTable(doc, {
    startY: y,
    head: [columns.map((c) => c.label)],
    body: rows.length
      ? rows.map((r) => columns.map((c) => cellText(r[c.key]) || '—'))
      : [[{ content: 'No records for the selected filters.', colSpan: columns.length, styles: { halign: 'center', textColor: MUTED, fontStyle: 'italic' } }]],
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: 8.5, cellPadding: { top: 6, right: 6, bottom: 6, left: 6 }, overflow: 'linebreak', textColor: INK, lineColor: LINE, lineWidth: 0.5, valign: 'middle' },
    headStyles: { fillColor: NAVY, textColor: 255, fontStyle: 'bold', fontSize: 8.5, lineColor: NAVY },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: M, right: M, top: 64, bottom: 44 },
    didDrawPage: (data) => {
      // Compact header on continuation pages
      if (data.pageNumber > 1) {
        const w = drawLogo(M, 20, 26)
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(10)
        doc.setTextColor(...INK)
        doc.text(COLLEGE, M + (w ? w + 8 : 0), 37)
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(9)
        doc.setTextColor(...NAVY)
        doc.text(title, pageWidth - M, 37, { align: 'right' })
        doc.setDrawColor(...LINE)
        doc.setLineWidth(0.6)
        doc.line(M, 52, pageWidth - M, 52)
      }
      // Footer
      doc.setDrawColor(...LINE)
      doc.setLineWidth(0.6)
      doc.line(M, pageHeight - 32, pageWidth - M, pageHeight - 32)
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(8)
      doc.setTextColor(...MUTED)
      doc.text(`${COLLEGE} · Auditorium Booking System`, M, pageHeight - 18)
      doc.text(`Page ${data.pageNumber} of ${totalPagesAlias}`, pageWidth - M, pageHeight - 18, { align: 'right' })
    },
  })
  if (typeof doc.putTotalPages === 'function') doc.putTotalPages(totalPagesAlias)

  if (previewWindow) {
    // Preview: show the PDF in the tab opened by the click (opened synchronously so pop-up blockers allow it)
    previewWindow.location.href = doc.output('bloburl')
    return
  }
  doc.save(`${fileName}.pdf`)
}

// ---------- Excel (.xlsx) ----------

const xmlEscape = (s) =>
  cellText(s)
    // Strip control characters that are not allowed in XML
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

function columnLetter(index) {
  let n = index + 1
  let s = ''
  while (n > 0) {
    const m = (n - 1) % 26
    s = String.fromCharCode(65 + m) + s
    n = Math.floor((n - 1) / 26)
  }
  return s
}

function cellXml(ref, value, style = 0) {
  const s = style ? ` s="${style}"` : ''
  if (typeof value === 'number' && Number.isFinite(value)) return `<c r="${ref}"${s}><v>${value}</v></c>`
  const text = xmlEscape(value)
  if (!text) return `<c r="${ref}"${s}/>`
  return `<c r="${ref}" t="inlineStr"${s}><is><t xml:space="preserve">${text}</t></is></c>`
}

export async function downloadTableXlsx({ title, filters = [], columns, rows, fileName, sheetName = 'Report' }) {
  const { zipSync, strToU8 } = await import('fflate')
  const lines = []
  let r = 1
  const pushRow = (cells) => {
    lines.push(`<row r="${r}">${cells.join('')}</row>`)
    r += 1
  }
  pushRow([cellXml(`A${r}`, `${COLLEGE} — ${title}`, 1)])
  ;[...filters, ['Records', rows.length]].forEach(([label, value]) => pushRow([cellXml(`A${r}`, label), cellXml(`B${r}`, value)]))
  pushRow([])
  const headerRow = r
  pushRow(columns.map((c, i) => cellXml(`${columnLetter(i)}${r}`, c.label, 2)))
  rows.forEach((row) => pushRow(columns.map((c, i) => cellXml(`${columnLetter(i)}${r}`, row[c.key]))))

  const cols = columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width || 18}" customWidth="1"/>`).join('')
  const lastRef = `${columnLetter(columns.length - 1)}${Math.max(headerRow, r - 1)}`
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetViews><sheetView workbookViewId="0"><pane ySplit="${headerRow}" topLeftCell="A${headerRow + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols>${cols}</cols><sheetData>${lines.join('')}</sheetData>
<autoFilter ref="A${headerRow}:${lastRef}"/></worksheet>`

  const safeSheet = xmlEscape(sheetName).slice(0, 31) || 'Report'
  const files = {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`,
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="${safeSheet}" sheetId="1" r:id="rId1"/></sheets>

</workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,
    'xl/styles.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="13"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF234060"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs>
</styleSheet>`,
    'xl/worksheets/sheet1.xml': sheet,
  }

  const zipped = zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])))
  triggerDownload(new Blob([zipped], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${fileName}.xlsx`)
}
