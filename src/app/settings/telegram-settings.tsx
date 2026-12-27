"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Group = { state: "off" | "pending" | "confirm" | "active"; title?: string; id?: string; link?: string; command?: string; failed?: boolean };

function TelegramWebSetup({ command }: { command: string }) {
  const field = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState("");
  const bot = command.split(" ")[0].slice("/start".length);

  async function copyCommand() {
    try {
      await navigator.clipboard.writeText(command);
      setNotice("Komut kopyalandı. Özel ev grubunun sohbetine yapıştırıp gönder.");
    } catch {
      field.current?.focus();
      field.current?.select();
      setNotice("Komut seçildi. Cihazının kopyalama seçeneğini kullan.");
    }
  }

  return <div className="telegram-web-setup">
    <h3>Telegram Web ile bağla</h3>
    <ol>
      <li><a href="https://web.telegram.org/a/" target="_blank" rel="noreferrer">Telegram Web’i aç</a> ve özel ev grubuna gir.</li>
      <li>Grup adına dokun. <strong>{bot}</strong> hesabını gruba ekle. Grup ayarlarından botu yönetici yap ve <strong>Kullanıcı davet et</strong> iznini aç.</li>
      <li>Aşağıdaki komutu kopyala, kendi hesabından <strong>ev grubunun sohbetine</strong> gönder. Botun gruba yazdığı onay kodunu Hesaplaş’a gir.</li>
    </ol>
    <label htmlFor="telegram-group-command">Gruba gönderilecek komut</label>
    <input ref={field} id="telegram-group-command" readOnly value={command} onFocus={event => event.target.select()} />
    <button className="settings-button" onClick={() => void copyCommand()}>Komutu kopyala</button>
    {notice && <p role="status">{notice}</p>}
  </div>;
}

export function TelegramSettings({ household, owner }: { household: string; owner: boolean }) {
  const [group, setGroup] = useState<Group>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [invite, setInvite] = useState<{ link: string; expiresAt: number }>();
  const [notice, setNotice] = useState("");
  const [removing, setRemoving] = useState(false);
  const version = useRef(0);
  const setupInProgress = useRef(false);
  const inviteLink = useRef<HTMLAnchorElement>(null);
  const inviteTrigger = useRef<HTMLButtonElement>(null);
  const restoreInviteFocus = useRef(false);

  const request = useCallback(async (action: string, extra: object = {}) => {
    const res = await fetch("/api/telegram/group", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, household, ...extra }), cache: "no-store" });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "İşlem tamamlanamadı.");
    return data;
  }, [household]);

  const refresh = useCallback(async () => {
    const sequence = ++version.current;
    try {
      const data: Group = await request("status");
      if (sequence === version.current) {
        if (setupInProgress.current && data.state === "off") {
          setNotice("Kurulum sona erdi. Grubu bağlamak için kurulumu yeniden başlat.");
          setCode("");
          setRemoving(false);
        }
        setupInProgress.current = data.state === "pending" || data.state === "confirm";
        setGroup(data);
        setError("");
      }
    } catch (err) {
      if (sequence === version.current) setError(err instanceof Error ? err.message : "Bağlantı durumu alınamadı.");
    }
  }, [request]);

  useEffect(() => {
    const timer = window.setTimeout(refresh, 0);
    window.addEventListener("focus", refresh);
    return () => { window.clearTimeout(timer); window.removeEventListener("focus", refresh); };
  }, [refresh]);

  useEffect(() => {
    if (group?.state !== "pending" && group?.state !== "confirm") return;
    const timer = window.setInterval(() => { if (!document.hidden) void refresh(); }, 8000);
    return () => window.clearInterval(timer);
  }, [group?.state, refresh]);

  useEffect(() => {
    if (!invite) return;
    const expireInvite = () => {
      restoreInviteFocus.current = document.activeElement === inviteLink.current;
      setInvite(undefined);
      setNotice("Katılım bağlantısının süresi doldu. Yeni bir bağlantı oluşturabilirsin.");
    };
    const checkInvite = () => { if (Date.now() >= invite.expiresAt) expireInvite(); };
    const timer = window.setTimeout(expireInvite, Math.max(0, invite.expiresAt - Date.now()));
    document.addEventListener("visibilitychange", checkInvite);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", checkInvite);
    };
  }, [invite]);

  useEffect(() => {
    if (restoreInviteFocus.current) {
      restoreInviteFocus.current = false;
      (invite ? inviteLink.current : inviteTrigger.current)?.focus();
    }
  }, [invite]);

  async function act(action: string) {
    const requestedAt = Date.now();
    setBusy(true); setError(""); setNotice("");
    try {
      const data = await request(action, { id: group?.id, code });
      if (action === "invite") {
        restoreInviteFocus.current = document.activeElement === inviteTrigger.current;
        setInvite({ link: data.invite, expiresAt: requestedAt + 295_000 });
        setNotice("Katılım bağlantın hazır.");
      } else {
        if (action === "disconnect") {
          setupInProgress.current = false;
          setNotice(group?.state === "active" ? "Telegram grup bağlantısı kaldırıldı." : "Telegram kurulumu iptal edildi.");
        }
        setCode(""); setInvite(undefined); setRemoving(false);
        await refresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Bağlantını kontrol edip tekrar dene.");
    } finally { setBusy(false); }
  }

  return <section className="settings-block telegram-settings" aria-labelledby="telegram-heading">
    <h2 id="telegram-heading">Ev grubu</h2>
    <p className="settings-muted">Yeni harcama, ödeme, temizlik ve alışveriş ürünleri gruba yazılır. Her sabah 09.00’da varsa hatırlatmalar, pazar günü borçlarla haftalık özet gelir. Gruptaki herkes adları, tutarları ve açıklamaları görebilir. Bot komutları için gruba <strong>/help</strong> yaz.</p>
    {!group && !error && <p role="status">Bağlantı kontrol ediliyor…</p>}
    {group?.state === "off" && (owner ? <>
      <details><summary>Telegram’da nasıl grup açarım?</summary>
        <ol><li>Telegram’da yeni mesaj simgesine dokun, <strong>Yeni Grup</strong> seç.</li>
        <li>Ev arkadaşını seç, grubuna ad ver ve grup türünü <strong>Özel</strong> bırak. Mevcut özel ev grubunu da kullanabilirsin.</li>
        <li>Buraya dönüp kurulumu başlat. Telegram’da grubu seçerken bota <strong>Kullanıcı davet et</strong> yönetici iznini ver.</li></ol>
      </details>
      <button className="settings-button settings-button--primary" disabled={busy} onClick={() => void act("begin")}>Grup kurulumunu başlat</button>
    </> : <p>Ev sahibi bir grup bağladığında katılım bağlantını burada alabilirsin.</p>)}
    {group?.state === "pending" && <>
      <p role="status">Grup seçimi bekleniyor.</p>
      <p>Özel ev grubunu seç ve botun kullanıcı davet etme iznini onayla. Bot gruba bir kod gönderecek. Kurulum başlatıldıktan sonra 10 dakika geçerlidir.</p>
      <a className="settings-button settings-button--primary" href={group.link} rel="noreferrer" target="_blank">Telegram uygulamasında grup seç</a>
      {group.command && <TelegramWebSetup key={group.command} command={group.command} />}
      <p className="settings-footnote">Yönetici olan bot grup mesajlarını alabilir. Kurulumu bitirmek için bu ekrana dön.</p>
    </>}
    {group?.state === "confirm" && <form onSubmit={event => { event.preventDefault(); void act("confirm"); }}>
      <p role="status">Grup seçildi. Onay kodunu girerek kurulumu tamamla.</p>
      <label htmlFor="telegram-code"><strong>{group.title}</strong> grubuna gelen onay kodu</label>
      <input id="telegram-code" required maxLength={10} autoComplete="off" spellCheck={false} value={code}
        onChange={event => setCode(event.target.value.trim())} />
      <button className="settings-button settings-button--primary" disabled={busy || code.length !== 10}>Grubu bağla</button>
    </form>}
    {group?.state === "active" && <>
      <p role="status"><strong>{group.title}</strong> bu eve bağlı.</p>
      {group.failed && <p role="alert">Bazı bildirimler gönderilemedi. Botun grupta olduğunu ve mesaj yazabildiğini kontrol et.</p>}
      {invite ? <a ref={inviteLink} className="settings-button settings-button--primary" href={invite.link} target="_blank" rel="noreferrer">Telegram grubuna katıl</a> :
        <button ref={inviteTrigger} className="settings-button settings-button--primary" aria-disabled={busy} onClick={() => { if (!busy) void act("invite"); }}>{busy ? "Bağlantı hazırlanıyor…" : "Katılım bağlantımı oluştur"}</button>}
      <p className="settings-footnote">Davet 5 dakika geçerlidir. Bağlantıyı kendin açıp Telegram’da Katıl’a dokun. Zaten gruptaysan bildirimler aynı sohbete gelir.</p>
    </>}
    {owner && group && group.state !== "off" && (removing ? <div>
      <p>{group.state === "active" ? "Bu eve ait yeni bildirimlerin gönderimi duracak. Bağlantı kaldırılsın mı?" : "Bu kurulum iptal edilsin mi?"}</p>
      <button className="settings-button" disabled={busy} onClick={() => setRemoving(false)}>Vazgeç</button>{" "}
      <button className="settings-button settings-button--danger" disabled={busy} onClick={() => void act("disconnect")}>Evet, kaldır</button>
    </div> : <button className="settings-text-button" disabled={busy} onClick={() => setRemoving(true)}>
      {group.state === "active" ? "Grup bağlantısını kaldır" : "Kurulumu iptal et"}</button>)}
    {error && <p role="alert">{error}</p>}
    <p className="settings-inline-notice" role="status">{notice}</p>
    {(error || group?.state === "pending" || group?.state === "confirm") && <button className="settings-text-button" disabled={busy} onClick={() => void refresh()}>Durumu yenile</button>}
  </section>;
}
