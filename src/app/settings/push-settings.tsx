"use client";

import { useEffect, useState } from "react";
import { Bell, BellOff, RefreshCw } from "lucide-react";
import { householdErrorMessage } from "@/features/household/errors";
import {
  disablePush, enablePush, readPushPreferences, renewPush, savePushPreference, type PushPreferences, type PushStatus,
} from "@/features/push/device";

const CHOICES: ReadonlyArray<{ key: keyof PushPreferences; label: string; description: string }> = [
  { key: "household_activity", label: "Evdeki hareketler", description: "Ödediğin veya payının olduğu yeni harcamalar ve dönem kapanışı. Evin Telegram grubundaysan aynı haberi iki kez almamak için bunu kapatabilirsin." },
  { key: "waiting", label: "Seni bekleyenler", description: "Sana yapılan veya onaylanan ödemeler, günü gelen tekrarlayan giderler ve temizlik sıran." },
  { key: "reminders", label: "Ödeme hatırlatmaları", description: "Alacaklı bir ev arkadaşının gönderdiği nazik hatırlatma. Aynı evde üç günde en çok bir kez gelir." },
];

const OBSTACLES: Partial<Record<PushStatus, { title: string; text: string }>> = {
  blocked: { title: "Bildirimler engellenmiş.", text: "Tarayıcının veya telefonunun ayarlarında Hesaplaş için bildirimlere izin ver, sonra bu sayfayı yenile. İzni buradan yeniden soramıyoruz." },
  unsupported: { title: "Bu tarayıcı bildirimleri desteklemiyor.", text: "Gizli pencere kullanıyorsan normal pencerede dene. Olmazsa tarayıcını güncelle veya başka bir tarayıcı kullan." },
  "ios-browser": { title: "Önce Hesaplaş’ı ana ekrana ekle.", text: "iPhone ve iPad’de bildirimler yalnızca ana ekrandaki uygulamaya gelir (iOS 16.4 veya sonrası). Safari’de Paylaş → Ana Ekrana Ekle’yi seç, Hesaplaş’ı oradan açıp bu bölüme dön." },
};

export function PushSettings({ heading: DetailHeading }: { heading: "h2" | "h3" }) {
  const [status, setStatus] = useState<PushStatus>();
  const [preferences, setPreferences] = useState<PushPreferences>();
  const [attempt, setAttempt] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const obstacle = status && OBSTACLES[status];

  useEffect(() => {
    let current = true;
    Promise.all([renewPush(), readPushPreferences()]).then(([nextStatus, nextPreferences]) => {
      if (!current) return;
      setStatus(nextStatus);
      setPreferences(nextPreferences);
      setLoadError("");
    }, (failure) => {
      if (current) setLoadError(householdErrorMessage(failure, "Bildirim durumu alınamadı. Tekrar dene."));
    });
    return () => { current = false; };
  }, [attempt]);

  async function run(action: () => Promise<void>, failure: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (reason) {
      setError(householdErrorMessage(reason, failure));
    } finally {
      setBusy(false);
    }
  }

  const turnOn = () => run(async () => {
    const next = await enablePush();
    setStatus(next);
    if (next === "on") setNotice("Bu cihaza bildirim gelecek.");
    if (next === "off") setNotice("İzin verilmedi. İstediğinde yeniden deneyebilirsin.");
  }, "Bildirimler açılamadı. Tekrar dene.");

  const turnOff = () => run(async () => {
    await disablePush();
    setStatus("off");
    setNotice("Bu cihaza artık bildirim gelmeyecek.");
  }, "Bildirimler kapatılamadı. Tekrar dene.");

  function choose(key: keyof PushPreferences, enabled: boolean) {
    void run(async () => {
      setPreferences((current) => current && { ...current, [key]: enabled });
      try {
        await savePushPreference({ [key]: enabled });
      } catch (failure) {
        setPreferences((current) => current && { ...current, [key]: !enabled });
        throw failure;
      }
    }, "Seçimin kaydedilemedi. Tekrar dene.");
  }

  if (loadError) {
    return <div className="settings-error" role="alert"><p>{loadError}</p><button className="settings-button" type="button" onClick={() => { setLoadError(""); setAttempt(attempt + 1); }}><RefreshCw size={16} aria-hidden="true" />Tekrar dene</button></div>;
  }
  if (!status || !preferences) return <p className="settings-loading" role="status">Bildirim durumu kontrol ediliyor…</p>;

  return <div className="settings-columns">
    <section className="settings-block settings-block--first" aria-labelledby="push-device-heading">
      <DetailHeading id="push-device-heading">Bu cihaz</DetailHeading>
      {obstacle ? <p className="settings-muted"><strong>{obstacle.title}</strong> {obstacle.text}</p> : <>
        <p className="settings-muted">{status === "on"
          ? "Bildirimler bu cihazda açık. Oturumu kapatınca kendiliğinden kapanır."
          : "Bildirimler bu cihazda kapalı. Açmak istersen tarayıcın izin soracak."} Bildirimde tutar, açıklama veya not görünmez.</p>
        {status === "on"
          ? <button className="settings-button settings-block-action" type="button" aria-disabled={busy} onClick={() => void turnOff()}><BellOff size={17} aria-hidden="true" />Bu cihazda kapat</button>
          : <button className="settings-button settings-button--primary settings-block-action" type="button" aria-disabled={busy} onClick={() => void turnOn()}><Bell size={17} aria-hidden="true" />{busy ? "Açılıyor…" : "Bildirimleri aç"}</button>}
      </>}
      {error && <div className="settings-error" role="alert">{error}</div>}
      <p className="settings-inline-notice" role="status">{notice}</p>
    </section>
    {status === "on" && <section className="settings-block" aria-labelledby="push-choices-heading">
      <DetailHeading id="push-choices-heading">Neler gelsin?</DetailHeading>
      <p className="settings-muted">Bu seçimler bütün evlerin ve cihazların için geçerlidir.</p>
      {CHOICES.map(({ key, label, description }) => <div className="settings-control-row push-choice" key={key}>
        <div><strong id={`push-${key}`}>{label}</strong><p id={`push-${key}-description`}>{description}</p></div>
        <label className="settings-switch-label"><input type="checkbox" role="switch" aria-labelledby={`push-${key}`} aria-describedby={`push-${key}-description`} checked={preferences[key]} aria-disabled={busy} onChange={(event) => choose(key, event.target.checked)} /><span className="settings-switch" aria-hidden="true" /></label>
      </div>)}
    </section>}
  </div>;
}
