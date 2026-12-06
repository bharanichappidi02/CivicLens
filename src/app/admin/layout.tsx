import Link from "next/link";
import { Activity, ChartNoAxesCombined, ClipboardList, Map, MessagesSquare } from "lucide-react";
import { requireAdmin } from "@/lib/admin/access";

const links = [
  { href: "/admin", title: "Overview", icon: Activity },
  { href: "/admin/reports", title: "Reports", icon: ClipboardList },
  { href: "/admin/map", title: "Map", icon: Map },
  { href: "/admin/analytics", title: "Analytics", icon: ChartNoAxesCombined },
  { href: "/admin/assistant", title: "Assistant", icon: MessagesSquare },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <div className="min-h-screen bg-[#f2f5f3]">
      <header className="bg-[#13343b] text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-5 lg:px-8">
          <Link href="/admin" className="text-lg font-semibold">CivicLens <span className="ml-2 text-sm font-normal text-teal-100">Administration</span></Link>
          <Link href="/dashboard" className="text-sm text-teal-100 underline underline-offset-4">Citizen dashboard</Link>
        </div>
        <nav aria-label="Administration" className="mx-auto flex max-w-7xl flex-wrap gap-x-5 gap-y-2 px-5 pb-4 lg:px-8">
          {links.map(({ href, title, icon: Icon }) => (
            <Link key={href} href={href} className="inline-flex items-center gap-2 rounded px-1 py-1 text-sm text-teal-50 hover:bg-white/15">
              <Icon size={16} aria-hidden />{title}
            </Link>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-7xl space-y-6 px-5 py-8 lg:px-8">{children}</main>
    </div>
  );
}
