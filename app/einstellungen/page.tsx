"use client";

import Link from "next/link";
import { useEffect, useState, type CSSProperties, type FormEvent } from "react";
import {
  defaultDashboardSettings,
  getSettingsStorageKey,
  type DashboardSettings,
} from "@/lib/app-settings";

type UserItem = {
  id: string;
  email: string;
  displayName: string | null;
};

function readSettings(userId?: string | null): DashboardSettings {
  if (!userId) return defaultDashboardSettings;
  try {
    const raw = window.localStorage.getItem(getSettingsStorageKey(userId));
    return raw ? { ...defaultDashboardSettings, ...JSON.parse(raw) } : defaultDashboardSettings;
  } catch {
    return defaultDashboardSettings;
  }
}

export default function EinstellungenPage() {
  const [users, setUsers] = useState<UserItem[]>([]);
  const [currentUser, setCurrentUser] = useState<UserItem | null>(null);
  const [settings, setSettings] = useState<DashboardSettings>(defaultDashboardSettings);
  const [message, setMessage] = useState("");

  useEffect(() => {
    async function load() {
      const res = await fetch("/api/users", { cache: "no-store" });
      const data = await res.json();
      setUsers(data.users ?? []);
      setCurrentUser(data.currentUser ?? null);
      setSettings(readSettings(data.currentUser?.id));
    }
    void load();
  }, []);

  function save(e: FormEvent) {
    e.preventDefault();
    if (!currentUser) {
      setMessage("Bitte zuerst auf der Startseite einen Imker auswählen.");
      return;
    }

    window.localStorage.setItem(getSettingsStorageKey(currentUser.id), JSON.stringify(settings));
    setMessage(`Einstellungen für ${currentUser.displayName || currentUser.email} gespeichert.`);
  }

  async function switchUser(userId: string) {
    const res = await fetch("/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId }),
    });
    const data = await res.json();
    if (res.ok) {
      setCurrentUser(data.user);
      setSettings(readSettings(data.user.id));
      setMessage(`Aktiver Imker: ${data.user.displayName || data.user.email}`);
    }
  }

  return (
    <main style={pageStyle}>
      <section style={heroStyle}>
        <div>
          <p style={eyebrowStyle}>Einstellungen</p>
          <h1 style={titleStyle}>Persönliches Dashboard je Imker</h1>
          <p style={subtitleStyle}>
            Hier legt jeder Imker fest, welche Angaben Pflicht sind, was im Dashboard sichtbar ist
            und wie die Spracheingabe bestätigen soll.
          </p>
        </div>
        <Link href="/" style={linkStyle}>Zurück zur Übersicht</Link>
      </section>

      <section style={panelStyle}>
        <h2 style={sectionTitleStyle}>Aktiver Imker</h2>
        {currentUser ? (
          <p style={{ marginTop: 0 }}>
            Aktuell aktiv: <strong>{currentUser.displayName || currentUser.email}</strong>
          </p>
        ) : (
          <p style={{ marginTop: 0 }}>Noch kein Imker ausgewählt.</p>
        )}

        <div style={userListStyle}>
          {users.map((user) => (
            <button key={user.id} type="button" style={userButtonStyle} onClick={() => switchUser(user.id)}>
              {user.displayName || user.email}
            </button>
          ))}
        </div>
      </section>

      <form style={formGridStyle} onSubmit={save}>
        <section style={panelStyle}>
          <h2 style={sectionTitleStyle}>Pflichtangaben</h2>
          <Checkbox label="Volkname muss angegeben werden" checked={settings.requireHiveName} onChange={(checked) => setSettings((prev) => ({ ...prev, requireHiveName: checked }))} />
          <Checkbox label="Standort muss angegeben werden" checked={settings.requireLocation} onChange={(checked) => setSettings((prev) => ({ ...prev, requireLocation: checked }))} />
          <Checkbox label="Durchsichtsdatum muss angegeben werden" checked={settings.requireInspectionDate} onChange={(checked) => setSettings((prev) => ({ ...prev, requireInspectionDate: checked }))} />
          <Checkbox label="Königin muss abgefragt werden" checked={settings.requireQueenSeen} onChange={(checked) => setSettings((prev) => ({ ...prev, requireQueenSeen: checked }))} />
          <Checkbox label="Brutwaben müssen abgefragt werden" checked={settings.requireBroodFrames} onChange={(checked) => setSettings((prev) => ({ ...prev, requireBroodFrames: checked }))} />
          <Checkbox label="Honig- oder Futterwaben müssen abgefragt werden" checked={settings.requireHoneyFrames} onChange={(checked) => setSettings((prev) => ({ ...prev, requireHoneyFrames: checked }))} />
          <Checkbox label="Verhalten muss abgefragt werden" checked={settings.requireTemperament} onChange={(checked) => setSettings((prev) => ({ ...prev, requireTemperament: checked }))} />
          <Checkbox label="Notiz muss abgefragt werden" checked={settings.requireNotes} onChange={(checked) => setSettings((prev) => ({ ...prev, requireNotes: checked }))} />
        </section>

        <section style={panelStyle}>
          <h2 style={sectionTitleStyle}>Dashboard anzeigen</h2>
          <Checkbox label="Standort anzeigen" checked={settings.showLocation} onChange={(checked) => setSettings((prev) => ({ ...prev, showLocation: checked }))} />
          <Checkbox label="Datum der letzten Durchsicht anzeigen" checked={settings.showInspectionDate} onChange={(checked) => setSettings((prev) => ({ ...prev, showInspectionDate: checked }))} />
          <Checkbox label="Brutwaben anzeigen" checked={settings.showBroodFrames} onChange={(checked) => setSettings((prev) => ({ ...prev, showBroodFrames: checked }))} />
          <Checkbox label="Honig- oder Futterwaben anzeigen" checked={settings.showHoneyFrames} onChange={(checked) => setSettings((prev) => ({ ...prev, showHoneyFrames: checked }))} />
          <Checkbox label="Königin anzeigen" checked={settings.showQueenSeen} onChange={(checked) => setSettings((prev) => ({ ...prev, showQueenSeen: checked }))} />
          <Checkbox label="Verhalten anzeigen" checked={settings.showTemperament} onChange={(checked) => setSettings((prev) => ({ ...prev, showTemperament: checked }))} />
          <Checkbox label="Notiz anzeigen" checked={settings.showNotes} onChange={(checked) => setSettings((prev) => ({ ...prev, showNotes: checked }))} />
        </section>

        <section style={panelStyle}>
          <h2 style={sectionTitleStyle}>Spracheingabe</h2>
          <label style={labelStyle}>
            Schlagwort zum Starten des Mikrofons
            <input
              style={inputStyle}
              value={settings.wakeWord}
              onChange={(e) => setSettings((prev) => ({ ...prev, wakeWord: e.target.value }))}
              placeholder="z. B. Voice Hive"
            />
          </label>
          <Checkbox label="Verstandene Daten vorlesen" checked={settings.voiceConfirmation} onChange={(checked) => setSettings((prev) => ({ ...prev, voiceConfirmation: checked }))} />
          <Checkbox label="Vor dem Speichern ausdrückliche Freigabe verlangen" checked={settings.requireVoiceApproval} onChange={(checked) => setSettings((prev) => ({ ...prev, requireVoiceApproval: checked }))} />
          <Checkbox label="Offene Rückfragen laut vorlesen" checked={settings.speakMissingQuestions} onChange={(checked) => setSettings((prev) => ({ ...prev, speakMissingQuestions: checked }))} />
          <Checkbox label="Schlagwort dauerhaft im Hintergrund suchen" checked={settings.continuousWakeWord} onChange={(checked) => setSettings((prev) => ({ ...prev, continuousWakeWord: checked }))} />
          <Checkbox label="Praxis-Hinweise zusätzlich laut vorlesen" checked={settings.autoSpeakHints} onChange={(checked) => setSettings((prev) => ({ ...prev, autoSpeakHints: checked }))} />
          <label style={labelStyle}>
            Standard-Erinnerung in Tagen
            <input
              type="number"
              min="1"
              max="30"
              style={inputStyle}
              value={settings.defaultReminderDays}
              onChange={(e) => setSettings((prev) => ({ ...prev, defaultReminderDays: Number(e.target.value || 3) }))}
            />
          </label>
          <p style={hintStyle}>
            Tipp: Kurze Schlagwörter wie „Voice Hive“ oder „Stockkarte“ werden meist besser erkannt.
          </p>
        </section>

        <section style={{ ...panelStyle, gridColumn: "1 / -1" }}>
          <div style={saveRowStyle}>
            <button type="submit" style={saveButtonStyle}>Einstellungen speichern</button>
            {message ? <span>{message}</span> : null}
          </div>
        </section>
      </form>
    </main>
  );
}

function Checkbox({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label style={checkboxStyle}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

const pageStyle: CSSProperties = {
  maxWidth: 1100,
  margin: "0 auto",
  padding: "32px 20px 64px",
  display: "grid",
  gap: 24,
};

const heroStyle: CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  gap: 18,
  flexWrap: "wrap",
  padding: 28,
  borderRadius: 24,
  background: "linear-gradient(135deg, #eff6ff 0%, #f8fafc 100%)",
  border: "1px solid #dbeafe",
};

const eyebrowStyle: CSSProperties = {
  margin: 0,
  color: "#1d4ed8",
  fontWeight: 700,
  fontSize: 14,
  textTransform: "uppercase",
  letterSpacing: 0.8,
};

const titleStyle: CSSProperties = {
  margin: "8px 0 10px",
  fontSize: 36,
  lineHeight: 1.1,
};

const subtitleStyle: CSSProperties = {
  margin: 0,
  color: "#475569",
  maxWidth: 760,
  fontSize: 17,
  lineHeight: 1.6,
};

const panelStyle: CSSProperties = {
  background: "#fff",
  border: "1px solid #e5e7eb",
  borderRadius: 22,
  padding: 24,
  boxShadow: "0 10px 30px rgba(0,0,0,0.04)",
};

const formGridStyle: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
  gap: 24,
};

const sectionTitleStyle: CSSProperties = {
  marginTop: 0,
  marginBottom: 16,
};

const checkboxStyle: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 10,
  padding: "10px 0",
};

const labelStyle: CSSProperties = {
  display: "grid",
  gap: 8,
  fontWeight: 600,
};

const inputStyle: CSSProperties = {
  width: "100%",
  borderRadius: 14,
  border: "1px solid #d1d5db",
  padding: "12px 14px",
  fontSize: 15,
  background: "#fff",
};

const hintStyle: CSSProperties = {
  marginBottom: 0,
  color: "#6b7280",
};

const saveRowStyle: CSSProperties = {
  display: "flex",
  gap: 16,
  alignItems: "center",
  flexWrap: "wrap",
};

const saveButtonStyle: CSSProperties = {
  border: "none",
  borderRadius: 12,
  padding: "12px 16px",
  background: "#111827",
  color: "#fff",
  fontWeight: 700,
  cursor: "pointer",
};

const userListStyle: CSSProperties = {
  display: "flex",
  gap: 10,
  flexWrap: "wrap",
};

const userButtonStyle: CSSProperties = {
  border: "1px solid #d1d5db",
  borderRadius: 12,
  padding: "10px 14px",
  background: "#fff",
  cursor: "pointer",
};

const linkStyle: CSSProperties = {
  border: "1px solid #d1d5db",
  borderRadius: 12,
  padding: "12px 16px",
  textDecoration: "none",
  color: "#111827",
  fontWeight: 600,
  alignSelf: "start",
};
