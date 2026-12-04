import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { getSlotTimes, formatDisplayDate, getUnifiedStatusMeta } from './bookingFormatters'

const getFormattedDateTime = () => {
  const now = new Date()
  return now.toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

const getStatusString = (req) => {
  const meta = getUnifiedStatusMeta(req.rawStatus || req.overallStatus || req.status)
  return meta.label.toUpperCase()
}

const getPeriodDisplay = (req) => {
  const slot = getSlotTimes(req.period, req.startTime, req.endTime)
  return `${slot.name} (${slot.start} - ${slot.end})`
}

/**
 * 1. Download Full Auditorium Event History Report PDF
 */
export const downloadEventHistoryPDF = (dataList = [], getTechStaffDisplay) => {
  // Use Landscape A4 for wide table layout
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'pt',
    format: 'a4',
  })

  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()

  // Header Banner Background (#234060 - Institutional Slate-Navy)
  doc.setFillColor(35, 64, 96)
  doc.rect(0, 0, pageWidth, 56, 'F')

  // Subtle Slate Accent Line (#CBD5E1)
  doc.setFillColor(203, 213, 225)
  doc.rect(0, 56, pageWidth, 3, 'F')

  // Top Left Header Text
  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(13)
  doc.text('PSNA COLLEGE OF ENGINEERING AND TECHNOLOGY', 20, 24)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9.5)
  doc.setTextColor(226, 232, 240)
  doc.text('PSNA Auditorium Booking System', 20, 42)

  // Top Right Header Text
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.setTextColor(255, 255, 255)
  doc.text('AUDITORIUM EVENT HISTORY REPORT', pageWidth - 20, 24, { align: 'right' })

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(203, 213, 225)
  doc.text(`Generated: ${getFormattedDateTime()}`, pageWidth - 20, 42, { align: 'right' })

  // Sub-header Summary Line
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.setTextColor(51, 65, 85)
  doc.text(`Filtered Records Displayed: ${dataList.length}`, 20, 72)

  // Table Columns Definition
  const tableColumns = [
    { header: 'Request ID', dataKey: 'id' },
    { header: 'Event Date', dataKey: 'date' },
    { header: 'Period / Session', dataKey: 'period' },
    { header: 'Event Name', dataKey: 'eventName' },
    { header: 'Department', dataKey: 'department' },
    { header: 'Auditorium', dataKey: 'auditorium' },
    { header: 'Booking Raised By', dataKey: 'hod' },
    { header: 'Booking Staff', dataKey: 'bookingStaff' },
    { header: 'Staff Phone', dataKey: 'staffPhone' },
    { header: 'Technical Staff', dataKey: 'techStaff' },
    { header: 'Status', dataKey: 'status' },
  ]

  // Table Rows Mapping
  const tableRows = dataList.map((req) => ({
    id: String(req.id || 'N/A'),
    date: String(formatDisplayDate(req.date) || 'N/A'),
    period: getPeriodDisplay(req),
    eventName: String(req.eventName || 'N/A'),
    department: String(req.department || 'N/A'),
    auditorium: String(req.auditoriumName || 'N/A'),
    hod: String(req.hodName || 'N/A'),
    bookingStaff: String(req.bookingStaffName || 'N/A'),
    staffPhone: String(req.bookingStaffPhone || req.hodPhone || 'N/A'),
    techStaff: String(getTechStaffDisplay ? getTechStaffDisplay(req) : 'Technical Duty Team'),
    status: getStatusString(req),
  }))

  // AutoTable Config
  autoTable(doc, {
    startY: 80,
    columns: tableColumns,
    body: tableRows,
    theme: 'grid',
    headStyles: {
      fillColor: [35, 64, 96],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
      halign: 'center',
      valign: 'middle',
    },
    bodyStyles: {
      fontSize: 7.5,
      textColor: [30, 41, 59],
      cellPadding: 4,
      valign: 'middle',
      overflow: 'linebreak',
    },
    columnStyles: {
      id: { fontStyle: 'bold', cellWidth: 50, halign: 'center' },
      date: { cellWidth: 55, halign: 'center' },
      period: { cellWidth: 55, halign: 'center' },
      eventName: { cellWidth: 110 },
      department: { cellWidth: 70 },
      auditorium: { cellWidth: 80 },
      hod: { cellWidth: 75 },
      bookingStaff: { cellWidth: 75 },
      staffPhone: { cellWidth: 65, halign: 'center' },
      techStaff: { cellWidth: 90 },
      status: { cellWidth: 60, fontStyle: 'bold', halign: 'center' },
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    didParseCell: (data) => {
      // Color code status column
      if (data.section === 'body' && data.column.dataKey === 'status') {
        const val = String(data.cell.raw).toUpperCase()
        if (val.includes('CONFIRM') || val.includes('APPROVED')) {
          data.cell.styles.textColor = [16, 185, 129] // Emerald green
        } else if (val.includes('PENDING')) {
          data.cell.styles.textColor = [217, 119, 6] // Amber
        } else if (val.includes('REJECT')) {
          data.cell.styles.textColor = [225, 29, 72] // Rose/Red
        } else if (val.includes('CANCEL')) {
          data.cell.styles.textColor = [100, 116, 139] // Slate
        }
      }
    },
    margin: { top: 56, bottom: 30, left: 20, right: 20 },
  })

  // Footers & Page Numbers
  const totalPages = doc.internal.getNumberOfPages()
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i)

    // Repeat Header Bar on subsequent pages
    if (i > 1) {
      doc.setFillColor(35, 64, 96)
      doc.rect(0, 0, pageWidth, 42, 'F')
      doc.setFillColor(203, 213, 225)
      doc.rect(0, 42, pageWidth, 2, 'F')

      doc.setTextColor(255, 255, 255)
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(10)
      doc.text('PSNA COLLEGE OF ENGINEERING AND TECHNOLOGY - AUDITORIUM EVENT HISTORY REPORT', 20, 25)

      doc.setFont('helvetica', 'normal')
      doc.setFontSize(8)
      doc.setTextColor(226, 232, 240)
      doc.text(`Generated: ${getFormattedDateTime()}`, pageWidth - 20, 25, { align: 'right' })
    }

    // Bottom Footer Line
    doc.setDrawColor(226, 232, 240)
    doc.line(20, pageHeight - 22, pageWidth - 20, pageHeight - 22)

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(100, 116, 139)
    doc.text('PSNA College of Engineering and Technology · Auditorium Management System', 20, pageHeight - 10)
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - 20, pageHeight - 10, { align: 'right' })
  }

  doc.save('Auditorium_Event_History_Report.pdf')
}

/**
 * 2. Download Individual Event PDF Report
 */
export const downloadSingleEventPDF = (req, getTechStaffDisplay) => {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
  })

  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const statusStr = getStatusString(req)

  // Header Banner Background (#234060 - Institutional Slate-Navy)
  doc.setFillColor(35, 64, 96)
  doc.rect(0, 0, pageWidth, 70, 'F')

  // Subtle Slate Accent Line
  doc.setFillColor(203, 213, 225)
  doc.rect(0, 70, pageWidth, 3, 'F')

  // Header Text
  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(13)
  doc.text('PSNA COLLEGE OF ENGINEERING AND TECHNOLOGY', 24, 28)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.setTextColor(226, 232, 240)
  doc.text('PSNA Auditorium Booking System', 24, 46)

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.setTextColor(255, 255, 255)
  doc.text('AUDITORIUM EVENT REPORT', pageWidth - 24, 28, { align: 'right' })

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(203, 213, 225)
  doc.text(`Generated: ${getFormattedDateTime()}`, pageWidth - 24, 46, { align: 'right' })

  // Request ID Header Badge Bar
  doc.setFillColor(241, 245, 249)
  doc.roundedRect(24, 88, pageWidth - 48, 38, 6, 6, 'F')
  doc.setDrawColor(203, 213, 225)
  doc.roundedRect(24, 88, pageWidth - 48, 38, 6, 6, 'S')

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.setTextColor(15, 23, 42)
  doc.text(`Booking Request ID: #${req.id || 'N/A'}`, 36, 111)

  // Status Chip inside Badge
  doc.setFontSize(9)
  if (statusStr.includes('CONFIRM') || statusStr.includes('APPROVED')) {
    doc.setFillColor(209, 250, 229)
    doc.setTextColor(6, 95, 70)
  } else if (statusStr.includes('PENDING')) {
    doc.setFillColor(254, 243, 199)
    doc.setTextColor(146, 64, 14)
  } else if (statusStr.includes('REJECT')) {
    doc.setFillColor(254, 226, 226)
    doc.setTextColor(153, 27, 27)
  } else {
    doc.setFillColor(241, 245, 249)
    doc.setTextColor(71, 85, 105)
  }

  const statusText = `STATUS: ${statusStr}`
  const statusWidth = doc.getTextWidth(statusText) + 16
  doc.roundedRect(pageWidth - 36 - statusWidth, 97, statusWidth, 20, 4, 4, 'F')
  doc.text(statusText, pageWidth - 36 - statusWidth / 2, 110, { align: 'center' })

  // Section 1: Event & Auditorium Details
  autoTable(doc, {
    startY: 140,
    head: [
      [
        {
          content: '1. EVENT & AUDITORIUM DETAILS',
          colSpan: 2,
          styles: { halign: 'left', fontStyle: 'bold', fillColor: [35, 64, 96], textColor: [255, 255, 255] },
        },
      ],
    ],
    body: [
      [{ content: 'Request ID / Booking ID', styles: { fontStyle: 'bold', cellWidth: 150, fillColor: [248, 250, 252] } }, String(req.id || 'N/A')],
      [{ content: 'Event Name', styles: { fontStyle: 'bold', cellWidth: 150, fillColor: [248, 250, 252] } }, String(req.eventName || 'N/A')],
      [{ content: 'Department', styles: { fontStyle: 'bold', cellWidth: 150, fillColor: [248, 250, 252] } }, String(req.department || 'N/A')],
      [{ content: 'Auditorium Name', styles: { fontStyle: 'bold', cellWidth: 150, fillColor: [248, 250, 252] } }, String(req.auditoriumName || 'N/A')],
      [{ content: 'Event Date', styles: { fontStyle: 'bold', cellWidth: 150, fillColor: [248, 250, 252] } }, String(formatDisplayDate(req.date) || 'N/A')],
      [{ content: 'Period / Session', styles: { fontStyle: 'bold', cellWidth: 150, fillColor: [248, 250, 252] } }, getPeriodDisplay(req)],
    ],
    theme: 'grid',
    styles: { fontSize: 9.5, cellPadding: 6.5, textColor: [30, 41, 59], overflow: 'linebreak' },
    margin: { left: 24, right: 24 },
  })

  // Section 2: Requester, Staff & Technical Allocation
  const prevFinalY = doc.lastAutoTable.finalY
  autoTable(doc, {
    startY: prevFinalY + 16,
    head: [
      [
        {
          content: '2. REQUESTER, STAFF & TECHNICAL ALLOCATION',
          colSpan: 2,
          styles: { halign: 'left', fontStyle: 'bold', fillColor: [35, 64, 96], textColor: [255, 255, 255] },
        },
      ],
    ],
    body: [
      [{ content: 'Booking Raised By', styles: { fontStyle: 'bold', cellWidth: 150, fillColor: [248, 250, 252] } }, String(req.hodName || 'N/A')],
      [{ content: 'Department Contact / Email', styles: { fontStyle: 'bold', cellWidth: 150, fillColor: [248, 250, 252] } }, String(req.hodPhone || req.requesterPhone || req.requesterEmail || 'N/A')],
      [{ content: 'Booking Staff Name', styles: { fontStyle: 'bold', cellWidth: 150, fillColor: [248, 250, 252] } }, String(req.bookingStaffName || 'N/A')],
      [{ content: 'Booking Staff Phone', styles: { fontStyle: 'bold', cellWidth: 150, fillColor: [248, 250, 252] } }, String(req.bookingStaffPhone || req.hodPhone || 'N/A')],
      [{ content: 'Technical Staff', styles: { fontStyle: 'bold', cellWidth: 150, fillColor: [248, 250, 252] } }, getTechStaffDisplay ? getTechStaffDisplay(req) : 'Technical Duty Team'],
      [{ content: 'Booking Status', styles: { fontStyle: 'bold', cellWidth: 150, fillColor: [248, 250, 252] } }, statusStr],
    ],
    theme: 'grid',
    styles: { fontSize: 9.5, cellPadding: 6.5, textColor: [30, 41, 59], overflow: 'linebreak' },
    margin: { left: 24, right: 24 },
  })

  // Optional Section 3: Extra Info (if present in req)
  const prevFinalY2 = doc.lastAutoTable.finalY
  const extraRows = [
    req.expectedAudience ? [{ content: 'Expected Audience', styles: { fontStyle: 'bold', cellWidth: 150, fillColor: [248, 250, 252] } }, String(req.expectedAudience)] : null,
    req.purpose ? [{ content: 'Event Purpose', styles: { fontStyle: 'bold', cellWidth: 150, fillColor: [248, 250, 252] } }, String(req.purpose)] : null,
    req.description ? [{ content: 'Description', styles: { fontStyle: 'bold', cellWidth: 150, fillColor: [248, 250, 252] } }, String(req.description)] : null,
    req.remarks ? [{ content: 'Remarks', styles: { fontStyle: 'bold', cellWidth: 150, fillColor: [248, 250, 252] } }, String(req.remarks)] : null,
  ].filter(Boolean)

  if (extraRows.length > 0) {
    autoTable(doc, {
      startY: prevFinalY2 + 16,
      head: [
        [
          {
            content: '3. ADDITIONAL NOTES & REMARKS',
            colSpan: 2,
            styles: { halign: 'left', fontStyle: 'bold', fillColor: [35, 64, 96], textColor: [255, 255, 255] },
          },
        ],
      ],
      body: extraRows,
      theme: 'grid',
      styles: { fontSize: 9.5, cellPadding: 6.5, textColor: [30, 41, 59], overflow: 'linebreak' },
      margin: { left: 24, right: 24 },
    })
  }

  // Footer & Page Numbers
  const totalPages = doc.internal.getNumberOfPages()
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i)
    doc.setDrawColor(226, 232, 240)
    doc.line(24, pageHeight - 30, pageWidth - 24, pageHeight - 30)

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(100, 116, 139)
    doc.text('PSNA College of Engineering and Technology • Official Event History Record', 24, pageHeight - 14)
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - 24, pageHeight - 14, { align: 'right' })
  }

  const filename = `Auditorium_Event_${req.id || 'Details'}_Report.pdf`
  doc.save(filename)
}
