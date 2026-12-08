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

/**
 * @param {object} opts
 * @param {string} opts.title        e.g. "Booking History"
 * @param {string[]} opts.details    lines under the title (filters, scope)
 * @param {{key: string, label: string, width?: number}[]} opts.columns
 * @param {object[]} opts.rows
 * @param {string} opts.fileName     without extension
 */
export async function downloadTablePdf({ title, details = [], columns, rows, fileName, previewWindow = null }) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' })
  const pageWidth = doc.internal.pageSize.getWidth()

  doc.setFillColor(35, 64, 96)
  doc.rect(0, 0, pageWidth, 52, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.text(COLLEGE.toUpperCase(), 24, 22)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.text('Auditorium Booking System', 24, 38)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.text(title.toUpperCase(), pageWidth - 24, 22, { align: 'right' })
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.5)
  doc.text(`Generated ${new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}`, pageWidth - 24, 38, { align: 'right' })

  doc.setTextColor(51, 65, 85)
  doc.setFontSize(9)
  let y = 72
  details.forEach((line) => {
    doc.text(line, 24, y)
    y += 13
  })

  autoTable(doc, {
    startY: y + 4,
    head: [columns.map((c) => c.label)],
    body: rows.length ? rows.map((r) => columns.map((c) => cellText(r[c.key]))) : [[{ content: 'No records for these filters.', colSpan: columns.length }]],
    styles: { fontSize: 7.5, cellPadding: 4, overflow: 'linebreak', textColor: [30, 41, 59] },
    headStyles: { fillColor: [35, 64, 96], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [247, 249, 251] },
    margin: { left: 24, right: 24 },
    didDrawPage: () => {
      const pageHeight = doc.internal.pageSize.getHeight()
      doc.setFontSize(8)
      doc.setTextColor(100, 116, 139)
      doc.text(`Page ${doc.getNumberOfPages()}`, pageWidth - 24, pageHeight - 14, { align: 'right' })
      doc.text(COLLEGE, 24, pageHeight - 14)
    },
  })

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

export async function downloadTableXlsx({ title, details = [], columns, rows, fileName, sheetName = 'Report' }) {
  const { zipSync, strToU8 } = await import('fflate')
  const lines = []
  let r = 1
  const pushRow = (cells) => {
    lines.push(`<row r="${r}">${cells.join('')}</row>`)
    r += 1
  }
  pushRow([cellXml(`A${r}`, `${COLLEGE} — ${title}`, 1)])
  details.forEach((d) => pushRow([cellXml(`A${r}`, d)]))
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
