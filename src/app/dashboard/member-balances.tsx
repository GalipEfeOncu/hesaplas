import type { Balance, Member } from "@/features/household/types";
import { balanceState, formatSignedCurrency } from "@/features/household/calculations";

/** The viewer's own balance stands above this list, so it is not repeated here. */
export default function MemberBalances({ members, balances, currentMemberId }: {
  members: Member[];
  balances: Balance[];
  currentMemberId: string;
}) {
  const others = members.filter((member) => member.id !== currentMemberId);
  if (others.length === 0) return null;

  return (
    <section className="member-balances" aria-labelledby="member-balances-title">
      <h2 id="member-balances-title">Evdeki bakiyeler</h2>
      <p>Herkesin evdeki toplam alacağı veya borcu</p>
      <ul aria-label="Ev arkadaşlarının net bakiyeleri">
        {others.map((member) => {
          const amountCents = balances.find((balance) => balance.memberId === member.id)?.amountCents ?? 0;
          return (
            <li key={member.id}>
              <span className="member-balances__name">{member.name}{!member.active && <small> ayrıldı</small>}</span>
              <small>{balanceState(amountCents)}</small>
              <strong>{formatSignedCurrency(amountCents)}</strong>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
