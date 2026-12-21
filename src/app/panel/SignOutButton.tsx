"use client";

import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function SignOutButton() {
  const router = useRouter();
  async function salir() {
    await createClient().auth.signOut();
    router.push("/entrar");
    router.refresh();
  }
  return (
    <button className="btn-ghost" onClick={salir}>
      Cerrar sesión
    </button>
  );
}
