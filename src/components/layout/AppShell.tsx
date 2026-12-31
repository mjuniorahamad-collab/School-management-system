import { useEffect, useSyncExternalStore } from "react"
import { Outlet } from "react-router-dom"
import { Sidebar } from "@/components/layout/Sidebar"
import { MobileSidebar } from "@/components/layout/MobileSidebar"
import { TopHeader } from "@/components/layout/TopHeader"
import { SidebarProvider } from "@/components/layout/SidebarProvider"
import { useBranding } from "@/hooks/useBranding"
import { getCurrency, setCurrency, subscribeCurrency } from "@/lib/format"

export function AppShell() {
  const { data: branding } = useBranding()
  // Subscribe so a branded currency change (login, school switch, settings
  // save) re-renders the tree and every money label picks up the new currency.
  useSyncExternalStore(subscribeCurrency, getCurrency, () => "INR")

  useEffect(() => {
    if (branding?.feeCurrency) setCurrency(branding.feeCurrency)
  }, [branding?.feeCurrency])

  useEffect(() => {
    if (branding?.schoolName) document.title = branding.schoolName
  }, [branding?.schoolName])

  return (
    <SidebarProvider>
      <div data-print-shell className="flex h-dvh w-full overflow-hidden">
        <MobileSidebar />
        <Sidebar />
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <TopHeader />
          <main className="flex-1 overflow-y-auto [overflow-anchor:none]" id="main-content">
            <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8 print:max-w-none print:p-0">
              <Outlet />
            </div>
          </main>
        </div>
      </div>
    </SidebarProvider>
  )
}