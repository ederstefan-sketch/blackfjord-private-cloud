import { useEffect, useState } from "react";
import { createClient, type Session } from "@supabase/supabase-js";
import "./App.css";

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
);

type Page = "dashboard" | "files" | "agent" | "family" | "storage" | "settings";

type Overview = {
  status: string;
  counts: {
    total: number;
    queued: number;
    waitingForApproval: number;
    running: number;
    completed: number;
    failed: number;
    cancelled: number;
  };
  recentTasks: Array<{
    id: string;
    action: string;
    status: string;
    createdAt: string;
  }>;
};

const navigation: { id: Page; icon: string; label: string }[] = [
  { id: "dashboard", icon: "⌂", label: "Übersicht" },
  { id: "files", icon: "▤", label: "Meine Dateien" },
  { id: "agent", icon: "✳", label: "Agent Center" },
  { id: "family", icon: "♧", label: "Familie & Benutzer" },
  { id: "storage", icon: "▣", label: "Speicher & System" },
  { id: "settings", icon: "⚙", label: "Einstellungen" }
];

const descriptions: Record<Page, string> = {
  dashboard: "Dein persönlicher, geschützter Speicherplatz.",
  files: "Fotos, Videos und Dokumente an einem Ort.",
  agent: "Dein digitaler Assistent für technische Aufgaben.",
  family: "Benutzer und Zugriffsrechte verwalten.",
  storage: "Speicherplatz und Systemzustand im Blick.",
  settings: "Sicherheit und persönliche Einstellungen."
};

function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState<Page>("dashboard");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [busy, setBusy] = useState(false);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [apiError, setApiError] = useState("");

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });

    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });

    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) {
      setOverview(null);
      return;
    }

    let active = true;

    async function loadOverview() {
      try {
        const response = await fetch(
          `${import.meta.env.VITE_STORAGE_API_URL}/agent/overview`,
          {
            headers: { Authorization: `Bearer ${session!.access_token}` },
            cache: "no-store"
          }
        );

        if (!response.ok) throw new Error(`API antwortet mit ${response.status}`);

        const data = await response.json();
        if (active) {
          setOverview(data);
          setApiError("");
        }
      } catch (error) {
        if (active) {
          setApiError(error instanceof Error ? error.message : "Verbindung fehlgeschlagen");
        }
      }
    }

    loadOverview();
    return () => { active = false; };
  }, [session]);

  async function signIn(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setLoginError("");

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password
    });

    if (error) setLoginError("Anmeldung fehlgeschlagen. Bitte Zugangsdaten prüfen.");
    setBusy(false);
  }

  async function signOut() {
    await supabase.auth.signOut();
    setPage("dashboard");
  }

  if (loading) {
    return <div className="loading-screen"><div className="vault-mark">B</div><span>BLACKFJORD VAULT</span></div>;
  }

  if (!session) {
    return (
      <main className="login-screen">
        <div className="login-panel">
          <div className="brand-lockup">
            <div className="vault-mark">B</div>
            <div><strong>BLACKFJORD</strong><span>PRIVATE VAULT</span></div>
          </div>
          <div className="login-copy">
            <span className="eyebrow">DEIN PRIVATER SPEICHER</span>
            <h1>Alles an einem<br />sicheren Ort.</h1>
            <p>Melde dich an, um deinen persönlichen Vault zu öffnen.</p>
          </div>
          <form onSubmit={signIn} className="login-form">
            <label>E-Mail-Adresse</label>
            <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="name@beispiel.at" required />
            <label>Passwort</label>
            <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Dein Passwort" required />
            {loginError && <p className="error-message">{loginError}</p>}
            <button className="primary-button" disabled={busy}>{busy ? "Anmeldung läuft ..." : "Vault öffnen"} <span>→</span></button>
          </form>
          <div className="login-foot"><span className="secure-dot" /> Geschützte Verbindung</div>
        </div>
        <div className="login-art">
          <div className="orbit orbit-one" /><div className="orbit orbit-two" />
          <div className="art-core"><div className="core-lock">⌑</div></div>
          <div className="art-caption"><span>YOUR DATA.</span><strong>YOUR CONTROL.</strong></div>
        </div>
      </main>
    );
  }

  const current = navigation.find(item => item.id === page)!;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-lockup sidebar-brand">
          <div className="vault-mark">B</div>
          <div><strong>BLACKFJORD</strong><span>PRIVATE VAULT</span></div>
        </div>

        <div className="nav-caption">PERSÖNLICHER BEREICH</div>
        <nav>
          {navigation.map(item => (
            <button key={item.id} className={`nav-item ${page === item.id ? "active" : ""}`} onClick={() => setPage(item.id)}>
              <span className="nav-icon">{item.icon}</span>{item.label}
              {item.id === "agent" && overview?.counts.waitingForApproval ? <span className="nav-count">{overview.counts.waitingForApproval}</span> : null}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="storage-mini">
            <div className="mini-label"><span>DEIN VAULT</span><span>1 TB ZIEL</span></div>
            <div className="storage-track"><span /></div>
            <small>Speicherübersicht wird vorbereitet</small>
          </div>
          <button className="profile-button" onClick={signOut}>
            <div className="avatar">{(session.user.email?.[0] ?? "U").toUpperCase()}</div>
            <div className="profile-text"><strong>{session.user.email}</strong><span>Abmelden</span></div>
            <span className="profile-more">↗</span>
          </button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumb">BLACKFJORD <span>/</span> {current.label.toUpperCase()}</div>
          <div className="topbar-right"><span className="secure-status"><i /> PRIVATER BEREICH</span><div className="top-avatar">{(session.user.email?.[0] ?? "U").toUpperCase()}</div></div>
        </header>

        <div className="page-content">
          <div className="page-heading">
            <div><div className="eyebrow">BLACKFJORD VAULT</div><h1>{page === "dashboard" ? "Willkommen zurück." : current.label}</h1><p>{descriptions[page]}</p></div>
            <div className="date-chip">PERSÖNLICHER VAULT <span>●</span></div>
          </div>

          {page === "dashboard" && (
            <>
              <section className="welcome-banner">
                <div><span className="banner-kicker">DEIN DIGITALER RÜCKZUGSORT</span><h2>Deine Daten. Deine Kontrolle.</h2><p>Ein zentraler Ort für deine privaten Dateien – verschlüsselt gespeichert und nur für dich bestimmt.</p></div>
                <div className="banner-symbol">B<span>✳</span></div>
              </section>

              <div className="section-title"><h2>Dein Bereich</h2><span>ÜBERSICHT</span></div>
              <section className="dashboard-grid">
                <button className="dashboard-card" onClick={() => setPage("files")}><div className="card-icon">▤</div><span className="card-overline">PERSÖNLICH</span><h3>Meine Dateien</h3><p>Fotos, Videos und Dokumente verwalten.</p><span className="card-arrow">↗</span></button>
                <button className="dashboard-card" onClick={() => setPage("agent")}><div className="card-icon agent-icon">✳</div><span className="card-overline">ASSISTENZ</span><h3>Agent Center</h3><p>Systemprüfungen und Agent-Aufgaben.</p><span className="card-arrow">↗</span></button>
                <button className="dashboard-card" onClick={() => setPage("family")}><div className="card-icon">♧</div><span className="card-overline">ZUGRIFF</span><h3>Familie & Benutzer</h3><p>Deine Benutzer und Berechtigungen.</p><span className="card-arrow">↗</span></button>
                <button className="dashboard-card" onClick={() => setPage("storage")}><div className="card-icon">▣</div><span className="card-overline">INFRASTRUKTUR</span><h3>Speicher & System</h3><p>Technischer Zustand und Speicherplatz.</p><span className="card-arrow">↗</span></button>
              </section>

              <div className="section-title lower-title"><h2>Systemstatus</h2><span>LIVE-ABFRAGE</span></div>
              <section className="status-panel">
                <div className="status-item"><span className="status-icon">⌁</span><div><small>ANMELDUNG</small><strong className="status-good">Verbunden</strong></div><i className="status-check">✓</i></div>
                <div className="status-item"><span className="status-icon">▣</span><div><small>STORAGE API</small><strong className={apiError ? "status-warn" : "status-good"}>{apiError ? "Nicht erreichbar" : "Wird geprüft"}</strong></div><i className={apiError ? "status-check warn" : "status-check"}>{apiError ? "!" : "✓"}</i></div>
                <div className="status-item"><span className="status-icon">✳</span><div><small>AGENT CENTER</small><strong>{overview ? "Verbunden" : apiError ? "Nicht erreichbar" : "Wird geladen"}</strong></div><i className={overview ? "status-check" : "status-check warn"}>{overview ? "✓" : "!"}</i></div>
              </section>
            </>
          )}

          {page === "agent" && (
            <>
              <section className="welcome-banner agent-banner"><div><span className="banner-kicker">BLACKFJORD SYSTEM AGENT</span><h2>Ein Assistent für dein Vault.</h2><p>Der aktuelle Agent kann den Systemzustand und den Speicher prüfen. Weitere persönliche Datei-Funktionen werden später ergänzt.</p></div><div className="banner-symbol">✳</div></section>
              {apiError && <div className="notice error-message">Agent API nicht erreichbar: {apiError}. Ist der lokale Vault-Server gestartet?</div>}
              <div className="section-title"><h2>Aufgabenübersicht</h2><span>SUPABASE LIVE-DATEN</span></div>
              <section className="metrics-grid">
                {[
                  ["Gesamt", overview?.counts.total ?? "—"],
                  ["Wartend", overview?.counts.queued ?? "—"],
                  ["Freigabe nötig", overview?.counts.waitingForApproval ?? "—"],
                  ["Abgeschlossen", overview?.counts.completed ?? "—"]
                ].map(([label, value]) => <div className="metric-card" key={label}><span>{label}</span><strong>{value}</strong></div>)}
              </section>
              <section className="status-panel agent-info"><div><strong>Verfügbare Funktionen</strong><p>Systemstatus prüfen · Speicher analysieren</p></div><span className="available-pill">BEREIT</span></section>
              <p className="muted-note">Aufgaben erstellen, freigeben und ausführen wird als nächster Schritt direkt in dieser Oberfläche ergänzt.</p>
            </>
          )}

          {page !== "dashboard" && page !== "agent" && (
            <section className="coming-panel">
              <div className="coming-icon">{current.icon}</div>
              <span className="eyebrow">BEREICH VORBEREITET</span>
              <h2>{current.label}</h2>
              <p>{descriptions[page]} Die Oberfläche wird gerade aufgebaut. Bestehende Speicher- und Verschlüsselungsfunktionen bleiben davon unberührt.</p>
              <button className="secondary-button" onClick={() => setPage("dashboard")}>Zur Übersicht zurück</button>
            </section>
          )}
          <footer className="page-footer"><span>BLACKFJORD VAULT</span><span>PRIVATE BY DESIGN · VERSION 0.1</span></footer>
        </div>
      </main>
    </div>
  );
}

export default App;
