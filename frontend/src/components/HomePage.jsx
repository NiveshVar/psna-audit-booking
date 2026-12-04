import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  MapPin,
  Users,
  Calendar,
  ArrowRight,
  Building2,
  ShieldCheck,
  UserCheck,
  ChevronRight,
  Settings,
} from 'lucide-react'
import Navbar from './Navbar'
import { mergeAuditoriumsWithHalls } from '../data/halls'
import { useBooking } from '../context/BookingContext'
import { Card } from './ui/card'

export default function HomePage() {
  const { currentUser, requests, auditoriumsList } = useBooking()

  const venues = useMemo(() => mergeAuditoriumsWithHalls(auditoriumsList), [auditoriumsList])
  const totalSeats = useMemo(
    () => venues.reduce((sum, hall) => sum + (Number(hall.seats) || 0), 0),
    [venues]
  )

  const myBookingsCount = currentUser
    ? requests.filter(
        (r) =>
          r.requesterEmail === currentUser?.email ||
          r.department === currentUser?.department
      ).length
    : 0

  return (
    <div className="min-h-screen bg-[#F7F9FB] text-[#0F172A]">
      <Navbar />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-8">
        {/* Hero Overview Banner */}
        <section
          className="wm-enter relative rounded-2xl sm:rounded-3xl overflow-hidden border border-[#234060]/15 shadow-sm bg-[#182D44] bg-cover bg-center"
          style={{
            backgroundImage: `url('/college-banner.jpg')`,
          }}
        >
          <div
            className="absolute inset-0 bg-[#182D44]/88 pointer-events-none"
            aria-hidden="true"
          />

          <div className="relative z-10 p-6 sm:p-9 lg:p-11 flex flex-col lg:flex-row lg:items-end justify-between gap-7 text-white">
            <div className="max-w-2xl space-y-4">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-white/12 text-slate-100 border border-white/20">
                <Building2 className="w-3.5 h-3.5 text-sky-200" />
                <span>PSNA College Of Engineering and Technology</span>
              </div>

              <div className="space-y-2">
                <h1 className="text-2xl sm:text-4xl lg:text-[40px] font-bold text-white tracking-tight leading-[1.14]">
                  Auditorium Reservations &amp; Institutional Clearances
                </h1>
                <p className="text-sm sm:text-[15px] text-slate-200/90 leading-relaxed max-w-xl">
                  Reserve campus auditoriums, check live slot availability, and track approvals across department and administrative offices.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  to="/booking"
                  className="h-10.5 px-5 rounded-xl text-xs sm:text-sm font-semibold text-[#182D44] bg-white hover:bg-slate-100 shadow-sm active:scale-[0.98] transition-all inline-flex items-center justify-center gap-2"
                >
                  <span>Book an Auditorium</span>
                  <ArrowRight className="w-4 h-4 text-[#234060]" />
                </Link>
                <Link
                  to="/profile"
                  className="h-10.5 px-5 rounded-xl text-xs sm:text-sm font-semibold text-white border border-white/25 bg-white/10 hover:bg-white/20 active:scale-[0.98] transition-all inline-flex items-center justify-center gap-2"
                >
                  <Calendar className="w-4 h-4 text-sky-200" />
                  <span>My Requests ({myBookingsCount})</span>
                </Link>
                {currentUser?.role === 'HOD' && (
                  <Link
                    to="/profile?tab=settings"
                    className="h-10.5 px-5 rounded-xl text-xs sm:text-sm font-semibold text-white border border-white/25 bg-white/10 hover:bg-white/20 active:scale-[0.98] transition-all inline-flex items-center justify-center gap-2"
                  >
                    <Settings className="w-4 h-4 text-sky-200" />
                    <span>Account Settings</span>
                  </Link>
                )}
              </div>
            </div>

            {/* Live Venue Telemetry Strip */}
            <div className="grid grid-cols-3 lg:grid-cols-1 gap-2.5 sm:gap-3 lg:w-56 shrink-0">
              <div className="rounded-xl bg-white/10 border border-white/15 px-3.5 py-2.5">
                <p className="text-lg sm:text-xl font-bold text-white tabular-nums leading-none">
                  {venues.length}
                </p>
                <p className="mt-1 text-[10px] font-semibold text-slate-200 uppercase tracking-wider">
                  Active Auditoriums
                </p>
              </div>
              <div className="rounded-xl bg-white/10 border border-white/15 px-3.5 py-2.5">
                <p className="text-lg sm:text-xl font-bold text-white tabular-nums leading-none">
                  {totalSeats.toLocaleString()}
                </p>
                <p className="mt-1 text-[10px] font-semibold text-slate-200 uppercase tracking-wider">
                  Total Seating
                </p>
              </div>
              <div className="rounded-xl bg-white/10 border border-white/15 px-3.5 py-2.5">
                <p className="text-lg sm:text-xl font-bold text-white tabular-nums leading-none">
                  4-Stage
                </p>
                <p className="mt-1 text-[10px] font-semibold text-slate-200 uppercase tracking-wider">
                  Sanction Workflow
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Governance Clearance Sequence Strip */}
        <section className="wm-enter bg-white rounded-2xl border border-[#E2E8F0] p-5 sm:p-6 shadow-2xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4.5 h-4.5 text-[#234060]" />
              <h2 className="text-sm sm:text-base font-bold text-[#0F172A]">
                Booking Approval Workflow
              </h2>
            </div>
            <span className="text-xs text-[#475569] font-medium">
              HOD → Principal → Dean → Hall Admin
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { step: '01', role: 'Department HOD', detail: 'Submits event date, slot & event details' },
              { step: '02', role: 'Principal Office', detail: 'Reviews & grants executive institutional sanction' },
              { step: '03', role: 'Dean Academics', detail: 'Verifies academic schedule & recommends hall' },
              { step: '04', role: 'Hall Admin', detail: 'Assigns technicians & confirms booking' },
            ].map((item, idx, arr) => (
              <div
                key={item.step}
                className="relative rounded-xl border border-[#EDF2F7] bg-[#F8FAFC] p-3.5 flex items-start gap-3"
              >
                <span className="w-7 h-7 rounded-lg bg-[#EEF3F8] border border-[#234060]/15 text-[#234060] text-xs font-bold flex items-center justify-center shrink-0 tabular-nums">
                  {item.step}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <p className="text-xs font-bold text-[#0F172A]">{item.role}</p>
                    {idx < arr.length - 1 && (
                      <ChevronRight className="w-3.5 h-3.5 text-[#94A3B8] hidden lg:block shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] text-[#475569] mt-0.5 leading-snug">{item.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Auditoriums Showcase Grid */}
        <section className="space-y-5">
          <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-2 border-b border-[#E2E8F0] pb-4">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#234060]">
                Campus Venues
              </span>
              <h2 className="text-xl sm:text-2xl font-bold text-[#0F172A] tracking-tight mt-0.5">
                Available Auditoriums
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-[#475569]">
              Select a hall to view live availability dates, capacities, and session timings.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {venues.map((hall) => (
              <Card
                key={hall.id}
                interactive
                className="group flex flex-col overflow-hidden"
              >
                {/* Venue Image */}
                <div className="relative h-44 sm:h-48 overflow-hidden bg-[#F1F5F9]">
                  <img
                    src={hall.image}
                    alt={hall.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  <div className="absolute top-3 right-3 bg-white/95 px-2.5 py-1 rounded-full text-[11px] font-bold text-[#0F172A] border border-[#E2E8F0] shadow-xs flex items-center gap-1.5 tabular-nums">
                    <Users className="w-3.5 h-3.5 text-[#234060]" />
                    <span>{hall.seats} seats</span>
                  </div>
                </div>

                {/* Card Content */}
                <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                  <div>
                    <h3 className="text-base sm:text-lg font-bold text-[#0F172A] group-hover:text-[#234060] transition-colors">
                      {hall.name}
                    </h3>
                    <p className="text-xs text-[#475569] mt-1 flex items-center gap-1.5 font-medium">
                      <MapPin className="w-3.5 h-3.5 text-[#234060] shrink-0" />
                      <span>{hall.location}</span>
                    </p>
                  </div>

                  {/* Facility Tags */}
                  <div className="flex flex-wrap gap-1.5">
                    {(hall.tags || []).map((tag) => (
                      <span
                        key={tag}
                        className="px-2.5 py-0.5 rounded-md text-[11px] font-medium text-[#1E293B] border border-[#E2E8F0] bg-[#F8FAFC]"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>

                  {hall.controller && (
                    <div className="rounded-xl bg-[#F8FAFC] border border-[#EDF2F7] px-3 py-2 flex items-center justify-between text-[11px]">
                      <span className="text-[#475569] font-medium flex items-center gap-1.5">
                        <UserCheck className="w-3.5 h-3.5 text-[#234060]" />
                        Hall In-Charge
                      </span>
                      <span className="font-semibold text-[#0F172A] truncate max-w-[160px]">
                        {hall.controller.name}
                      </span>
                    </div>
                  )}

                  <div className="pt-3 border-t border-[#EDF2F7] flex items-center justify-end">
                    <Link
                      to={`/booking?hall=${encodeURIComponent(hall.id)}`}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-white bg-[#234060] hover:bg-[#182D44] px-4 py-2 rounded-xl shadow-2xs transition-all active:scale-95"
                    >
                      <span>Check Availability &amp; Book</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </section>
      </main>
    </div>
  )
}
