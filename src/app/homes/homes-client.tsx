"use client";

import { ChevronRight, HousePlus, KeyRound, UserRound } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { balanceState, formatSignedCurrency } from "@/features/household/calculations";
import { householdErrorMessage } from "@/features/household/errors";
import type { HouseholdSummary } from "@/features/household/membership-service";
import { useHouseholdData, useReceivedInvites, useUsername } from "@/features/household/use-household-data";
import BrandLink from "../_components/brand-logo";
import { ReceivedInvites } from "./received-invites";

export default function HomesClient() {
  const household = useHouseholdData(null, { membership: false, households: true });
  const { households, householdsError, signedOut } = household;
  const received = useReceivedInvites();
  const { username, usernameLoading } = useUsername();
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (signedOut) window.location.replace("/");
  }, [signedOut]);

  return (
    <main className="dashboard-shell">
      <header className="homes-header">
        <BrandLink href="/homes" label="Evlerim" />
        <Link className="settings-entry" href="/settings?section=account"><UserRound aria-hidden="true" size={18} />Hesap ayarları</Link>
      </header>

      <h1 className="homes-title" ref={title} tabIndex={-1}>Evlerim</h1>
      {(username || usernameLoading) && <p className="homes-username">
        {username && <>Kullanıcı adın <strong translate="no">@{username}</strong> <Link href="/settings?section=account" aria-label="Kullanıcı adını değiştir">Değiştir</Link></>}
      </p>}

      <ReceivedInvites received={received} displayName={household.account?.displayName ?? ""} pageTitle={title} />

      {householdsError !== undefined && (
        <div className="inline-error homes-error" role="alert">
          <p>{householdErrorMessage(householdsError, "Evlerin yüklenemedi.")}</p>
          <button className="secondary-action" onClick={() => void household.retry()} type="button">Tekrar dene</button>
        </div>
      )}

      {signedOut || household.householdsLoading || received.receivedInvitesLoading ? <p className="homes-loading" role="status">Evlerin yükleniyor…</p>
        : households?.length === 0 ? <NoHomes />
        : households && (
          <>
            <ul className="homes-list">
              {households.map((item) => <li key={item.householdId}><HomeCard home={item} /></li>)}
            </ul>
            <div className="homes-actions">
              <Link className="secondary-action" href="/start?mode=create"><HousePlus aria-hidden="true" size={18} /> Yeni ev kur</Link>
              <Link className="secondary-action" href="/start?mode=join"><KeyRound aria-hidden="true" size={18} /> Davet koduyla katıl</Link>
            </div>
          </>
        )}
    </main>
  );
}

function HomeCard({ home }: { home: HouseholdSummary }) {
  const { balanceCents } = home;
  return (
    <Link className="home-card" href={`/dashboard?household=${encodeURIComponent(home.householdId)}`}>
      <strong className="home-card__name">{home.householdName}</strong>
      <span className="home-card__meta">{home.memberCount} kişi · {home.role === "owner" ? "Ev sahibisin" : "Üyesin"}</span>
      <span className="home-card__state">Senin bakiyen · {balanceState(balanceCents)}</span>
      <strong className={`home-card__balance ${balanceCents > 0 ? "balance-positive" : balanceCents < 0 ? "balance-negative" : "balance-even"}`}>{formatSignedCurrency(balanceCents)}</strong>
      <ChevronRight aria-hidden="true" className="home-card__open" size={20} />
    </Link>
  );
}

function NoHomes() {
  return (
    <section className="homes-empty" aria-labelledby="homes-empty-title">
      <h2 id="homes-empty-title">Henüz bir evin yok.</h2>
      <div>
        <p>Ev hesabını sen açacaksan evi kur, sonra ev arkadaşlarını davet et.</p>
        <Link className="primary-action" href="/start?mode=create"><HousePlus aria-hidden="true" size={18} /> Yeni ev kur</Link>
      </div>
      <div>
        <p>Ev arkadaşın evi kurduysa ona kullanıcı adını söyle, gönderdiği linki aç veya davet kodunu gir.</p>
        <Link className="secondary-action" href="/start?mode=join"><KeyRound aria-hidden="true" size={18} /> Davet koduyla katıl</Link>
      </div>
    </section>
  );
}
