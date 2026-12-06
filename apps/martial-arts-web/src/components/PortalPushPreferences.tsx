import { useEffect, useState } from "react";

const labels = {
  academic: "Atualizações acadêmicas", announcements: "Avisos da escola",
  financial: "Notificações financeiras", achievements: "Conquistas",
  events: "Eventos e certificados", training: "Biblioteca de treinamento",
};
type Category = keyof typeof labels;
type Settings = {
  publicKey: string | null;
  categories: Category[];
  devices: { endpoint: string; categories: Category[] }[];
};

async function request<T>(action: string, csrf: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api/portal/push/${action}`, {
    credentials: "same-origin", cache: "no-store",
    ...(body ? { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf }, body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) throw new Error("Não foi possível atualizar as notificações deste dispositivo.");
  return response.json();
}

export function PortalPushPreferences({ csrf }: { csrf: string }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [subscription, setSubscription] = useState<PushSubscription | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const supported = typeof window !== "undefined" && "PushManager" in window && "serviceWorker" in navigator && "Notification" in window;

  useEffect(() => {
    if (!supported) return;
    let cancelled = false;
    void Promise.all([request<Settings>("settings", csrf),
      navigator.serviceWorker.getRegistration("/portal/").then(registration => registration?.pushManager.getSubscription())])
      .then(([config, current]) => {
        if (cancelled) return;
        setSettings(config);
        setSubscription(current ?? null);
        setCategories(config.devices.find(device => device.endpoint === current?.endpoint)?.categories ?? config.categories);
      }).catch(() => { if (!cancelled) setMessage("Preferências de push indisponíveis."); });
    return () => { cancelled = true; };
  }, [csrf, supported]);

  const device = settings?.devices.find(item => item.endpoint === subscription?.endpoint);
  async function save() {
    if (!settings?.publicKey) return;
    setBusy(true);
    setMessage("");
    try {
      if (Notification.permission !== "granted" && await Notification.requestPermission() !== "granted") {
        setMessage("Permissão de notificações não concedida.");
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      const key = settings.publicKey.replace(/-/g, "+").replace(/_/g, "/");
      const applicationServerKey = Uint8Array.from(atob(key), character => character.charCodeAt(0));
      let current = await registration.pushManager.getSubscription();
      const currentKey = current?.options.applicationServerKey;
      if (current && currentKey && !new Uint8Array(currentKey).every((byte,index) => byte === applicationServerKey[index])) {
        await current.unsubscribe();
        current = null;
      }
      current ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
      const { endpoint, expirationTime, keys } = current.toJSON();
      await request("register", csrf, { endpoint, expirationTime: expirationTime ?? null, keys, categories });
      setSubscription(current);
      setSettings(await request<Settings>("settings", csrf));
      setMessage("Preferências deste dispositivo salvas.");
    } catch { setMessage("Não foi possível ativar as notificações neste dispositivo."); }
    finally { setBusy(false); }
  }

  async function disable() {
    if (!subscription) return;
    setBusy(true);
    try {
      await request("remove", csrf, { endpoint: subscription.endpoint });
      await subscription.unsubscribe();
      setSubscription(null);
      setMessage("Notificações desativadas neste dispositivo.");
    } catch { setMessage("Não foi possível desativar as notificações neste dispositivo."); }
    finally { setBusy(false); }
  }

  return <section className="portal-card">
    <h2>Notificações no dispositivo</h2>
    {!supported && <p>Este navegador não oferece notificações push para o portal.</p>}
    {settings && !settings.publicKey && <p>As notificações push estão desativadas pela escola.</p>}
    {settings?.publicKey && <fieldset disabled={busy}>
      <legend>Categorias</legend>
      {settings.categories.map(category => <label key={category}>
        <input type="checkbox" checked={categories.includes(category)} onChange={event =>
          setCategories(current => event.target.checked ? [...current,category] : current.filter(item => item !== category))}/>
        {labels[category]}
      </label>)}
      <button className="button" type="button" onClick={() => void save()}>{device ? "Salvar preferências" : "Ativar neste dispositivo"}</button>
    </fieldset>}
    {subscription && <button className="text-button" type="button" disabled={busy} onClick={() => void disable()}>Desativar neste dispositivo</button>}
    <p role="status">{message}</p>
  </section>;
}
