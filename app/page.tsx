"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from "react";
import { parseVoiceText } from "@/lib/voice-parser";
import { getMissingQuestions, type RequiredSettings } from "@/lib/clarify";
import { mapQuestionsToDialog, parseShortAnswer, type DialogQuestion } from "@/lib/voice-dialog";
import {
  addPendingAction,
  createActionId,
  type HiveInput,
} from "@/lib/offline-queue";
import { createClient as createSupabaseBrowserClient, isSupabaseAuthEnabled } from "@/lib/supabase/client";
import { useOfflineSync } from "@/hooks/use-offline-sync";
import { Toast, type ToastMessage, type ToastTone } from "@/components/ui/toast";
import {
  defaultDashboardSettings,
  getReminderStorageKey,
  getSettingsStorageKey,
  type DashboardSettings,
} from "@/lib/app-settings";

type HiveListItem = {
  id: string;
  name: string;
  location: string | null;
  createdAt: string;
  updatedAt: string;
  latestInspection: {
    id: string;
    inspectedAt: string;
    broodFrames: number | null;
    honeyFrames: number | null;
    queenSeen: boolean | null;
    temperament: string | null;
    notes: string | null;
  } | null;
};

type UserItem = {
  id: string;
  email: string;
  displayName: string | null;
  hiveCount?: number;
};

type ReminderItem = {
  id: string;
  hiveName: string;
  title: string;
  dueAt: string;
  done: boolean;
};

type FormState = {
  id: string;
  name: string;
  location: string;
  inspectedAt: string;
  broodFrames: string;
  honeyFrames: string;
  queenSeen: "unknown" | "yes" | "no";
  temperament: string;
  notes: string;
};

type ParsedPreview = ReturnType<typeof parseVoiceText>;

type SpeechRecognitionResultLike = {
  0: {
    transcript: string;
  };
};

type SpeechRecognitionEventLike = Event & {
  results: {
    0: SpeechRecognitionResultLike;
  };
};

type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous?: boolean;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

declare global {
  interface Window {
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
    SpeechRecognition?: SpeechRecognitionConstructor;
  }
}

const initialForm: FormState = {
  id: "",
  name: "",
  location: "",
  inspectedAt: "",
  broodFrames: "",
  honeyFrames: "",
  queenSeen: "unknown",
  temperament: "ruhig",
  notes: "",
};

function formatDate(value?: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("de-DE");
}

function buildRequiredSettings(settings: DashboardSettings): RequiredSettings {
  return {
    requireHiveName: settings.requireHiveName,
    requireLocation: settings.requireLocation,
    requireInspectionDate: settings.requireInspectionDate,
    requireQueenSeen: settings.requireQueenSeen,
    requireBroodFrames: settings.requireBroodFrames,
    requireHoneyFrames: settings.requireHoneyFrames,
    requireTemperament: settings.requireTemperament,
    requireNotes: settings.requireNotes,
  };
}

function safeSpeak(text: string) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "de-DE";
  window.speechSynthesis.speak(utterance);
}

function addDaysIso(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString();
}

function buildPracticeHints(payload: {
  broodFrames?: number;
  honeyFrames?: number;
  queenSeen?: boolean;
  temperament?: string;
  notes?: string;
}) {
  const hints: string[] = [];
  if (payload.honeyFrames !== undefined && payload.honeyFrames <= 2) {
    hints.push("Futter knapp – bitte bald wieder prüfen.");
  }
  if (payload.queenSeen === false) {
    hints.push("Königin nicht gesehen – zeitnahe Kontroll-Durchsicht empfohlen.");
  }
  if ((payload.temperament || "").toLowerCase().includes("aggressiv")) {
    hints.push("Volk wirkt aggressiv – Schutzkleidung und ruhiges Arbeiten einplanen.");
  }
  if (payload.broodFrames !== undefined && payload.broodFrames <= 2) {
    hints.push("Wenig Brut – Entwicklung in den nächsten Tagen erneut prüfen.");
  }
  if ((payload.notes || "").toLowerCase().includes("schwarm")) {
    hints.push("Schwarmhinweis erkannt – Weiselzellen und Platzangebot prüfen.");
  }
  return hints;
}

export default function Home() {
  const [voiceText, setVoiceText] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [isWakeWordMode, setIsWakeWordMode] = useState(false);
  const [hives, setHives] = useState<HiveListItem[]>([]);
  const [users, setUsers] = useState<UserItem[]>([]);
  const [currentUser, setCurrentUser] = useState<UserItem | null>(null);
  const [settings, setSettings] = useState<DashboardSettings>(defaultDashboardSettings);
  const [isLoading, setIsLoading] = useState(false);
  const [isUserLoading, setIsUserLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isCreatingUser, setIsCreatingUser] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [form, setForm] = useState<FormState>(initialForm);
  const [preview, setPreview] = useState<ParsedPreview | null>(null);
  const [missingQuestions, setMissingQuestions] = useState<string[]>([]);
  const [selectedUserId, setSelectedUserId] = useState("");
  const [newUserName, setNewUserName] = useState("");
  const [newUserEmail, setNewUserEmail] = useState("");
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [voiceApproved, setVoiceApproved] = useState(false);
  const [dialogQuestions, setDialogQuestions] = useState<DialogQuestion[]>([]);
  const [activeQuestion, setActiveQuestion] = useState<DialogQuestion | null>(null);
  const [dialogAnswer, setDialogAnswer] = useState("");
  const [isAnswerListening, setIsAnswerListening] = useState(false);
  const [isAutoDialogMode, setIsAutoDialogMode] = useState(false);
  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [practiceHints, setPracticeHints] = useState<string[]>([]);
  const [authMode, setAuthMode] = useState<"legacy" | "supabase">("legacy");
  const [authTab, setAuthTab] = useState<"login" | "register" | "magic">("login");
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [registerName, setRegisterName] = useState("");
  const [registerEmail, setRegisterEmail] = useState("");
  const [registerPassword, setRegisterPassword] = useState("");
  const [magicEmail, setMagicEmail] = useState("");
  const [authBusy, setAuthBusy] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const keepWakeWordAliveRef = useRef(false);

  const { isOnline, pendingCount, isSyncing, manualSync, refreshPendingCount } =
    useOfflineSync();
  const authEnabled = isSupabaseAuthEnabled();
  const supabase = useMemo(() => (authEnabled ? createSupabaseBrowserClient() : null), [authEnabled]);

  const requiredSettings = useMemo(() => buildRequiredSettings(settings), [settings]);
  const totalHives = hives.length;

  const latestInspectionDate = useMemo(() => {
    const latest = hives
      .map((hive) => hive.latestInspection?.inspectedAt)
      .filter(Boolean)
      .sort()
      .at(-1);

    return latest ? formatDate(latest) : "—";
  }, [hives]);

  const dueReminders = useMemo(
    () => reminders.filter((item) => !item.done).sort((a, b) => a.dueAt.localeCompare(b.dueAt)),
    [reminders]
  );

  const dashboardStats = useMemo(() => {
    const aggressiveCount = hives.filter((hive) =>
      (hive.latestInspection?.temperament || "").toLowerCase().includes("aggressiv")
    ).length;
    const queenMissingCount = hives.filter((hive) => hive.latestInspection?.queenSeen === false).length;
    const lowFoodCount = hives.filter((hive) => (hive.latestInspection?.honeyFrames ?? 99) <= 2).length;
    return { aggressiveCount, queenMissingCount, lowFoodCount };
  }, [hives]);

  const pushToast = useCallback((text: string, tone: ToastTone = "info") => {
    setToast({ id: Date.now(), text, tone });
  }, []);

  const loadUsers = useCallback(async () => {
    try {
      setIsUserLoading(true);
      const res = await fetch("/api/users", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        pushToast(data.error || "Imker konnten nicht geladen werden.", "error");
        return;
      }
      setUsers(data.users ?? []);
      setCurrentUser(data.currentUser ?? null);
      setSelectedUserId(data.currentUser?.id ?? data.users?.[0]?.id ?? "");
      setAuthMode(data.authMode === "supabase" ? "supabase" : "legacy");
    } catch {
      pushToast("Imker konnten nicht geladen werden.", "error");
    } finally {
      setIsUserLoading(false);
    }
  }, [pushToast]);

  const loadHives = useCallback(async () => {
    if (!currentUser) {
      setHives([]);
      return;
    }

    try {
      setIsLoading(true);
      const res = await fetch("/api/voelker", { cache: "no-store" });
      const data = await res.json();

      if (!res.ok) {
        pushToast(data.error || "Völker konnten nicht geladen werden.", "error");
        return;
      }

      setHives(data);
    } catch {
      pushToast("Völker konnten nicht geladen werden.", "error");
    } finally {
      setIsLoading(false);
    }
  }, [currentUser, pushToast]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  useEffect(() => {
    if (!supabase) return;

    const syncUser = async () => {
      try {
        const { data } = await supabase.auth.getUser();
        if (data.user) {
          await fetch("/api/auth/sync", { method: "POST" });
          await loadUsers();
        }
      } catch {
        // ignore
      }
    };

    void syncUser();

    const { data: listener } = supabase.auth.onAuthStateChange(async (event) => {
      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "USER_UPDATED") {
        await fetch("/api/auth/sync", { method: "POST" });
        await loadUsers();
      }
      if (event === "SIGNED_OUT") {
        await loadUsers();
      }
    });

    return () => {
      listener.subscription.unsubscribe();
    };
  }, [supabase, loadUsers]);

  useEffect(() => {
    if (!currentUser) {
      setSettings(defaultDashboardSettings);
      setHives([]);
      return;
    }

    try {
      const raw = window.localStorage.getItem(getSettingsStorageKey(currentUser.id));
      if (!raw) {
        setSettings(defaultDashboardSettings);
      } else {
        setSettings({ ...defaultDashboardSettings, ...JSON.parse(raw) });
      }
    } catch {
      setSettings(defaultDashboardSettings);
    }

    try {
      const rawReminders = window.localStorage.getItem(getReminderStorageKey(currentUser.id));
      setReminders(rawReminders ? JSON.parse(rawReminders) : []);
    } catch {
      setReminders([]);
    }

    void loadHives();
  }, [currentUser, loadHives]);


  function persistReminders(nextReminders: ReminderItem[]) {
    setReminders(nextReminders);
    if (!currentUser) return;
    window.localStorage.setItem(getReminderStorageKey(currentUser.id), JSON.stringify(nextReminders));
  }

  function createReminder(hiveName: string, title: string, days = settings.defaultReminderDays) {
    const nextReminder: ReminderItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      hiveName,
      title,
      dueAt: addDaysIso(days),
      done: false,
    };
    const nextReminders = [...reminders, nextReminder];
    persistReminders(nextReminders);
    pushToast(`Erinnerung angelegt: ${title}`, "success");
  }

  function toggleReminderDone(id: string) {
    const nextReminders = reminders.map((item) =>
      item.id === id ? { ...item, done: !item.done } : item
    );
    persistReminders(nextReminders);
  }

  function removeReminder(id: string) {
    persistReminders(reminders.filter((item) => item.id !== id));
  }

  function buildPayload(): HiveInput {
    return {
      name: form.name.trim(),
      location: form.location.trim() || undefined,
      inspectedAt: form.inspectedAt || new Date().toISOString(),
      broodFrames: form.broodFrames ? Number(form.broodFrames) : undefined,
      honeyFrames: form.honeyFrames ? Number(form.honeyFrames) : undefined,
      queenSeen:
        form.queenSeen === "unknown" ? undefined : form.queenSeen === "yes",
      temperament: form.temperament.trim() || undefined,
      notes: form.notes.trim() || undefined,
    };
  }

  function buildDialogQuestions(questions: string[], requireApproval = false) {
    const mapped = mapQuestionsToDialog(questions);
    return requireApproval
      ? [{ key: "approval", text: "Soll ich diese Angaben übernehmen?" } as DialogQuestion, ...mapped]
      : mapped;
  }

  function setDialogFromQuestions(questions: string[], requireApproval = false) {
    const next = buildDialogQuestions(questions, requireApproval);
    setDialogQuestions(next);
    setActiveQuestion(next[0] ?? null);
    return next;
  }

  function recalcMissingQuestions(candidate: ParsedPreview | null, activeForm?: FormState) {
    const source = activeForm ?? form;
    const questions = getMissingQuestions(
      {
        name: candidate?.name ?? source.name,
        location: candidate?.location ?? source.location,
        inspectedAt: candidate?.inspectedAt ?? source.inspectedAt,
        queenSeen:
          candidate?.queenSeen ??
          (source.queenSeen === "unknown" ? undefined : source.queenSeen === "yes"),
        broodFrames:
          candidate?.broodFrames ?? (source.broodFrames ? Number(source.broodFrames) : undefined),
        honeyFrames:
          candidate?.honeyFrames ?? (source.honeyFrames ? Number(source.honeyFrames) : undefined),
        temperament: candidate?.temperament ?? source.temperament,
        notes: candidate?.notes ?? source.notes,
      },
      requiredSettings
    );
    setMissingQuestions(questions);
    return questions;
  }

  function getOpenDialogQuestions(nextForm?: FormState, parsed?: ParsedPreview | null) {
    const questions = getMissingQuestions(
      {
        name: parsed?.name ?? nextForm?.name ?? form.name,
        location: parsed?.location ?? nextForm?.location ?? form.location,
        inspectedAt: parsed?.inspectedAt ?? nextForm?.inspectedAt ?? form.inspectedAt,
        queenSeen:
          parsed?.queenSeen ??
          ((nextForm?.queenSeen ?? form.queenSeen) === "unknown"
            ? undefined
            : (nextForm?.queenSeen ?? form.queenSeen) === "yes"),
        broodFrames:
          parsed?.broodFrames ??
          ((nextForm?.broodFrames ?? form.broodFrames) ? Number(nextForm?.broodFrames ?? form.broodFrames) : undefined),
        honeyFrames:
          parsed?.honeyFrames ??
          ((nextForm?.honeyFrames ?? form.honeyFrames) ? Number(nextForm?.honeyFrames ?? form.honeyFrames) : undefined),
        temperament: parsed?.temperament ?? nextForm?.temperament ?? form.temperament,
        notes: parsed?.notes ?? nextForm?.notes ?? form.notes,
      },
      requiredSettings
    );

    setMissingQuestions(questions);
    return questions;
  }

  function buildConfirmationText(parsed: ParsedPreview) {
    const parts = [
      parsed.name || form.name || "Volk unbekannt",
      parsed.location || form.location ? `am Stand ${parsed.location || form.location}` : "",
      parsed.broodFrames !== undefined || form.broodFrames
        ? `${parsed.broodFrames ?? form.broodFrames} Brutwaben`
        : "",
      parsed.honeyFrames !== undefined || form.honeyFrames
        ? `${parsed.honeyFrames ?? form.honeyFrames} Honig- oder Futterwaben`
        : "",
      parsed.queenSeen === true
        ? "Königin gesehen"
        : parsed.queenSeen === false
        ? "Königin nicht gesehen"
        : "",
      parsed.temperament || form.temperament ? `Verhalten ${parsed.temperament || form.temperament}` : "",
      parsed.notes ? `Notiz ${parsed.notes}` : "",
    ].filter(Boolean);

    return `Ich habe verstanden: ${parts.join(", ")}. Bitte prüfen und freigeben.`;
  }

  function applyVoicePreview(parsed: ParsedPreview) {
    const nextForm = {
      ...form,
      name: parsed.name ?? form.name,
      location: parsed.location ?? form.location,
      inspectedAt: parsed.inspectedAt ?? form.inspectedAt,
      broodFrames:
        parsed.broodFrames !== undefined ? String(parsed.broodFrames) : form.broodFrames,
      honeyFrames:
        parsed.honeyFrames !== undefined ? String(parsed.honeyFrames) : form.honeyFrames,
      queenSeen:
        parsed.queenSeen === undefined
          ? form.queenSeen
          : parsed.queenSeen
          ? "yes"
          : "no",
      temperament: parsed.temperament ?? form.temperament,
      notes: parsed.notes ?? form.notes,
    } satisfies FormState;

    setForm(nextForm);
    setPreview(parsed);
    setVoiceApproved(false);
    const hints = buildPracticeHints({
      broodFrames: parsed.broodFrames ?? (nextForm.broodFrames ? Number(nextForm.broodFrames) : undefined),
      honeyFrames: parsed.honeyFrames ?? (nextForm.honeyFrames ? Number(nextForm.honeyFrames) : undefined),
      queenSeen: parsed.queenSeen ?? (nextForm.queenSeen === "unknown" ? undefined : nextForm.queenSeen === "yes"),
      temperament: parsed.temperament ?? nextForm.temperament,
      notes: parsed.notes ?? nextForm.notes,
    });
    setPracticeHints(hints);
    const questions = recalcMissingQuestions(parsed, nextForm);
    const requireApproval = settings.requireVoiceApproval;
    const dialog = setDialogFromQuestions(questions, requireApproval);

    if (settings.voiceConfirmation) {
      safeSpeak(buildConfirmationText(parsed));
    }

    if (settings.speakMissingQuestions) {
      window.setTimeout(() => {
        if (dialog[0]) {
          safeSpeak(dialog[0].text);
        } else if (requireApproval) {
          safeSpeak("Soll ich jetzt speichern?");
          setActiveQuestion({ key: "saveConfirm", text: "Soll ich jetzt speichern?" });
        }
      }, settings.voiceConfirmation ? 1600 : 300);
    }

    if (settings.autoSpeakHints && hints.length > 0) {
      window.setTimeout(() => safeSpeak(`Hinweis: ${hints[0]}`), settings.voiceConfirmation ? 2800 : 800);
    }
  }

  function handleVoiceEvaluation() {
    if (!voiceText.trim()) {
      pushToast("Bitte zuerst etwas sprechen oder eingeben.", "error");
      return;
    }

    const parsed = parseVoiceText(voiceText);
    applyVoicePreview(parsed);
    pushToast("Sprachtext analysiert. Prüfe den Vorschlag unten.", "success");
  }

  function withRecognition(onResult: (transcript: string) => void) {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;

    if (!Recognition) {
      pushToast("Spracherkennung wird in diesem Browser nicht unterstützt.", "error");
      return null;
    }

    const recognition = new Recognition();
    recognition.lang = "de-DE";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onstart = () => setIsListening(true);
    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      const transcript = event.results[0][0].transcript;
      onResult(transcript);
    };
    recognition.onerror = () => {
      setIsListening(false);
      setIsWakeWordMode(false);
      pushToast("Spracherkennung fehlgeschlagen.", "error");
    };
    recognition.onend = () => setIsListening(false);
    recognitionRef.current = recognition;
    return recognition;
  }

  function startMic() {
    const recognition = withRecognition((transcript) => {
      setVoiceText(transcript);
      const parsed = parseVoiceText(transcript);
      applyVoicePreview(parsed);
      setIsAutoDialogMode(true);
      pushToast("Gesprochene Daten übernommen. Du kannst die Rückfragen jetzt direkt beantworten.", "success");
    });

    recognition?.start();
  }

  function startWakeWordMode() {
    const wakeWord = settings.wakeWord.trim().toLowerCase();
    if (!wakeWord) {
      pushToast("Bitte zuerst auf der Einstellungsseite ein Schlagwort setzen.", "error");
      return;
    }

    const recognition = withRecognition((transcript) => {
      if (!transcript.toLowerCase().includes(wakeWord)) {
        pushToast(`Schlagwort \"${settings.wakeWord}\" nicht erkannt.`, "info");
        setIsWakeWordMode(false);
        return;
      }

      safeSpeak("Schlagwort erkannt. Bitte jetzt die Durchsicht sprechen.");
      setIsWakeWordMode(false);
      const dictation = withRecognition((spokenText) => {
        setVoiceText(spokenText);
        const parsed = parseVoiceText(spokenText);
        applyVoicePreview(parsed);
        pushToast("Spracherkennung abgeschlossen. Bitte speichern oder ergänzen.", "success");
      });
      dictation?.start();
    });

    if (!recognition) return;

    setIsWakeWordMode(true);
    recognition.start();
    pushToast(`Warte auf Schlagwort \"${settings.wakeWord}\".`, "info");
  }

  function stopMic() {
    keepWakeWordAliveRef.current = false;
    recognitionRef.current?.stop();
    setIsListening(false);
    setIsWakeWordMode(false);
    window.speechSynthesis?.cancel();
  }

  async function saveCurrentPayload() {
    if (!currentUser) {
      pushToast("Bitte zuerst einen Imker auswählen.", "error");
      return;
    }

    if (!form.name.trim()) {
      pushToast("Bitte einen Volk-Namen eingeben.", "error");
      return;
    }

    if (preview && settings.requireVoiceApproval && !voiceApproved) {
      pushToast("Bitte die verstandenen Sprachdaten zuerst freigeben.", "error");
      return;
    }

    const openQuestions = recalcMissingQuestions(preview);
    if (openQuestions.length > 0) {
      pushToast("Es fehlen noch Pflichtangaben. Bitte ergänze diese zuerst.", "error");
      setDialogFromQuestions(openQuestions, preview !== null && settings.requireVoiceApproval && !voiceApproved);
      return;
    }

    const payload = buildPayload();
    const nextHints = buildPracticeHints(payload);
    setPracticeHints(nextHints);
    setIsSaving(true);

    try {
      const res = await fetch(isEditing ? `/api/voelker/${form.id}` : "/api/voelker", {
        method: isEditing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Speichern fehlgeschlagen.");

      setForm(initialForm);
      setVoiceText("");
      setPreview(null);
      setMissingQuestions([]);
      setVoiceApproved(false);
      setDialogQuestions([]);
      setActiveQuestion(null);
      setDialogAnswer("");
      setIsAutoDialogMode(false);
      setIsEditing(false);
      await Promise.all([loadHives(), loadUsers()]);
      refreshPendingCount();
      if (payload.honeyFrames !== undefined && payload.honeyFrames <= 2) {
        createReminder(payload.name, "Futterstand prüfen", Math.max(1, settings.defaultReminderDays));
      }
      if (payload.queenSeen === false) {
        createReminder(payload.name, "Königin erneut kontrollieren", Math.max(1, settings.defaultReminderDays));
      }
      pushToast("Gespeichert.", "success");
      safeSpeak("Gespeichert.");
    } catch {
      if (isEditing) {
        addPendingAction({ id: createActionId(), type: "update", hiveId: form.id, payload, createdAt: Date.now() });
      } else {
        addPendingAction({ id: createActionId(), type: "create", payload, createdAt: Date.now() });
      }

      setForm(initialForm);
      setVoiceText("");
      setPreview(null);
      setMissingQuestions([]);
      setVoiceApproved(false);
      setDialogQuestions([]);
      setActiveQuestion(null);
      setDialogAnswer("");
      setIsAutoDialogMode(false);
      setIsEditing(false);
      refreshPendingCount();
      pushToast("Offline gespeichert. Wird später synchronisiert.", "info");
      safeSpeak("Offline gespeichert und für später vorgemerkt.");
    } finally {
      setIsSaving(false);
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    await saveCurrentPayload();
  }

  function editHive(hive: HiveListItem) {
    const latest = hive.latestInspection;
    const nextForm = {
      id: hive.id,
      name: hive.name,
      location: hive.location ?? "",
      inspectedAt: latest?.inspectedAt?.slice(0, 10) ?? "",
      broodFrames: latest?.broodFrames?.toString() ?? "",
      honeyFrames: latest?.honeyFrames?.toString() ?? "",
      queenSeen:
        latest?.queenSeen === true ? "yes" : latest?.queenSeen === false ? "no" : "unknown",
      temperament: latest?.temperament ?? "ruhig",
      notes: latest?.notes ?? "",
    } satisfies FormState;

    setForm(nextForm);
    setPreview(null);
    setVoiceApproved(true);
    recalcMissingQuestions(null, nextForm);
    setIsEditing(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function deleteHive(id: string) {
    const confirmed = window.confirm("Dieses Volk wirklich löschen?");
    if (!confirmed) return;

    try {
      const res = await fetch(`/api/voelker/${id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Löschen fehlgeschlagen.");
      await Promise.all([loadHives(), loadUsers()]);
      pushToast("Volk gelöscht.", "success");
    } catch {
      addPendingAction({ id: createActionId(), type: "delete", hiveId: id, createdAt: Date.now() });
      refreshPendingCount();
      setHives((prev) => prev.filter((item) => item.id !== id));
      pushToast("Löschvorgang offline vorgemerkt.", "info");
    }
  }

  async function handlePasswordLogin(e: FormEvent) {
    e.preventDefault();
    if (!supabase) {
      pushToast("Supabase Login ist noch nicht eingerichtet.", "error");
      return;
    }

    try {
      setAuthBusy(true);
      const { error } = await supabase.auth.signInWithPassword({
        email: loginEmail.trim(),
        password: loginPassword,
      });

      if (error) {
        pushToast(error.message || "Anmeldung fehlgeschlagen.", "error");
        return;
      }

      await fetch("/api/auth/sync", { method: "POST" });
      setLoginPassword("");
      await loadUsers();
      pushToast("Anmeldung erfolgreich.", "success");
    } catch {
      pushToast("Anmeldung fehlgeschlagen.", "error");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    if (!supabase) {
      pushToast("Supabase Login ist noch nicht eingerichtet.", "error");
      return;
    }

    try {
      setAuthBusy(true);
      const redirectTo = `${window.location.origin}/auth/callback`;
      const { data, error } = await supabase.auth.signUp({
        email: registerEmail.trim(),
        password: registerPassword,
        options: {
          emailRedirectTo: redirectTo,
          data: { display_name: registerName.trim() },
        },
      });

      if (error) {
        pushToast(error.message || "Registrierung fehlgeschlagen.", "error");
        return;
      }

      if (data.session) {
        await fetch("/api/auth/sync", { method: "POST" });
        await loadUsers();
        pushToast("Konto erstellt und angemeldet.", "success");
      } else {
        pushToast("Konto angelegt. Bitte E-Mail bestätigen und danach erneut öffnen.", "success");
      }

      setRegisterPassword("");
    } catch {
      pushToast("Registrierung fehlgeschlagen.", "error");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleMagicLink(e: FormEvent) {
    e.preventDefault();
    if (!supabase) {
      pushToast("Supabase Login ist noch nicht eingerichtet.", "error");
      return;
    }

    try {
      setAuthBusy(true);
      const redirectTo = `${window.location.origin}/auth/callback`;
      const { error } = await supabase.auth.signInWithOtp({
        email: magicEmail.trim(),
        options: { emailRedirectTo: redirectTo },
      });

      if (error) {
        pushToast(error.message || "Magic Link konnte nicht gesendet werden.", "error");
        return;
      }

      pushToast("Magic Link wurde per E-Mail verschickt.", "success");
    } catch {
      pushToast("Magic Link konnte nicht gesendet werden.", "error");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleSignOut() {
    if (!supabase) return;
    try {
      setAuthBusy(true);
      const { error } = await supabase.auth.signOut();
      if (error) {
        pushToast(error.message || "Abmelden fehlgeschlagen.", "error");
        return;
      }
      setCurrentUser(null);
      setHives([]);
      await loadUsers();
      pushToast("Abgemeldet.", "success");
    } catch {
      pushToast("Abmelden fehlgeschlagen.", "error");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleSelectUser() {
    if (!selectedUserId) {
      pushToast("Bitte einen Imker auswählen.", "error");
      return;
    }

    const res = await fetch("/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: selectedUserId }),
    });
    const data = await res.json();
    if (!res.ok) {
      pushToast(data.error || "Imkerwechsel fehlgeschlagen.", "error");
      return;
    }
    setCurrentUser(data.user);
    pushToast(`Aktiver Imker: ${data.user.displayName || data.user.email}`, "success");
    setForm(initialForm);
    setPreview(null);
    setVoiceApproved(false);
    setMissingQuestions([]);
  }

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    try {
      setIsCreatingUser(true);
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: newUserName, email: newUserEmail }),
      });
      const data = await res.json();
      if (!res.ok) {
        pushToast(data.error || "Imker konnte nicht angelegt werden.", "error");
        return;
      }
      setNewUserName("");
      setNewUserEmail("");
      setCurrentUser(data.user);
      setVoiceApproved(false);
      await loadUsers();
      pushToast("Imker angelegt und aktiviert.", "success");
    } finally {
      setIsCreatingUser(false);
    }
  }

  const dashboardVisible = {
    location: settings.showLocation,
    inspectedAt: settings.showInspectionDate,
    broodFrames: settings.showBroodFrames,
    honeyFrames: settings.showHoneyFrames,
    queenSeen: settings.showQueenSeen,
    temperament: settings.showTemperament,
    notes: settings.showNotes,
  };

  function applyQuickAnswer(question: string) {
    let nextForm = form;

    if (question.includes("Königin")) {
      nextForm = { ...nextForm, queenSeen: "yes" };
    } else if (question.includes("Verhalten")) {
      nextForm = { ...nextForm, temperament: "ruhig" };
    } else if (question.includes("Datum")) {
      nextForm = { ...nextForm, inspectedAt: new Date().toISOString().slice(0, 10) };
    } else if (question.includes("Notiz")) {
      nextForm = {
        ...nextForm,
        notes: [nextForm.notes, "Weitere Beobachtung ergänzt"].filter(Boolean).join(". "),
      };
    }

    setForm(nextForm);
    setVoiceApproved(false);
    recalcMissingQuestions(preview, nextForm);
  }

  function approveVoicePreview() {
    setVoiceApproved(true);
    const questions = getOpenDialogQuestions();
    const nextDialog = setDialogFromQuestions(questions, false);
    pushToast("Sprachdaten freigegeben. Jetzt kann gespeichert werden.", "success");
    if (settings.voiceConfirmation) {
      if (nextDialog[0]) {
        safeSpeak(`Danke. ${nextDialog[0].text}`);
      } else {
        safeSpeak("Danke. Soll ich jetzt speichern?");
        setActiveQuestion({ key: "saveConfirm", text: "Soll ich jetzt speichern?" });
      }
    }
  }

  function applyDialogAnswer(answerText: string) {
    if (!activeQuestion) return;

    const parsed = parseShortAnswer(activeQuestion.key, answerText);
    if (!parsed.understood) {
      pushToast("Die Antwort wurde nicht sicher verstanden. Bitte kurz anders formulieren.", "error");
      safeSpeak("Das habe ich noch nicht sicher verstanden. Bitte kurz anders formulieren.");
      return;
    }

    if (activeQuestion.key === "approval") {
      if (parsed.value === true) {
        setVoiceApproved(true);
        const questions = getOpenDialogQuestions();
        const nextDialog = setDialogFromQuestions(questions, false);
        if (nextDialog[0]) {
          safeSpeak(nextDialog[0].text);
        } else {
          setActiveQuestion({ key: "saveConfirm", text: "Soll ich jetzt speichern?" });
          safeSpeak("Soll ich jetzt speichern?");
        }
      } else {
        setVoiceApproved(false);
        setIsAutoDialogMode(false);
        setActiveQuestion(null);
        setDialogQuestions([]);
        pushToast("Freigabe abgebrochen. Bitte die Felder prüfen oder erneut sprechen.", "info");
      }
      setDialogAnswer("");
      return;
    }

    if (activeQuestion.key === "saveConfirm") {
      setDialogAnswer("");
      if (parsed.value === true) {
        void saveCurrentPayload();
      } else {
        pushToast("Speichern abgebrochen. Du kannst die Felder weiter bearbeiten.", "info");
        safeSpeak("In Ordnung. Du kannst die Felder weiter bearbeiten.");
      }
      return;
    }

    const nextForm = { ...form };
    switch (activeQuestion.key) {
      case "hiveName":
        nextForm.name = String(parsed.value ?? "");
        break;
      case "location":
        nextForm.location = String(parsed.value ?? "");
        break;
      case "inspectionDate":
        nextForm.inspectedAt = String(parsed.value ?? "");
        break;
      case "queenSeen":
        nextForm.queenSeen = parsed.value === true ? "yes" : "no";
        break;
      case "broodFrames":
        nextForm.broodFrames = String(parsed.value ?? "");
        break;
      case "honeyFrames":
        nextForm.honeyFrames = String(parsed.value ?? "");
        break;
      case "temperament":
        nextForm.temperament = String(parsed.value ?? "ruhig");
        break;
      case "notes":
        nextForm.notes = [nextForm.notes, String(parsed.value ?? "")].filter(Boolean).join(nextForm.notes ? ". " : "");
        break;
    }

    setForm(nextForm);
    const remaining = getOpenDialogQuestions(nextForm, preview);
    const nextDialog = setDialogFromQuestions(remaining, false);
    setDialogAnswer("");

    if (nextDialog[0]) {
      safeSpeak(nextDialog[0].text);
    } else {
      setActiveQuestion({ key: "saveConfirm", text: "Soll ich jetzt speichern?" });
      safeSpeak("Danke. Soll ich jetzt speichern?");
    }
  }

  function startAnswerMic() {
    const recognition = withRecognition((transcript) => {
      setDialogAnswer(transcript);
      setIsAnswerListening(false);
      applyDialogAnswer(transcript);
    });
    if (!recognition) return;
    recognition.onstart = () => setIsAnswerListening(true);
    recognition.onend = () => setIsAnswerListening(false);
    recognition.start();
  }

  return (
    <main style={pageStyle}>
      <Toast message={toast} onDismiss={() => setToast(null)} />

      <section style={heroStyle}>
        <div>
          <p style={eyebrowStyle}>VoiceHive</p>
          <h1 style={titleStyle}>Digitale Stockkarte für mehrere Imker</h1>
          <p style={subtitleStyle}>
            Jeder Imker sieht nur seine eigenen Völker. Spracheingabe, Rückfragen bei
            fehlenden Pflichtangaben und ein anpassbares Dashboard sind jetzt direkt in
            der App verfügbar.
          </p>
        </div>

        <div style={statsGridStyle}>
          <div style={statCardStyle}>
            <span style={statLabelStyle}>Aktiver Imker</span>
            <strong style={statValueStyle}>{currentUser?.displayName || "Noch nicht gewählt"}</strong>
          </div>
          <div style={statCardStyle}>
            <span style={statLabelStyle}>Völker</span>
            <strong style={statValueStyle}>{currentUser ? totalHives : 0}</strong>
          </div>
          <div style={statCardStyle}>
            <span style={statLabelStyle}>Letzte Durchsicht</span>
            <strong style={statValueStyle}>{currentUser ? latestInspectionDate : "—"}</strong>
          </div>
          <div style={statCardStyle}>
            <span style={statLabelStyle}>Erinnerungen offen</span>
            <strong style={statValueStyle}>{currentUser ? dueReminders.length : 0}</strong>
          </div>
          <div style={statCardStyle}>
            <span style={statLabelStyle}>Königin nicht gesehen</span>
            <strong style={statValueStyle}>{currentUser ? dashboardStats.queenMissingCount : 0}</strong>
          </div>
          <div style={statCardStyle}>
            <span style={statLabelStyle}>Aggressive Völker</span>
            <strong style={statValueStyle}>{currentUser ? dashboardStats.aggressiveCount : 0}</strong>
          </div>
          <div style={statCardStyle}>
            <span style={statLabelStyle}>Niedriger Futterstand</span>
            <strong style={statValueStyle}>{currentUser ? dashboardStats.lowFoodCount : 0}</strong>
          </div>
          <div style={statCardStyle}>
            <span style={statLabelStyle}>Sync-Status</span>
            <strong style={statValueStyle}>{isOnline ? "Online" : "Offline"}</strong>
          </div>
        </div>
      </section>

      <section style={panelStyle}>
        <div style={listHeaderStyle}>
          <h2 style={panelTitleStyle}>{authMode === "supabase" ? "Sicher anmelden" : "Imker auswählen"}</h2>
          <a href="/einstellungen" style={linkButtonStyle}>Einstellungen öffnen</a>
        </div>

        {authMode === "supabase" ? (
          currentUser ? (
            <div style={userGridStyle}>
              <div style={subPanelStyle}>
                <strong>Angemeldet als</strong>
                <div>{currentUser.displayName || currentUser.email}</div>
                <div style={helperTextStyle}>{currentUser.email}</div>
                <button
                  type="button"
                  style={secondaryButtonStyle}
                  onClick={handleSignOut}
                  disabled={authBusy}
                >
                  {authBusy ? "Abmelden..." : "Abmelden"}
                </button>
              </div>

              <div style={subPanelStyle}>
                <strong>Was neu ist</strong>
                <p style={{ margin: 0, lineHeight: 1.5 }}>
                  Jeder Imker meldet sich jetzt mit eigener E-Mail und eigenem Passwort oder per
                  Magic Link an. Dadurch sieht jeder nur noch seine eigenen Völker.
                </p>
              </div>
            </div>
          ) : (
            <div style={userGridStyle}>
              <div style={subPanelStyle}>
                <div style={buttonRowStyle}>
                  <button
                    type="button"
                    style={authTab === "login" ? primaryButtonStyle : secondaryButtonStyle}
                    onClick={() => setAuthTab("login")}
                  >
                    Anmelden
                  </button>
                  <button
                    type="button"
                    style={authTab === "register" ? primaryButtonStyle : secondaryButtonStyle}
                    onClick={() => setAuthTab("register")}
                  >
                    Registrieren
                  </button>
                  <button
                    type="button"
                    style={authTab === "magic" ? primaryButtonStyle : secondaryButtonStyle}
                    onClick={() => setAuthTab("magic")}
                  >
                    Magic Link
                  </button>
                </div>

                {authTab === "login" ? (
                  <form onSubmit={handlePasswordLogin} style={{ display: "grid", gap: 12 }}>
                    <input
                      style={inputStyle}
                      placeholder="E-Mail-Adresse"
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                    />
                    <input
                      style={inputStyle}
                      type="password"
                      placeholder="Passwort"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                    />
                    <button type="submit" style={primaryButtonStyle} disabled={authBusy}>
                      {authBusy ? "Meldet an..." : "Anmelden"}
                    </button>
                  </form>
                ) : null}

                {authTab === "register" ? (
                  <form onSubmit={handleRegister} style={{ display: "grid", gap: 12 }}>
                    <input
                      style={inputStyle}
                      placeholder="Name des Imkers"
                      value={registerName}
                      onChange={(e) => setRegisterName(e.target.value)}
                    />
                    <input
                      style={inputStyle}
                      placeholder="E-Mail-Adresse"
                      value={registerEmail}
                      onChange={(e) => setRegisterEmail(e.target.value)}
                    />
                    <input
                      style={inputStyle}
                      type="password"
                      placeholder="Passwort"
                      value={registerPassword}
                      onChange={(e) => setRegisterPassword(e.target.value)}
                    />
                    <button type="submit" style={primaryButtonStyle} disabled={authBusy}>
                      {authBusy ? "Legt Konto an..." : "Konto anlegen"}
                    </button>
                  </form>
                ) : null}

                {authTab === "magic" ? (
                  <form onSubmit={handleMagicLink} style={{ display: "grid", gap: 12 }}>
                    <input
                      style={inputStyle}
                      placeholder="E-Mail-Adresse"
                      value={magicEmail}
                      onChange={(e) => setMagicEmail(e.target.value)}
                    />
                    <button type="submit" style={primaryButtonStyle} disabled={authBusy}>
                      {authBusy ? "Sendet..." : "Magic Link senden"}
                    </button>
                  </form>
                ) : null}
              </div>

              <div style={subPanelStyle}>
                <strong>Einmalig in Supabase prüfen</strong>
                <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.6 }}>
                  <li>Project URL und Publishable Key in `.env` eintragen</li>
                  <li>`http://localhost:3000/auth/callback` als Redirect URL hinterlegen</li>
                  <li>Danach diese Seite mit `Strg + F5` neu laden</li>
                </ul>
              </div>
            </div>
          )
        ) : (
          isUserLoading ? (
            <p>Imker werden geladen...</p>
          ) : (
            <div style={userGridStyle}>
              <div style={subPanelStyle}>
                <strong>Bestehenden Imker aktivieren</strong>
                <select
                  style={inputStyle}
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                >
                  <option value="">Bitte auswählen</option>
                  {users.map((user) => (
                    <option key={user.id} value={user.id}>
                      {(user.displayName || user.email) + ` (${user.hiveCount ?? 0} Völker)`}
                    </option>
                  ))}
                </select>
                <button type="button" style={primaryButtonStyle} onClick={handleSelectUser}>
                  Diesen Imker nutzen
                </button>
              </div>

              <form style={subPanelStyle} onSubmit={handleCreateUser}>
                <strong>Neuen Imker anlegen</strong>
                <input
                  style={inputStyle}
                  placeholder="Name des Imkers"
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
                />
                <input
                  style={inputStyle}
                  placeholder="E-Mail-Adresse"
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                />
                <button type="submit" style={primaryButtonStyle} disabled={isCreatingUser}>
                  {isCreatingUser ? "Legt an..." : "Imker anlegen"}
                </button>
              </form>
            </div>
          )
        )}
      </section>

      {!currentUser ? (
        <section style={emptyStateStyle}>
          <strong>Bitte zuerst anmelden oder ein neues Imker-Konto anlegen.</strong>
          <p style={{ margin: 0 }}>
            Erst danach werden die passenden Völker, die Spracheingabe und die persönlichen Einstellungen geladen.
          </p>
        </section>
      ) : (
        <>
          <section style={toolbarStyle}>
            <div>
              <strong>{isOnline ? "Online" : "Offline"}</strong>
              <span style={{ marginLeft: 8 }}>
                {pendingCount > 0
                  ? `${pendingCount} ausstehende Änderung(en)`
                  : "Keine ausstehenden Änderungen"}
              </span>
            </div>

            {pendingCount > 0 ? (
              <button
                type="button"
                onClick={async () => {
                  const result = await manualSync();
                  if (result) {
                    pushToast(
                      `${result.synced} synchronisiert, ${result.failed} fehlgeschlagen.`,
                      result.failed > 0 ? "info" : "success"
                    );
                    await loadHives();
                  }
                }}
                disabled={!isOnline || isSyncing}
                style={primaryButtonStyle}
              >
                {isSyncing ? "Synchronisiere..." : "Jetzt synchronisieren"}
              </button>
            ) : null}
          </section>

          <section style={gridStyle}>
            <div style={panelStyle}>
              <h2 style={panelTitleStyle}>Spracheingabe</h2>
              <p style={helperTextStyle}>
                Schlagwort: <strong>{settings.wakeWord}</strong>. Nach dem Erkennen werden die
                verstandenen Daten vorgelesen, offene Pflichtfelder aufgelistet und erst nach
                Freigabe gespeichert. Auf Wunsch lauscht die App dauerhaft auf das Schlagwort.
              </p>

              <textarea
                value={voiceText}
                onChange={(e) => setVoiceText(e.target.value)}
                placeholder='Beispiel: "Volk 1 hat Brut in allen Stadien, ist aggressiv und auf 4 Brutwaben"'
                style={textareaStyle}
              />

              <div style={buttonRowStyle}>
                <button type="button" onClick={startMic} style={primaryButtonStyle}>
                  {isListening && !isWakeWordMode ? "🎙️ Hört zu..." : "🎤 Sofort sprechen"}
                </button>
                <button type="button" onClick={startWakeWordMode} style={secondaryButtonStyle}>
                  {isWakeWordMode ? "Wartet auf Schlagwort..." : "🎧 Auf Schlagwort warten"}
                </button>
                <button type="button" onClick={stopMic} style={secondaryButtonStyle}>
                  Stoppen
                </button>
                <button type="button" onClick={handleVoiceEvaluation} style={secondaryButtonStyle}>
                  Text auswerten
                </button>
              </div>

              {activeQuestion ? (
                <div style={dialogBoxStyle}>
                  <strong>Geführte Rückfrage</strong>
                  <p style={{ marginTop: 8 }}>{activeQuestion.text}</p>
                  <div style={buttonRowStyle}>
                    <input
                      style={{ ...inputStyle, minWidth: 220, flex: 1 }}
                      value={dialogAnswer}
                      placeholder="Kurze Antwort, z. B. ja / nein / 4 / ruhig"
                      onChange={(e) => setDialogAnswer(e.target.value)}
                    />
                    <button type="button" style={primaryButtonStyle} onClick={() => applyDialogAnswer(dialogAnswer)}>
                      Antwort übernehmen
                    </button>
                    <button type="button" style={secondaryButtonStyle} onClick={startAnswerMic}>
                      {isAnswerListening ? "🎙️ Antwort läuft..." : "🎤 Antwort sprechen"}
                    </button>
                  </div>
                  {isAutoDialogMode ? (
                    <p style={{ marginBottom: 0, color: "#465468" }}>
                      Die App merkt sich das aktuelle Volk und führt dich Schritt für Schritt durch die offenen Fragen.
                    </p>
                  ) : null}
                </div>
              ) : null}

              {practiceHints.length > 0 ? (
                <div style={hintBoxStyle}>
                  <strong>Praxis-Hinweise</strong>
                  <ul style={{ marginBottom: 0 }}>
                    {practiceHints.map((hint) => (
                      <li key={hint}>{hint}</li>
                    ))}
                  </ul>
                  <div style={buttonRowStyle}>
                    {form.name ? (
                      <button type="button" style={secondaryButtonStyle} onClick={() => createReminder(form.name || "Volk", practiceHints[0])}>
                        Erinnerung aus Hinweis anlegen
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {preview ? (
                <div style={previewCardStyle}>
                  <h3 style={{ marginTop: 0 }}>Verstandene Daten</h3>
                  <div style={previewGridStyle}>
                    <div><strong>Volk:</strong> {preview.name || form.name || "—"}</div>
                    <div><strong>Standort:</strong> {preview.location || form.location || "—"}</div>
                    <div><strong>Datum:</strong> {preview.inspectedAt || form.inspectedAt || "—"}</div>
                    <div><strong>Brutwaben:</strong> {preview.broodFrames ?? form.broodFrames ?? "—"}</div>
                    <div><strong>Honigwaben:</strong> {preview.honeyFrames ?? form.honeyFrames ?? "—"}</div>
                    <div>
                      <strong>Königin:</strong>{" "}
                      {preview.queenSeen === true
                        ? "gesehen"
                        : preview.queenSeen === false
                        ? "nicht gesehen"
                        : form.queenSeen === "yes"
                        ? "gesehen"
                        : form.queenSeen === "no"
                        ? "nicht gesehen"
                        : "—"}
                    </div>
                    <div><strong>Verhalten:</strong> {preview.temperament || form.temperament || "—"}</div>
                  </div>

                  {settings.requireVoiceApproval ? (
                    <div style={approvalBoxStyle}>
                      <strong>
                        {voiceApproved
                          ? "Freigabe erteilt"
                          : "Bitte kurz prüfen und dann freigeben"}
                      </strong>
                      <div style={buttonRowStyle}>
                        <button type="button" style={primaryButtonStyle} onClick={approveVoicePreview}>
                          {voiceApproved ? "Erneut freigegeben" : "Jetzt freigeben"}
                        </button>
                        <button
                          type="button"
                          style={secondaryButtonStyle}
                          onClick={() => {
                            setVoiceApproved(false);
                            pushToast("Bitte die Felder unten anpassen oder erneut sprechen.", "info");
                          }}
                        >
                          Erst ändern
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {missingQuestions.length > 0 ? (
                    <div style={questionBoxStyle}>
                      <strong>Bitte noch beantworten:</strong>
                      <ul style={{ marginBottom: 0 }}>
                        {missingQuestions.map((question) => (
                          <li key={question} style={questionItemStyle}>
                            <span>{question}</span>
                            {(question.includes("Königin") || question.includes("Verhalten") || question.includes("Datum") || question.includes("Notiz")) ? (
                              <button type="button" style={miniButtonStyle} onClick={() => applyQuickAnswer(question)}>
                                Schnell ergänzen
                              </button>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <p style={{ marginBottom: 0 }}>Alles Nötige erkannt. Du kannst jetzt speichern.</p>
                  )}
                </div>
              ) : null}
            </div>

            <div style={panelStyle}>
              <h2 style={panelTitleStyle}>
                {isEditing ? "Durchsicht ergänzen" : "Neues Volk / neue Durchsicht"}
              </h2>

              <form onSubmit={save} style={formStyle}>
                <div style={twoColStyle}>
                  <input
                    style={inputStyle}
                    placeholder="Volkname"
                    value={form.name}
                    onChange={(e) => {
                      const next = { ...form, name: e.target.value };
                      setForm(next);
                      recalcMissingQuestions(preview, next);
                    }}
                  />
                  {settings.showLocation ? (
                    <input
                      style={inputStyle}
                      placeholder="Standort"
                      value={form.location}
                      onChange={(e) => {
                        const next = { ...form, location: e.target.value };
                        setForm(next);
                        setVoiceApproved(false);
                        recalcMissingQuestions(preview, next);
                      }}
                    />
                  ) : null}
                </div>

                <input
                  type="date"
                  style={inputStyle}
                  value={form.inspectedAt}
                  onChange={(e) => {
                    const next = { ...form, inspectedAt: e.target.value };
                    setForm(next);
                    recalcMissingQuestions(preview, next);
                  }}
                />

                {(settings.showBroodFrames || settings.showHoneyFrames) && (
                  <div style={twoColStyle}>
                    {settings.showBroodFrames ? (
                      <input
                        style={inputStyle}
                        placeholder="Brutwaben"
                        value={form.broodFrames}
                        onChange={(e) => {
                          const next = { ...form, broodFrames: e.target.value };
                          setForm(next);
                          recalcMissingQuestions(preview, next);
                        }}
                      />
                    ) : (
                      <div />
                    )}
                    {settings.showHoneyFrames ? (
                      <input
                        style={inputStyle}
                        placeholder="Honigwaben"
                        value={form.honeyFrames}
                        onChange={(e) => {
                          const next = { ...form, honeyFrames: e.target.value };
                          setForm(next);
                          recalcMissingQuestions(preview, next);
                        }}
                      />
                    ) : null}
                  </div>
                )}

                {settings.showQueenSeen ? (
                  <select
                    style={inputStyle}
                    value={form.queenSeen}
                    onChange={(e) => {
                      const next = { ...form, queenSeen: e.target.value as FormState["queenSeen"] };
                      setForm(next);
                      recalcMissingQuestions(preview, next);
                    }}
                  >
                    <option value="unknown">Königin unbekannt</option>
                    <option value="yes">Königin gesehen</option>
                    <option value="no">Königin nicht gesehen</option>
                  </select>
                ) : null}

                {settings.showTemperament ? (
                  <select
                    style={inputStyle}
                    value={form.temperament}
                    onChange={(e) => {
                      const next = { ...form, temperament: e.target.value };
                      setForm(next);
                      recalcMissingQuestions(preview, next);
                    }}
                  >
                    <option value="ruhig">ruhig</option>
                    <option value="leicht nervös">leicht nervös</option>
                    <option value="nervös">nervös</option>
                    <option value="aggressiv">aggressiv</option>
                  </select>
                ) : null}

                {settings.showNotes ? (
                  <textarea
                    style={textareaSmallStyle}
                    placeholder="Notiz zur Durchsicht"
                    value={form.notes}
                    onChange={(e) => {
                      const next = { ...form, notes: e.target.value };
                      setForm(next);
                      recalcMissingQuestions(preview, next);
                    }}
                  />
                ) : null}

                {missingQuestions.length > 0 ? (
                  <div style={warningStyle}>
                    <strong>Es fehlen noch Pflichtangaben:</strong>
                    <ul style={{ marginBottom: 0 }}>
                      {missingQuestions.map((question) => (
                        <li key={question} style={questionItemStyle}>
                          <span>{question}</span>
                          {(question.includes("Königin") || question.includes("Verhalten") || question.includes("Datum") || question.includes("Notiz")) ? (
                            <button type="button" style={miniButtonStyle} onClick={() => applyQuickAnswer(question)}>
                              Schnell ergänzen
                            </button>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                <div style={buttonRowStyle}>
                  <button type="submit" style={primaryButtonStyle} disabled={isSaving}>
                    {isSaving ? "Speichert..." : isEditing ? "Durchsicht speichern" : "Volk anlegen"}
                  </button>

                  {isEditing ? (
                    <button
                      type="button"
                      style={secondaryButtonStyle}
                      onClick={() => {
                        setForm(initialForm);
                        setIsEditing(false);
                        setPreview(null);
                        setVoiceApproved(false);
                        setMissingQuestions([]);
                      }}
                    >
                      Abbrechen
                    </button>
                  ) : null}
                </div>
              </form>
            </div>
          </section>

          <section style={panelStyle}>
            <div style={listHeaderStyle}>
              <h2 style={panelTitleStyle}>Erinnerungen</h2>
              <span style={listMetaStyle}>{dueReminders.length} offen</span>
            </div>
            {dueReminders.length === 0 ? (
              <p style={{ margin: 0 }}>Noch keine offenen Erinnerungen.</p>
            ) : (
              <div style={listStyle}>
                {dueReminders.map((reminder) => (
                  <article key={reminder.id} style={hiveCardStyle}>
                    <div>
                      <h3 style={hiveTitleStyle}>{reminder.title}</h3>
                      <p style={hiveMetaStyle}>Volk: {reminder.hiveName}</p>
                      <p style={hiveMetaStyle}>Fällig: {formatDate(reminder.dueAt)}</p>
                    </div>
                    <div style={buttonRowStyle}>
                      <button type="button" style={secondaryButtonStyle} onClick={() => toggleReminderDone(reminder.id)}>
                        Erledigt
                      </button>
                      <button type="button" style={dangerButtonStyle} onClick={() => removeReminder(reminder.id)}>
                        Entfernen
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section style={panelStyle}>
            <div style={listHeaderStyle}>
              <h2 style={panelTitleStyle}>Völker von {currentUser.displayName || currentUser.email}</h2>
              <span style={listMetaStyle}>{totalHives} Einträge</span>
            </div>

            {isLoading ? (
              <p>Lade Völker...</p>
            ) : hives.length === 0 ? (
              <div style={emptyStateStyle}>
                <strong>🐝 Noch keine Völker vorhanden</strong>
                <p style={{ margin: 0 }}>
                  Lege das erste Volk für diesen Imker an oder nutze die Spracheingabe.
                </p>
              </div>
            ) : (
              <div style={listStyle}>
                {hives.map((hive) => (
                  <article key={hive.id} style={hiveCardStyle}>
                    <div>
                      <h3 style={hiveTitleStyle}>{hive.name}</h3>
                      {dashboardVisible.location ? (
                        <p style={hiveMetaStyle}>Standort: {hive.location || "—"}</p>
                      ) : null}
                      {dashboardVisible.inspectedAt ? (
                        <p style={hiveMetaStyle}>
                          Letzte Durchsicht: {formatDate(hive.latestInspection?.inspectedAt)}
                        </p>
                      ) : null}
                    </div>

                    <div style={inspectionInfoStyle}>
                      {dashboardVisible.broodFrames ? <span>Brut: {hive.latestInspection?.broodFrames ?? "—"}</span> : null}
                      {dashboardVisible.honeyFrames ? <span>Honig: {hive.latestInspection?.honeyFrames ?? "—"}</span> : null}
                      {dashboardVisible.queenSeen ? (
                        <span>
                          Königin:{" "}
                          {hive.latestInspection?.queenSeen === true
                            ? "ja"
                            : hive.latestInspection?.queenSeen === false
                            ? "nein"
                            : "—"}
                        </span>
                      ) : null}
                      {dashboardVisible.temperament ? (
                        <span>Verhalten: {hive.latestInspection?.temperament ?? "—"}</span>
                      ) : null}
                      {dashboardVisible.notes ? (
                        <span>Notiz: {hive.latestInspection?.notes ?? "—"}</span>
                      ) : null}
                    </div>

                    <div style={buttonRowStyle}>
                      <button type="button" style={secondaryButtonStyle} onClick={() => editHive(hive)}>
                        Bearbeiten
                      </button>
                      <a href={`/volk/${hive.id}`} style={linkButtonStyle}>
                        Verlauf
                      </a>
                      <button type="button" style={dangerButtonStyle} onClick={() => deleteHive(hive.id)}>
                        Löschen
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}

const pageStyle: CSSProperties = {
  maxWidth: 1180,
  margin: "0 auto",
  padding: "32px 20px 64px",
  display: "grid",
  gap: 24,
};

const heroStyle: CSSProperties = {
  display: "grid",
  gap: 20,
  padding: 28,
  borderRadius: 24,
  background: "linear-gradient(135deg, #fff7ed 0%, #fefce8 100%)",
  border: "1px solid #fde68a",
};

const eyebrowStyle: CSSProperties = {
  margin: 0,
  color: "#92400e",
  fontWeight: 700,
  fontSize: 14,
  textTransform: "uppercase",
  letterSpacing: 0.8,
};

const titleStyle: CSSProperties = {
  margin: "8px 0 10px",
  fontSize: 38,
  lineHeight: 1.1,
};

const subtitleStyle: CSSProperties = {
  margin: 0,
  color: "#444",
  maxWidth: 760,
  fontSize: 17,
  lineHeight: 1.6,
};

const statsGridStyle: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
  gap: 14,
};

const statCardStyle: CSSProperties = {
  borderRadius: 18,
  background: "#fff",
  border: "1px solid #f3f4f6",
  padding: 18,
  boxShadow: "0 8px 24px rgba(0,0,0,0.04)",
};

const statLabelStyle: CSSProperties = {
  display: "block",
  fontSize: 13,
  color: "#666",
  marginBottom: 6,
};

const statValueStyle: CSSProperties = {
  fontSize: 22,
};

const toolbarStyle: CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: 12,
  flexWrap: "wrap",
  padding: 16,
  borderRadius: 16,
  background: "#ecfdf5",
  border: "1px solid #a7f3d0",
};

const gridStyle: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "1.1fr 1fr",
  gap: 24,
};

const panelStyle: CSSProperties = {
  background: "#fff",
  border: "1px solid #e5e7eb",
  borderRadius: 22,
  padding: 24,
  boxShadow: "0 10px 30px rgba(0,0,0,0.04)",
};

const subPanelStyle: CSSProperties = {
  display: "grid",
  gap: 12,
  border: "1px solid #e5e7eb",
  borderRadius: 18,
  padding: 18,
};

const panelTitleStyle: CSSProperties = {
  marginTop: 0,
  marginBottom: 16,
  fontSize: 22,
};

const formStyle: CSSProperties = {
  display: "grid",
  gap: 12,
};

const twoColStyle: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "1fr 1fr",
  gap: 12,
};

const userGridStyle: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
  gap: 18,
};

const inputStyle: CSSProperties = {
  width: "100%",
  borderRadius: 14,
  border: "1px solid #d1d5db",
  padding: "12px 14px",
  fontSize: 15,
  background: "#fff",
};

const textareaStyle: CSSProperties = {
  ...inputStyle,
  minHeight: 150,
  resize: "vertical",
};

const textareaSmallStyle: CSSProperties = {
  ...inputStyle,
  minHeight: 110,
  resize: "vertical",
};

const buttonRowStyle: CSSProperties = {
  display: "flex",
  gap: 10,
  flexWrap: "wrap",
};

const primaryButtonStyle: CSSProperties = {
  border: "none",
  borderRadius: 12,
  padding: "12px 16px",
  background: "#111827",
  color: "#fff",
  fontWeight: 700,
  cursor: "pointer",
};

const secondaryButtonStyle: CSSProperties = {
  border: "1px solid #d1d5db",
  borderRadius: 12,
  padding: "12px 16px",
  background: "#fff",
  color: "#111827",
  fontWeight: 600,
  cursor: "pointer",
};

const dangerButtonStyle: CSSProperties = {
  border: "1px solid #fecaca",
  borderRadius: 12,
  padding: "12px 16px",
  background: "#fff1f2",
  color: "#b91c1c",
  fontWeight: 700,
  cursor: "pointer",
};

const linkButtonStyle: CSSProperties = {
  ...secondaryButtonStyle,
  textDecoration: "none",
  display: "inline-block",
};

const listHeaderStyle: CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  marginBottom: 18,
  gap: 12,
  flexWrap: "wrap",
};

const listMetaStyle: CSSProperties = {
  color: "#666",
  fontSize: 14,
};

const listStyle: CSSProperties = {
  display: "grid",
  gap: 14,
};

const hiveCardStyle: CSSProperties = {
  border: "1px solid #e5e7eb",
  borderRadius: 18,
  padding: 18,
  display: "grid",
  gap: 14,
};

const hiveTitleStyle: CSSProperties = {
  margin: 0,
  fontSize: 20,
};

const hiveMetaStyle: CSSProperties = {
  margin: "6px 0 0",
  color: "#555",
};

const inspectionInfoStyle: CSSProperties = {
  display: "flex",
  gap: 16,
  flexWrap: "wrap",
  color: "#374151",
  fontSize: 14,
};

const dialogBoxStyle: CSSProperties = {
  border: "1px solid #c7d2fe",
  background: "#eef2ff",
  borderRadius: 18,
  padding: 18,
  marginTop: 18,
};

const previewCardStyle: CSSProperties = {
  marginTop: 18,
  borderRadius: 16,
  border: "1px solid #fde68a",
  background: "#fffbeb",
  padding: 16,
};

const previewGridStyle: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "1fr 1fr",
  gap: 10,
};

const questionBoxStyle: CSSProperties = {
  marginTop: 14,
  borderTop: "1px solid #fcd34d",
  paddingTop: 12,
};

const emptyStateStyle: CSSProperties = {
  display: "grid",
  gap: 8,
  padding: 20,
  borderRadius: 18,
  background: "#fffbeb",
  border: "1px dashed #f59e0b",
};

const warningStyle: CSSProperties = {
  display: "grid",
  gap: 8,
  padding: 14,
  borderRadius: 16,
  border: "1px solid #fecaca",
  background: "#fff1f2",
};

const helperTextStyle: CSSProperties = {
  marginTop: -4,
  color: "#4b5563",
};


const approvalBoxStyle: CSSProperties = {
  marginTop: 16,
  padding: 14,
  borderRadius: 16,
  border: "1px solid #bfdbfe",
  background: "#eff6ff",
  display: "grid",
  gap: 10,
};

const miniButtonStyle: CSSProperties = {
  border: "1px solid #cbd5e1",
  borderRadius: 999,
  padding: "4px 10px",
  background: "#fff",
  cursor: "pointer",
  fontSize: 12,
  fontWeight: 600,
};

const questionItemStyle: CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  gap: 12,
  alignItems: "center",
  flexWrap: "wrap",
};


const hintBoxStyle: CSSProperties = {
  marginBottom: 16,
  borderRadius: 18,
  background: "#eff6ff",
  border: "1px solid #bfdbfe",
  padding: 16,
};
