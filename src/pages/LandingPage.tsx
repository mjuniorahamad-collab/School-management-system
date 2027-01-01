import { useEffect, useState } from "react"
import { Link, Navigate } from "react-router-dom"
import {
  ArrowRight,
  BarChart3,
  Banknote,
  CalendarCheck2,
  CheckCircle2,
  FileText,
  GraduationCap,
  Library,
  Maximize2,
  MessageSquare,
  Presentation,
  ShieldCheck,
  Users,
} from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { useAuth } from "@/auth/useAuth"
import { defaultLandingPath } from "@/auth/routing"
import { branding } from "@/config/branding"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"

interface Feature {
  icon: LucideIcon
  title: string
  description: string
}

const FEATURES: Feature[] = [
  {
    icon: GraduationCap,
    title: "Students & Admissions",
    description: "Enrol students, track admissions, sections and enrollment history in one place.",
  },
  {
    icon: CalendarCheck2,
    title: "Attendance",
    description: "Mark daily or per-period attendance and spot absences quickly.",
  },
  {
    icon: Banknote,
    title: "Fees & Receipts",
    description: "Fee structures, invoices, payments, receipts and concessions with a clear ledger.",
  },
  {
    icon: FileText,
    title: "Exams & Report Cards",
    description: "Exams, results, grading and printable report cards your school can issue.",
  },
  {
    icon: Presentation,
    title: "Teachers & Staff",
    description: "Staff profiles, roles and responsibilities for your whole team.",
  },
  {
    icon: Users,
    title: "Parent & Student Portal",
    description: "Give families their own login for results, attendance and school notices.",
  },
  {
    icon: MessageSquare,
    title: "Notices & Messages",
    description: "Share notices, events and messages with the right people.",
  },
  {
    icon: Library,
    title: "Library, Transport & Reports",
    description: "Library circulation, transport routes and reports for school leadership.",
  },
]

const SCREENSHOTS = [
  {
    src: "/screenshots/dashboard.webp",
    largeSrc: "/screenshots/dashboard-large.avif",
    title: "Dashboard",
    description: "Students, teachers, attendance, fee collection and top classes at a glance.",
  },
  {
    src: "/screenshots/students.webp",
    largeSrc: "/screenshots/students-large.avif",
    title: "Students",
    description: "Searchable student records with class, section, guardian and admission details.",
  },
  {
    src: "/screenshots/attendance.webp",
    largeSrc: "/screenshots/attendance-large.avif",
    title: "Attendance",
    description: "Load the class roster, mark present, absent or late, and save in one go.",
  },
  {
    src: "/screenshots/fees.webp",
    largeSrc: "/screenshots/fees-large.avif",
    title: "Fees",
    description: "Invoices with paid, balance and overdue status for every student.",
  },
]

function ScreenshotLightbox({
  shot,
  onClose,
}: {
  shot: (typeof SCREENSHOTS)[number] | null
  onClose: () => void
}) {
  return (
    <Dialog open={shot !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        overlayClassName="bg-black/70 backdrop-blur-sm"
        className="max-w-[calc(100%-2rem)] gap-0 overflow-hidden p-2 sm:max-w-4xl sm:p-3"
      >
        {shot && (
          <>
            <DialogTitle className="sr-only">{shot.title} screenshot</DialogTitle>
            <DialogDescription className="sr-only">{shot.description}</DialogDescription>
            <img
              src={shot.largeSrc}
              alt={`${shot.title} screen in ${branding.schoolName}`}
              width={768}
              height={480}
              className="w-full rounded-lg border"
            />
            <div className="px-2 pb-1 pt-3">
              <h3 className="text-sm font-semibold">{shot.title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{shot.description}</p>
            </div>
            <DialogClose asChild>
              <Button
                variant="secondary"
                size="icon-sm"
                className="absolute right-4 top-4 rounded-full shadow-card"
              >
                <Maximize2 className="size-4 rotate-45" aria-hidden="true" />
                <span className="sr-only">Close</span>
              </Button>
            </DialogClose>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

const STEPS = [
  {
    title: "Create your school account",
    description: "Sign up with your name, school name and email. Your school space opens right away.",
  },
  {
    title: "Set up your school",
    description: "Add your school details, logo and academic session from Settings.",
  },
  {
    title: "Add classes, teachers and students",
    description: "Build your classes and sections, add your staff and enrol your students.",
  },
  {
    title: "Run daily operations",
    description: "Track attendance, fees, exams and report cards — and invite families to the portal.",
  },
]

export default function LandingPage() {
  const { user, isLoading } = useAuth()
  const [activeShot, setActiveShot] = useState<(typeof SCREENSHOTS)[number] | null>(null)

  useEffect(() => {
    document.title = branding.schoolName
  }, [])

  if (!isLoading && user) {
    return <Navigate to={defaultLandingPath(user)} replace />
  }

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="sticky top-0 z-10 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex size-9 items-center justify-center rounded-xl bg-primary text-sm font-semibold text-primary-foreground shadow-card">
              {branding.schoolInitials}
            </div>
            <span className="text-sm font-semibold sm:text-base">{branding.schoolName}</span>
          </div>
          <div className="flex items-center gap-2">
            <Button asChild variant="ghost" size="sm">
              <Link to="/login">Sign in</Link>
            </Button>
            <Button asChild size="sm">
              <Link to="/register">Get started</Link>
            </Button>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="mx-auto max-w-6xl px-4 pb-16 pt-14 sm:px-6 sm:pt-20">
          <div className="mx-auto max-w-3xl text-center">
            <p className="inline-flex items-center gap-2 rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground">
              <ShieldCheck className="size-3.5" aria-hidden="true" />
              One private space for every school
            </p>
            <h1 className="mt-5 text-3xl font-semibold leading-tight tracking-tight sm:text-5xl">
              Run your entire school from one simple dashboard.
            </h1>
            <p className="mx-auto mt-5 max-w-2xl text-base text-muted-foreground sm:text-lg">
              {branding.schoolName} brings students, teachers, attendance, fees, exams, report
              cards and a parent portal together. Create your school account and start today.
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Button asChild size="lg" className="w-full sm:w-auto">
                <Link to="/register">
                  Get Started Free
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="w-full sm:w-auto">
                <Link to="/login">Sign in to your school</Link>
              </Button>
            </div>
            <ul className="mt-7 flex flex-col items-center justify-center gap-2 text-sm text-muted-foreground sm:flex-row sm:gap-6">
              <li className="flex items-center gap-1.5">
                <CheckCircle2 className="size-4 text-primary" aria-hidden="true" />
                Starts empty — only your data
              </li>
              <li className="flex items-center gap-1.5">
                <CheckCircle2 className="size-4 text-primary" aria-hidden="true" />
                Each school is separate and private
              </li>
              <li className="flex items-center gap-1.5">
                <CheckCircle2 className="size-4 text-primary" aria-hidden="true" />
                Works on desktop and mobile
              </li>
            </ul>
          </div>
        </section>

        {/* Screenshots */}
        <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 sm:pb-20">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              See it in action
            </h2>
            <p className="mt-3 text-muted-foreground">
              Real screens from the app — the same pages your team will use every day.
            </p>
          </div>
          <div className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2">
            {SCREENSHOTS.map((shot) => (
              <figure key={shot.title} className="group relative">
                <button
                  type="button"
                  onClick={() => setActiveShot(shot)}
                  aria-label={`Open ${shot.title} screenshot in large view`}
                  className="block w-full cursor-zoom-in overflow-hidden rounded-xl bg-card text-left ring-1 ring-foreground/10 transition hover:ring-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <img
                    src={shot.src}
                    alt={`${shot.title} screen in ${branding.schoolName}`}
                    width={768}
                    height={480}
                    loading="lazy"
                    className="aspect-[16/10] w-full border-b object-cover object-top transition duration-200 group-hover:brightness-95"
                  />
                  <span className="block p-4">
                    <span className="block text-sm font-semibold">{shot.title}</span>
                    <span className="mt-1 block text-sm text-muted-foreground">
                      {shot.description}
                    </span>
                  </span>
                </button>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute right-3 top-3 flex size-8 items-center justify-center rounded-full bg-background/90 text-foreground opacity-0 shadow-card transition group-hover:opacity-100 group-focus-visible:opacity-100"
                >
                  <Maximize2 className="size-4" />
                </span>
              </figure>
            ))}
          </div>
        </section>

        <ScreenshotLightbox shot={activeShot} onClose={() => setActiveShot(null)} />

        {/* Features */}
        <section className="border-y bg-muted/40 py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                Everything a school needs
              </h2>
              <p className="mt-3 text-muted-foreground">
                One login for the office, teachers and families. Each person sees only what their
                role allows.
              </p>
            </div>
            <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {FEATURES.map((feature) => {
                const Icon = feature.icon
                return (
                  <div
                    key={feature.title}
                    className="rounded-xl bg-card p-5 ring-1 ring-foreground/10"
                  >
                    <div className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <Icon className="size-5" aria-hidden="true" />
                    </div>
                    <h3 className="mt-4 text-sm font-semibold">{feature.title}</h3>
                    <p className="mt-1.5 text-sm text-muted-foreground">{feature.description}</p>
                  </div>
                )
              })}
            </div>
          </div>
        </section>

        {/* How it works */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">How it works</h2>
            <p className="mt-3 text-muted-foreground">From sign-up to daily use in four steps.</p>
          </div>
          <ol className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step, index) => (
              <li key={step.title} className="rounded-xl bg-card p-5 ring-1 ring-foreground/10">
                <span className="flex size-8 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
                  {index + 1}
                </span>
                <h3 className="mt-4 text-sm font-semibold">{step.title}</h3>
                <p className="mt-1.5 text-muted-foreground">{step.description}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Roles */}
        <section className="border-t bg-muted/40 py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                Built for the whole school
              </h2>
              <p className="mt-3 text-muted-foreground">
                You decide who joins your school and what each person can see.
              </p>
            </div>
            <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-3">
              {[
                {
                  icon: BarChart3,
                  title: "School office",
                  description: "Full control: students, staff, fees, exams, settings and reports.",
                },
                {
                  icon: Presentation,
                  title: "Teachers",
                  description: "Their classes, attendance, homework, exams and results.",
                },
                {
                  icon: Users,
                  title: "Parents & students",
                  description: "Their own portal for results, attendance and school notices.",
                },
              ].map((role) => {
                const Icon = role.icon
                return (
                  <div key={role.title} className="rounded-xl bg-card p-5 ring-1 ring-foreground/10">
                    <Icon className="size-5 text-primary" aria-hidden="true" />
                    <h3 className="mt-3 text-sm font-semibold">{role.title}</h3>
                    <p className="mt-1.5 text-sm text-muted-foreground">{role.description}</p>
                  </div>
                )
              })}
            </div>
          </div>
        </section>

        {/* CTA */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="rounded-2xl bg-primary px-6 py-12 text-center text-primary-foreground sm:px-12">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              Ready to bring your school online?
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-sm text-primary-foreground/80 sm:pb-1 sm:text-base">
              Create your school account in a minute. Sign in with your email and start setting up.
            </p>
            <Button asChild size="lg" variant="secondary" className="mt-7">
              <Link to="/register">
                Get Started Free
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </section>
      </main>

      <footer className="border-t py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 text-sm text-muted-foreground sm:flex-row sm:px-6">
          <p>
            {branding.schoolName} — {branding.schoolTagline}
          </p>
          <div className="flex items-center gap-4">
            <Link to="/login" className="hover:text-foreground">
              Sign in
            </Link>
            <Link to="/register" className="hover:text-foreground">
              Get started
            </Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
