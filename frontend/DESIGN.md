# Auditoria Design System Specification

## Overview
A minimal, premium, modern, and clean college administration portal for auditorium booking and multi-tier institutional governance.
Featuring a professional forest-green and white aesthetic with soft light-grey backgrounds, generous whitespace, crisp thin borders, and refined administrative status accents.

---

## 1. Color Palette

### Primary & Canvas
- **Canvas / Background**: `#F5F7F6` (soft light grey, calming on administrative eyes)
- **Card Surface**: `#FFFFFF` (pristine white with 1px border `#E2E8F0`)
- **Primary Forest Green**: `#064E3B` (rich, authoritative institutional tone)
- **Deep Green Accent**: `#0B3D2E` (header active states, deep contrast)
- **Subtle Green Fill**: `#E8F3ED` (pill badges, active highlights, soft tints)
- **Text Charcoal**: `#26332D` (deep charcoal text for crisp readability)
- **Text Muted**: `#5A6B63` / `#64748B` (slate-500 for secondary metrics and timestamps)
- **Thin Border**: `#E2E8F0` / `#D4DFD9` (hairline dividers)

### Booking Status Accents
- **Confirmed & Booked**: Soft Forest Emerald (`bg-emerald-50 text-emerald-800 border-emerald-200`)
- **Principal & Dean Approved**: Subtle Forest (`bg-[#E8F3ED] text-[#064E3B] border-[#064E3B]/20`)
- **Pending Action**: Soft Warm Amber (`bg-amber-50 text-amber-800 border-amber-200`)
- **Rejected**: Soft Rose (`bg-rose-50 text-rose-800 border-rose-200`)
- **Cancelled**: Neutral Slate (`bg-slate-50 text-slate-700 border-slate-200`)

---

## 2. Typography
- **Primary Sans**: `Inter`, `-apple-system`, `BlinkMacSystemFont`, `Segoe UI`, `Roboto`, sans-serif
- **Headings & Display**: `Plus Jakarta Sans`, `Inter`, sans-serif
- **Weights**:
  - Regular (`400`) for body text, data descriptions
  - Medium (`500`) and Semi-Bold (`600`) for form labels, tabs, and table headers
  - Bold (`700`) for section titles, brand mark, and key figures

---

## 3. Split-Screen Login Layout
- **Left Panel**: Dark forest-green (`#064E3B` / `#0B3D2E`) background with college branding, institutional crest, system headline, feature bullet points, and subtle decorative architectural details.
- **Right Panel**: Clean white background with institutional sign-in form, role selector, field labels, show/hide password toggle, and forest-green submit button.

---

## 4. Multi-Step Booking Wizard
- 5-step guided wizard with step progress indicator:
  1. **Venue & Date Selection**
  2. **Time Slot & Session**
  3. **Event & Faculty Details**
  4. **Poster & Technical Requirements**
  5. **Review & Confirm Submission**
- Real-time slot availability indicators (Green: Available, Amber: Pending, Red: Booked).
