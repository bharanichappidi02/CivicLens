import { notFound } from "next/navigation";
import { DemoWorkbench } from "@/components/demo/demo-workbench";
import { isDemoDeployment } from "@/lib/demo/config";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Demo Mode | CivicLens",
  robots: { index: false, follow: false },
};

export default function DemoPage() {
  if (!isDemoDeployment() && process.env.NODE_ENV !== "development") notFound();
  return <DemoWorkbench />;
}
