import { redirect } from "next/navigation";
import { currentAdmin } from "@/server/admin-guard";
import { AdminLoginForm } from "@/components/admin/AdminLoginForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in" };

export default async function AdminLoginPage() {
  if (await currentAdmin()) redirect("/admin");
  return <AdminLoginForm />;
}
