"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import "../panel/panel.css";

function Entrar() {
  const router = useRouter();
  const params = useSearchParams();
  const siguiente = params.get("next") || "/panel";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  async function iniciar(e: React.FormEvent) {
    e.preventDefault();
    setCargando(true);
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setCargando(false);
      setError("Correo o contraseña incorrectos.");
      return;
    }
    router.push(siguiente);
    router.refresh();
  }

  return (
    <div className="panel-root">
      <div className="auth-wrap">
        <form className="card auth-card" onSubmit={iniciar}>
          <div className="brand" style={{ marginBottom: 6 }}>RSVP</div>
          <h1 style={{ fontSize: 20 }}>Panel de administración</h1>
          <p className="sub">Inicia sesión para gestionar tus eventos.</p>
          <div className="field">
            <label htmlFor="email">Correo</label>
            <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
          </div>
          <div className="field">
            <label htmlFor="password">Contraseña</label>
            <input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
          </div>
          {error && <div className="error">{error}</div>}
          <button className="btn" style={{ width: "100%", justifyContent: "center" }} disabled={cargando}>
            {cargando ? "Entrando…" : "Entrar"}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function EntrarPage() {
  return (
    <Suspense fallback={null}>
      <Entrar />
    </Suspense>
  );
}
