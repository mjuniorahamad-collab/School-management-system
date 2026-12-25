import {
  Award,
  Bell,
  CalendarClock,
  CalendarDays,
  CalendarCheck2,
  ClipboardCheck,
  ClipboardList,
  Library,
  LayoutDashboard,
  Megaphone,
  MessageSquare,
  NotebookPen,
  Users,
} from "lucide-react"

import type { NavItem } from "@/types"

export interface TeacherNavItem extends NavItem {
  /** True while the route is still a placeholder page; hidden from menus. */
  hidden?: boolean
}

export interface TeacherNavSection {
  id: string
  label: string
  items: TeacherNavItem[]
}

/**
 * Teacher Portal navigation. Every path lives under `/teacher` so the portal
 * never links into the admin dashboard. Items are still permission-filtered —
 * the backend remains the authority.
 */
export const teacherNavigationSections: TeacherNavSection[] = [
  {
    id: "overview",
    label: "Overview",
    items: [
      { path: "/teacher", label: "Home", icon: LayoutDashboard, keywords: ["teacher", "home"] },
    ],
  },
  {
    id: "teaching",
    label: "Teaching",
    items: [
      {
        path: "/teacher/timetable",
        label: "Timetable",
        icon: CalendarClock,
        hidden: true,
        requiredPermission: "timetable:view",
      },
      {
        path: "/teacher/attendance",
        label: "Attendance",
        icon: CalendarCheck2,
        hidden: true,
        requiredPermission: "attendance:view",
      },
      {
        path: "/teacher/homework",
        label: "Homework",
        icon: NotebookPen,
        hidden: true,
        requiredPermission: "homework:view",
      },
      {
        path: "/teacher/assignments",
        label: "Assignments",
        icon: ClipboardList,
        hidden: true,
        requiredPermission: "assignments:view",
      },
      {
        path: "/teacher/exams",
        label: "Exams",
        icon: ClipboardCheck,
        hidden: true,
        requiredPermission: "exams:view",
      },
      {
        path: "/teacher/results",
        label: "Results",
        icon: Award,
        hidden: true,
        requiredPermission: "results:view",
      },
    ],
  },
  {
    id: "students",
    label: "Students",
    items: [
      {
        path: "/teacher/students",
        label: "Students",
        icon: Users,
        hidden: true,
        requiredPermission: "students:view",
      },
    ],
  },
  {
    id: "school",
    label: "School",
    items: [
      {
        path: "/teacher/notices",
        label: "Notices",
        icon: Megaphone,
        hidden: true,
        requiredPermission: "notices:view",
      },
      {
        path: "/teacher/events",
        label: "Events",
        icon: CalendarDays,
        hidden: true,
        requiredPermission: "events:view",
      },
      {
        path: "/teacher/library",
        label: "Library",
        icon: Library,
        hidden: true,
        requiredPermission: "library:view",
      },
    ],
  },
  {
    id: "communication",
    label: "Communication",
    items: [
      {
        path: "/teacher/messages",
        label: "Messages",
        icon: MessageSquare,
        hidden: true,
        requiredPermission: "messages:view",
      },
      {
        path: "/teacher/notifications",
        label: "Notifications",
        icon: Bell,
        hidden: true,
        requiredPermission: "notifications:view",
      },
    ],
  },
]

/** Sections containing only ready pages, for the sidebar. */
export function getVisibleTeacherNavSections(): TeacherNavSection[] {
  return teacherNavigationSections
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => !item.hidden),
    }))
    .filter((section) => section.items.length > 0)
}

/** Ready nav items only, for home-page module cards. */
export function getAllTeacherNavItems(): NavItem[] {
  return teacherNavigationSections.flatMap((section) => section.items.filter((item) => !item.hidden))
}

export function findTeacherNavItem(pathname: string): NavItem | undefined {
  // Hidden placeholder routes still need their title in the shell header.
  const items = teacherNavigationSections.flatMap((section) => section.items)
  return (
    items.find((item) => item.path === pathname) ??
    items
      .filter((item) => pathname.startsWith(`${item.path}/`))
      .sort((a, b) => b.path.length - a.path.length)[0]
  )
}
