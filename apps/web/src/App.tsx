import { useEffect, useState } from "react";
import { createClient, type Session } from "@supabase/supabase-js";
import {
  createPasswordVault,
  unlockPasswordVault,
  unlockRecoveryVault,
  type PasswordVaultRecord
} from "../../../packages/crypto-client/src/password-vault.js";
import {
  loadVaultCredentials,
  createVaultCredentials
} from "./vault-credentials";
import {
  createDirectory, createFolder, deleteEntry, listChildren,
  registerFile, renameEntry, type DirectoryManifest, type DirectoryFile
} from "../../../packages/crypto-client/src/directory-manager.js";
import { loadDirectory, syncDirectory } from "../../../packages/crypto-client/src/directory-sync.js";
import { deleteStoredFile, downloadEncryptedFile, uploadEncryptedFile } from "../../../packages/crypto-client/src/storage-client.js";
import { listMeshNodes, requestStorageCapability, type MeshNode } from "../../../packages/crypto-client/src/mesh-capability.js";
import "./App.css";

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
);

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const MESH_GATEWAY_URL = import.meta.env.VITE_MESH_GATEWAY_URL || "https://api.vault.blackfjord.at";
const STORAGE_NODE_URL = import.meta.env.VITE_STORAGE_NODE_URL || "";

type Page = "dashboard" | "files" | "agent" | "family" | "storage" | "settings";
type VaultMode = "password" | "recovery";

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

  const [vaultRecord, setVaultRecord] = useState<PasswordVaultRecord | null>(null);
  const [vaultKey, setVaultKey] = useState<CryptoKey | null>(null);
  const [pendingVaultKey, setPendingVaultKey] = useState<CryptoKey | null>(null);
  const [recoveryCode, setRecoveryCode] = useState("");
  const [vaultPassword, setVaultPassword] = useState("");
  const [vaultPasswordConfirm, setVaultPasswordConfirm] = useState("");
  const [recoveryInput, setRecoveryInput] = useState("");
  const [vaultMode, setVaultMode] = useState<VaultMode>("password");
  const [credentialsLoading, setCredentialsLoading] = useState(false);
  const [vaultError, setVaultError] = useState("");
  const [vaultBusy, setVaultBusy] = useState(false);

  const [overview, setOverview] = useState<Overview | null>(null);
  const [apiError, setApiError] = useState("");
  const [meshNodes, setMeshNodes] = useState<MeshNode[]>([]);
  const [selectedNode, setSelectedNode] = useState<MeshNode | null>(null);
  const [directory, setDirectory] = useState<DirectoryManifest | null>(null);
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [filesBusy, setFilesBusy] = useState(false);
  const [filesLoading, setFilesLoading] = useState(false);
  const [filesError, setFilesError] = useState("");
  const [filesNotice, setFilesNotice] = useState("");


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
      setVaultRecord(null);
      setVaultKey(null);
      setPendingVaultKey(null);
      setRecoveryCode("");
      setCredentialsLoading(false);
      return;
    }

    let active = true;

    async function loadCredentials() {
      setCredentialsLoading(true);
      setVaultError("");
      setVaultKey(null);
      setPendingVaultKey(null);
      setRecoveryCode("");

      try {
        const record = await loadVaultCredentials(
          SUPABASE_URL,
          SUPABASE_KEY,
          session!.access_token
        );

        if (active) {
          setVaultRecord(record);
          setVaultMode("password");
          setVaultPassword("");
          setVaultPasswordConfirm("");
          setRecoveryInput("");
        }
      } catch (error) {
        if (active) {
          setVaultError(
            error instanceof Error
              ? error.message
              : "Tresor-Daten konnten nicht geladen werden."
          );
        }
      } finally {
        if (active) setCredentialsLoading(false);
      }
    }

    loadCredentials();

    return () => {
      active = false;
    };
  }, [session]);

  useEffect(() => {
    if (!session || !vaultKey) {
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
          setApiError(
            error instanceof Error
              ? error.message
              : "Verbindung fehlgeschlagen"
          );
        }
      }
    }

    loadOverview();

    return () => {
      active = false;
    };
  }, [session, vaultKey]);


  function fileSyncConfig(node: MeshNode) {
    if (!session || !vaultKey) throw new Error("Tresor ist nicht entsperrt");
    if (!STORAGE_NODE_URL) throw new Error("Der Speicher-Node ist noch nicht öffentlich verbunden.");
    return {
      ownerId: session.user.id,
      vaultKey,
      storageUrl: STORAGE_NODE_URL,
      accessToken: session.access_token,
      supabaseUrl: SUPABASE_URL,
      publishableKey: SUPABASE_KEY,
      gatewayUrl: MESH_GATEWAY_URL,
      nodeId: node.node_id
    };
  }

  useEffect(() => {
    if (!session || !vaultKey || page !== "files") return;
    let active = true;

    async function prepareFiles() {
      setFilesLoading(true);
      setFilesError("");
      setFilesNotice("");
      setDirectory(null);
      setSelectedNode(null);
      try {
        const nodes = await listMeshNodes(MESH_GATEWAY_URL, session!.access_token);
        if (!active) return;
        setMeshNodes(nodes);
        const node = nodes.find(item => item.status === "online");
        if (!node) {
          setFilesError(nodes.length
            ? "Dein Speicher-Node ist derzeit nicht online."
            : "Es ist noch kein Speicher-Node registriert.");
          return;
        }
        setSelectedNode(node);
        if (!STORAGE_NODE_URL) {
          setFilesNotice("Node beim Gateway registriert. Die öffentliche HTTPS-Verbindung wird noch eingerichtet.");
          return;
        }
        const loaded = await loadDirectory(fileSyncConfig(node));
        if (active) setDirectory(loaded ?? createDirectory());
      } catch (error) {
        if (active) setFilesError(error instanceof Error ? error.message : "Dateibereich konnte nicht geladen werden.");
      } finally {
        if (active) setFilesLoading(false);
      }
    }

    prepareFiles();
    return () => { active = false; };
  }, [session, vaultKey, page]);

  async function saveDirectoryChanges(next: DirectoryManifest) {
    if (!selectedNode) throw new Error("Kein Online-Speicher-Node ausgewählt");
    await syncDirectory(next, fileSyncConfig(selectedNode));
    setDirectory(next);
  }

  async function createNewFolder() {
    if (!directory) return;
    const name = window.prompt("Name des neuen Ordners:");
    if (!name) return;
    setFilesBusy(true);
    setFilesError("");
    try {
      await saveDirectoryChanges(createFolder(directory, name, currentFolderId));
      setFilesNotice("Ordner wurde verschlüsselt gespeichert.");
    } catch (error) {
      setFilesError(error instanceof Error ? error.message : "Ordner konnte nicht erstellt werden.");
    } finally { setFilesBusy(false); }
  }

  async function uploadFiles(fileList: FileList | null) {
    if (!fileList || !directory || !selectedNode || !vaultKey || !session) return;
    const files = Array.from(fileList);
    setFilesBusy(true);
    setFilesError("");
    try {
      let next = directory;
      for (const file of files) {
        const ticket = await requestStorageCapability(MESH_GATEWAY_URL, session.access_token, selectedNode.node_id, "upload");
        const uploaded = await uploadEncryptedFile(file, vaultKey, STORAGE_NODE_URL, session.access_token, ticket);
        next = registerFile(next, {
          name: file.name,
          parentId: currentFolderId,
          objectKey: uploaded.objectKey,
          mimeType: file.type || "application/octet-stream",
          size: file.size
        });
      }
      await saveDirectoryChanges(next);
      setFilesNotice(`${files.length} Datei(en) verschlüsselt hochgeladen.`);
    } catch (error) {
      setFilesError(error instanceof Error ? error.message : "Upload fehlgeschlagen.");
    } finally { setFilesBusy(false); }
  }

  async function downloadFile(entry: DirectoryFile) {
    if (!selectedNode || !vaultKey || !session) return;
    setFilesBusy(true);
    setFilesError("");
    try {
      const ticket = await requestStorageCapability(MESH_GATEWAY_URL, session.access_token, selectedNode.node_id, "read");
      const file = await downloadEncryptedFile(entry.objectKey, vaultKey, entry.name, entry.mimeType, STORAGE_NODE_URL, session.access_token, ticket);
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = entry.name;
      link.click();
      URL.revokeObjectURL(url);
      setFilesNotice(`„${entry.name}“ wurde heruntergeladen.`);
    } catch (error) {
      setFilesError(error instanceof Error ? error.message : "Download fehlgeschlagen.");
    } finally { setFilesBusy(false); }
  }

  async function renameFileEntry(id: string, oldName: string) {
    if (!directory) return;
    const name = window.prompt("Neuer Name:", oldName);
    if (!name || name === oldName) return;
    setFilesBusy(true);
    setFilesError("");
    try {
      await saveDirectoryChanges(renameEntry(directory, id, name));
      setFilesNotice("Name wurde aktualisiert.");
    } catch (error) {
      setFilesError(error instanceof Error ? error.message : "Umbenennen fehlgeschlagen.");
    } finally { setFilesBusy(false); }
  }

  async function removeFileEntry(id: string) {
    if (!directory || !selectedNode || !session) return;
    const entry = directory.entries.find(item => item.id === id);
    if (!entry || !window.confirm(`„${entry.name}“ wirklich löschen?`)) return;
    setFilesBusy(true);
    setFilesError("");
    try {
      if (entry.kind === "file") {
        const ticket = await requestStorageCapability(MESH_GATEWAY_URL, session.access_token, selectedNode.node_id, "delete");
        await deleteStoredFile(entry.objectKey, STORAGE_NODE_URL, session.access_token, ticket);
      }
      await saveDirectoryChanges(deleteEntry(directory, id));
      setFilesNotice("Eintrag wurde gelöscht.");
    } catch (error) {
      setFilesError(error instanceof Error ? error.message : "Löschen fehlgeschlagen.");
    } finally { setFilesBusy(false); }
  }

  async function signIn(event: React.FormEvent) {
    event.preventDefault();
    setVaultBusy(true);
    setLoginError("");

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password
    });

    if (error) {
      setLoginError("Anmeldung fehlgeschlagen. Bitte Zugangsdaten prüfen.");
    }

    setVaultBusy(false);
  }

  async function createVault(event: React.FormEvent) {
    event.preventDefault();
    setVaultBusy(true);
    setVaultError("");

    if (vaultPassword.length < 12) {
      setVaultError("Das Tresor-Passwort muss mindestens 12 Zeichen haben.");
      setVaultBusy(false);
      return;
    }

    if (vaultPassword !== vaultPasswordConfirm) {
      setVaultError("Die beiden Passwörter stimmen nicht überein.");
      setVaultBusy(false);
      return;
    }

    try {
      const created = await createPasswordVault(vaultPassword);

      await createVaultCredentials(
        session!.user.id,
        created.record,
        SUPABASE_URL,
        SUPABASE_KEY,
        session!.access_token
      );

      setVaultRecord(created.record);
      setPendingVaultKey(created.vaultKey);
      setRecoveryCode(created.recoveryCode);
      setVaultPassword("");
      setVaultPasswordConfirm("");
    } catch (error) {
      setVaultError(
        error instanceof Error
          ? error.message
          : "Der Tresor konnte nicht eingerichtet werden."
      );
    } finally {
      setVaultBusy(false);
    }
  }

  async function unlockVault(event: React.FormEvent) {
    event.preventDefault();

    if (!vaultRecord) return;

    setVaultBusy(true);
    setVaultError("");

    try {
      const key = await unlockPasswordVault(vaultPassword, vaultRecord);
      setVaultKey(key);
      setVaultPassword("");
      setVaultError("");
    } catch {
      setVaultError("Passwort falsch oder Tresor-Daten ungültig.");
    } finally {
      setVaultBusy(false);
    }
  }

  async function unlockWithRecovery(event: React.FormEvent) {
    event.preventDefault();

    if (!vaultRecord) return;

    setVaultBusy(true);
    setVaultError("");

    try {
      const key = await unlockRecoveryVault(recoveryInput.trim(), vaultRecord);
      setVaultKey(key);
      setRecoveryInput("");
      setVaultError("");
    } catch {
      setVaultError("Recovery-Code ungültig.");
    } finally {
      setVaultBusy(false);
    }
  }

  function confirmRecoverySaved() {
    if (!pendingVaultKey) return;

    setVaultKey(pendingVaultKey);
    setPendingVaultKey(null);
    setRecoveryCode("");
    setVaultError("");
  }

  async function signOut() {
    setVaultKey(null);
    setPendingVaultKey(null);
    setRecoveryCode("");
    setVaultRecord(null);
    setOverview(null);
    setPage("dashboard");
    await supabase.auth.signOut();
  }

  function renderLoginArt() {
    return (
      <div className="login-art">
        <div className="orbit orbit-one" />
        <div className="orbit orbit-two" />
        <div className="art-core"><div className="core-lock">⌑</div></div>
        <div className="art-caption">
          <span>YOUR DATA.</span>
          <strong>YOUR CONTROL.</strong>
        </div>
      </div>
    );
  }

  function renderBrand() {
    return (
      <div className="brand-lockup">
        <div className="vault-mark">B</div>
        <div><strong>BLACKFJORD</strong><span>PRIVATE VAULT</span></div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="loading-screen">
        <div className="vault-mark">B</div>
        <span>BLACKFJORD VAULT</span>
      </div>
    );
  }

  if (!session) {
    return (
      <main className="login-screen">
        <div className="login-panel">
          {renderBrand()}
          <div className="login-copy">
            <span className="eyebrow">DEIN PRIVATER SPEICHER</span>
            <h1>Alles an einem<br />sicheren Ort.</h1>
            <p>Melde dich an, um deinen persönlichen Vault zu öffnen.</p>
          </div>
          <form onSubmit={signIn} className="login-form">
            <label>E-Mail-Adresse</label>
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="name@beispiel.at"
              required
            />
            <label>Passwort</label>
            <input
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="Dein Passwort"
              required
            />
            {loginError && <p className="error-message">{loginError}</p>}
            <button className="primary-button" disabled={vaultBusy}>
              {vaultBusy ? "Anmeldung läuft ..." : "Vault öffnen"} <span>→</span>
            </button>
          </form>
          <div className="login-foot"><span className="secure-dot" /> Geschützte Verbindung</div>
        </div>
        {renderLoginArt()}
      </main>
    );
  }

  if (credentialsLoading) {
    return (
      <div className="loading-screen">
        <div className="vault-mark">B</div>
        <span>DEIN VAULT WIRD GELADEN</span>
      </div>
    );
  }

  if (vaultError && !vaultRecord && !credentialsLoading) {
    return (
      <main className="login-screen">
        <div className="login-panel">
          {renderBrand()}
          <div className="login-copy">
            <span className="eyebrow">BLACKFJORD VAULT</span>
            <h1>Verbindung<br />nicht möglich.</h1>
            <p>Die verschlüsselten Tresor-Daten konnten nicht geladen werden.</p>
          </div>
          <p className="error-message">{vaultError}</p>
          <button className="primary-button" onClick={() => signOut()}>
            Abmelden <span>→</span>
          </button>
        </div>
        {renderLoginArt()}
      </main>
    );
  }

  if (pendingVaultKey && recoveryCode) {
    return (
      <main className="login-screen">
        <div className="login-panel">
          {renderBrand()}
          <div className="login-copy">
            <span className="eyebrow">WICHTIGER SICHERHEITSSCHRITT</span>
            <h1>Dein Recovery-<br />Code.</h1>
            <p>Mit diesem Code kannst du deinen Vault auch dann öffnen, wenn du dein Tresor-Passwort verlierst. Bewahre ihn sicher und getrennt auf.</p>
          </div>
          <div className="recovery-code">{recoveryCode}</div>
          <p className="muted-note">Dieser Code wird nur jetzt angezeigt. Wir speichern ihn nicht.</p>
          <button className="primary-button" onClick={confirmRecoverySaved}>
            Ich habe den Code sicher notiert <span>→</span>
          </button>
          <div className="login-foot"><span className="secure-dot" /> Recovery-Code niemals weitergeben</div>
        </div>
        {renderLoginArt()}
      </main>
    );
  }

  if (!vaultKey) {
    const isSetup = !vaultRecord;

    return (
      <main className="login-screen">
        <div className="login-panel">
          {renderBrand()}

          <div className="login-copy">
            <span className="eyebrow">
              {isSetup ? "DEIN PERSÖNLICHER TRESOR" : "VERSCHLÜSSELTER ZUGRIFF"}
            </span>
            <h1>
              {isSetup
                ? <>Richte deinen<br />Tresor ein.</>
                : vaultMode === "recovery"
                  ? <>Recovery-<br />Zugang.</>
                  : <>Dein Tresor<br />wartet.</>}
            </h1>
            <p>
              {isSetup
                ? "Lege ein eigenes Tresor-Passwort fest. Es schützt deine persönlichen Verschlüsselungsschlüssel."
                : vaultMode === "recovery"
                  ? "Gib deinen persönlichen Recovery-Code ein."
                  : "Melde dich mit deinem persönlichen Tresor-Passwort an."}
            </p>
          </div>

          {isSetup && (
            <form onSubmit={createVault} className="login-form">
              <label>Neues Tresor-Passwort</label>
              <input
                type="password"
                value={vaultPassword}
                onChange={e => setVaultPassword(e.target.value)}
                placeholder="Mindestens 12 Zeichen"
                minLength={12}
                required
              />
              <label>Passwort wiederholen</label>
              <input
                type="password"
                value={vaultPasswordConfirm}
                onChange={e => setVaultPasswordConfirm(e.target.value)}
                placeholder="Passwort bestätigen"
                minLength={12}
                required
              />
              {vaultError && <p className="error-message">{vaultError}</p>}
              <button className="primary-button" disabled={vaultBusy}>
                {vaultBusy ? "Tresor wird erstellt ..." : "Tresor erstellen"} <span>→</span>
              </button>
            </form>
          )}

          {!isSetup && vaultMode === "password" && (
            <form onSubmit={unlockVault} className="login-form">
              <label>Tresor-Passwort</label>
              <input
                type="password"
                value={vaultPassword}
                onChange={e => setVaultPassword(e.target.value)}
                placeholder="Dein Tresor-Passwort"
                required
                autoFocus
              />
              {vaultError && <p className="error-message">{vaultError}</p>}
              <button className="primary-button" disabled={vaultBusy}>
                {vaultBusy ? "Tresor wird geöffnet ..." : "Tresor entsperren"} <span>→</span>
              </button>
              <button
                type="button"
                className="secondary-button"
                onClick={() => {
                  setVaultMode("recovery");
                  setVaultError("");
                  setVaultPassword("");
                }}
              >
                Mit Recovery-Code öffnen
              </button>
            </form>
          )}

          {!isSetup && vaultMode === "recovery" && (
            <form onSubmit={unlockWithRecovery} className="login-form">
              <label>Recovery-Code</label>
              <input
                type="text"
                value={recoveryInput}
                onChange={e => setRecoveryInput(e.target.value)}
                placeholder="Recovery-Code eingeben"
                required
              />
              {vaultError && <p className="error-message">{vaultError}</p>}
              <button className="primary-button" disabled={vaultBusy}>
                {vaultBusy ? "Wird geprüft ..." : "Mit Recovery-Code öffnen"} <span>→</span>
              </button>
              <button
                type="button"
                className="secondary-button"
                onClick={() => {
                  setVaultMode("password");
                  setVaultError("");
                  setRecoveryInput("");
                }}
              >
                Zurück zum Passwort
              </button>
            </form>
          )}

          <div className="login-foot">
            <span className="secure-dot" />
            {isSetup ? "Dein Schlüssel bleibt auf deinem Gerät" : "Verschlüsselter persönlicher Zugang"}
          </div>
        </div>
        {renderLoginArt()}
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
            <button
              key={item.id}
              className={`nav-item ${page === item.id ? "active" : ""}`}
              onClick={() => setPage(item.id)}
            >
              <span className="nav-icon">{item.icon}</span>{item.label}
              {item.id === "agent" && overview?.counts.waitingForApproval
                ? <span className="nav-count">{overview.counts.waitingForApproval}</span>
                : null}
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
          <div className="topbar-right">
            <span className="secure-status"><i /> PRIVATER BEREICH</span>
            <div className="top-avatar">{(session.user.email?.[0] ?? "U").toUpperCase()}</div>
          </div>
        </header>

        <div className="page-content">
          <div className="page-heading">
            <div>
              <div className="eyebrow">BLACKFJORD VAULT</div>
              <h1>{page === "dashboard" ? "Willkommen zurück." : current.label}</h1>
              <p>{descriptions[page]}</p>
            </div>
            <div className="date-chip">PERSÖNLICHER VAULT <span>●</span></div>
          </div>

          {page === "dashboard" && (
            <>
              <section className="welcome-banner">
                <div>
                  <span className="banner-kicker">DEIN DIGITALER RÜCKZUGSORT</span>
                  <h2>Deine Daten. Deine Kontrolle.</h2>
                  <p>Ein zentraler Ort für deine privaten Dateien – verschlüsselt gespeichert und nur für dich bestimmt.</p>
                </div>
                <div className="banner-symbol">B<span>✳</span></div>
              </section>

              <div className="section-title"><h2>Dein Bereich</h2><span>ÜBERSICHT</span></div>
              <section className="dashboard-grid">
                <button className="dashboard-card" onClick={() => setPage("files")}>
                  <div className="card-icon">▤</div><span className="card-overline">PERSÖNLICH</span>
                  <h3>Meine Dateien</h3><p>Fotos, Videos und Dokumente verwalten.</p><span className="card-arrow">↗</span>
                </button>
                <button className="dashboard-card" onClick={() => setPage("agent")}>
                  <div className="card-icon agent-icon">✳</div><span className="card-overline">ASSISTENZ</span>
                  <h3>Agent Center</h3><p>Systemprüfungen und Agent-Aufgaben.</p><span className="card-arrow">↗</span>
                </button>
                <button className="dashboard-card" onClick={() => setPage("family")}>
                  <div className="card-icon">♧</div><span className="card-overline">ZUGRIFF</span>
                  <h3>Familie & Benutzer</h3><p>Deine Benutzer und Berechtigungen.</p><span className="card-arrow">↗</span>
                </button>
                <button className="dashboard-card" onClick={() => setPage("storage")}>
                  <div className="card-icon">▣</div><span className="card-overline">INFRASTRUKTUR</span>
                  <h3>Speicher & System</h3><p>Technischer Zustand und Speicherplatz.</p><span className="card-arrow">↗</span>
                </button>
              </section>

              <div className="section-title lower-title"><h2>Systemstatus</h2><span>LIVE-ABFRAGE</span></div>
              <section className="status-panel">
                <div className="status-item">
                  <span className="status-icon">⌁</span>
                  <div><small>ANMELDUNG</small><strong className="status-good">Verbunden</strong></div>
                  <i className="status-check">✓</i>
                </div>
                <div className="status-item">
                  <span className="status-icon">▣</span>
                  <div><small>STORAGE API</small><strong className={apiError ? "status-warn" : "status-good"}>{apiError ? "Nicht erreichbar" : "Wird geprüft"}</strong></div>
                  <i className={apiError ? "status-check warn" : "status-check"}>{apiError ? "!" : "✓"}</i>
                </div>
                <div className="status-item">
                  <span className="status-icon">✳</span>
                  <div><small>AGENT CENTER</small><strong>{overview ? "Verbunden" : apiError ? "Nicht erreichbar" : "Wird geladen"}</strong></div>
                  <i className={overview ? "status-check" : "status-check warn"}>{overview ? "✓" : "!"}</i>
                </div>
              </section>
            </>
          )}

          {page === "agent" && (
            <>
              <section className="welcome-banner agent-banner">
                <div>
                  <span className="banner-kicker">BLACKFJORD SYSTEM AGENT</span>
                  <h2>Ein Assistent für dein Vault.</h2>
                  <p>Der aktuelle Agent kann den Systemzustand und den Speicher prüfen. Weitere persönliche Datei-Funktionen werden später ergänzt.</p>
                </div>
                <div className="banner-symbol">✳</div>
              </section>
              {apiError && <div className="notice error-message">Agent API nicht erreichbar: {apiError}. Ist der lokale Vault-Server gestartet?</div>}
              <div className="section-title"><h2>Aufgabenübersicht</h2><span>SUPABASE LIVE-DATEN</span></div>
              <section className="metrics-grid">
                {[
                  ["Gesamt", overview?.counts.total ?? "—"],
                  ["Wartend", overview?.counts.queued ?? "—"],
                  ["Freigabe nötig", overview?.counts.waitingForApproval ?? "—"],
                  ["Abgeschlossen", overview?.counts.completed ?? "—"]
                ].map(([label, value]) => (
                  <div className="metric-card" key={label}><span>{label}</span><strong>{value}</strong></div>
                ))}
              </section>
              <section className="status-panel agent-info">
                <div><strong>Verfügbare Funktionen</strong><p>Systemstatus prüfen · Speicher analysieren</p></div>
                <span className="available-pill">BEREIT</span>
              </section>
              <p className="muted-note">Aufgaben erstellen, freigeben und ausführen wird als nächster Schritt direkt in dieser Oberfläche ergänzt.</p>
            </>
          )}

          {page === "files" && (
            <section style={{ background: "rgba(255,255,255,0.025)", border: "1px solid rgba(255,255,255,0.09)", borderRadius: 18, padding: 22 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                <div>
                  <span className="eyebrow">VERSCHLÜSSELTER DATEISPEICHER</span>
                  <h2>Meine Dateien</h2>
                  <p className="muted-note">{selectedNode ? `${selectedNode.label} · ${selectedNode.platform} · ${meshNodes.length} Node(s) gefunden` : meshNodes.length ? `${meshNodes.length} Speicher-Node(s) gefunden – keiner online` : "Kein Speicher-Node gefunden"}</p>
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button className="secondary-button" disabled={filesBusy || !directory || !STORAGE_NODE_URL} onClick={createNewFolder}>＋ Ordner</button>
                  <label className="primary-button" style={{ cursor: filesBusy || !directory || !STORAGE_NODE_URL ? "not-allowed" : "pointer", opacity: filesBusy || !directory || !STORAGE_NODE_URL ? 0.5 : 1 }}>
                    Dateien hochladen
                    <input type="file" multiple disabled={filesBusy || !directory || !STORAGE_NODE_URL} style={{ display: "none" }} onChange={event => { void uploadFiles(event.target.files); event.currentTarget.value = ""; }} />
                  </label>
                </div>
              </div>
              {filesLoading && <p className="muted-note">Verbindung und Verzeichnis werden geladen …</p>}
              {filesError && <div className="notice error-message">{filesError}</div>}
              {filesNotice && <div className="notice">{filesNotice}</div>}
              {!STORAGE_NODE_URL && !filesLoading && <div className="notice">Der Speicher-Node ist noch nicht über HTTPS erreichbar. Upload und Download bleiben bis zur Einrichtung des Cloudflare-Tunnels deaktiviert.</div>}
              {directory && STORAGE_NODE_URL && (
                <>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", margin: "16px 0" }}>
                    <button className="secondary-button" disabled={!currentFolderId} onClick={() => {
                      const folder = directory.entries.find(item => item.id === currentFolderId && item.kind === "folder");
                      setCurrentFolderId(folder?.parentId ?? null);
                    }}>← Zurück</button>
                    <button className="secondary-button" onClick={() => setCurrentFolderId(null)}>⌂ Hauptordner</button>
                    <span className="muted-note">{currentFolderId ? directory.entries.find(item => item.id === currentFolderId)?.name : "Alle Dateien"}</span>
                  </div>
                  <div style={{ borderTop: "1px solid rgba(255,255,255,0.1)" }}>
                    {listChildren(directory, currentFolderId).map(entry => (
                      <div key={entry.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "13px 4px", borderBottom: "1px solid rgba(255,255,255,0.07)", flexWrap: "wrap" }}>
                        <span style={{ fontSize: 22 }}>{entry.kind === "folder" ? "📁" : "▤"}</span>
                        <div style={{ flex: 1, minWidth: 100 }}>
                          <strong>{entry.name}</strong>
                          <small className="muted-note" style={{ display: "block" }}>{entry.kind === "folder" ? "Ordner" : `${(entry.size / 1048576).toFixed(2)} MB`}</small>
                        </div>
                        {entry.kind === "folder" && <button className="secondary-button" disabled={filesBusy} onClick={() => setCurrentFolderId(entry.id)}>Öffnen</button>}
                        {entry.kind === "file" && <button className="secondary-button" disabled={filesBusy} onClick={() => void downloadFile(entry)}>Download</button>}
                        <button className="secondary-button" disabled={filesBusy} onClick={() => void renameFileEntry(entry.id, entry.name)}>Umbenennen</button>
                        <button className="secondary-button" disabled={filesBusy} onClick={() => void removeFileEntry(entry.id)}>Löschen</button>
                      </div>
                    ))}
                    {listChildren(directory, currentFolderId).length === 0 && <p className="muted-note" style={{ padding: 20 }}>Dieser Ordner ist noch leer.</p>}
                  </div>
                </>
              )}
            </section>
          )}

          {page !== "dashboard" && page !== "agent" && page !== "files" && (
            <section className="coming-panel">
              <div className="coming-icon">{current.icon}</div>
              <span className="eyebrow">BEREICH VORBEREITET</span>
              <h2>{current.label}</h2>
              <p>{descriptions[page]} Die Oberfläche wird gerade aufgebaut. Bestehende Speicher- und Verschlüsselungsfunktionen bleiben davon unberührt.</p>
              <button className="secondary-button" onClick={() => setPage("dashboard")}>Zur Übersicht zurück</button>
            </section>
          )}

          <footer className="page-footer">
            <span>BLACKFJORD VAULT</span>
            <span>PRIVATE BY DESIGN · VERSION 0.1</span>
          </footer>
        </div>
      </main>
    </div>
  );
}

export default App;
