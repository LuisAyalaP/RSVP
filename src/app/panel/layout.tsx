import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import SignOutButton from "./SignOutButton";
import "./panel.css";

export const dynamic = "force-dynamic";

export default async function PanelLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return (
    <div className="panel-root">
      <header className="panel-head">
        <Link href="/panel" className="brand" style={{ textDecoration: "none" }}>
          RSVP · Panel
        </Link>
        <div className="row">
          {user?.email && (
            <span style={{ fontSize: 13, color: "var(--muted)" }}>{user.email}</span>
          )}
          <SignOutButton />
        </div>
      </header>
      <main className="panel-main">{children}</main>
    </div>
  );
}
