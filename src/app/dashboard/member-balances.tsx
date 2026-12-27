import type { Balance, Member } from "@/features/household/types";
import { balanceState, formatSignedCurrency } from "@/features/household/calculations";
import { PersonTile } from "../_components/person";

/** The viewer's own balance stands above this list, so it is not repeated here. */
export default function MemberBalances({ members, everyone, balances, currentMemberId }: {
  members: Member[];
  /** With the former members, so that each person keeps their colour. */
  everyone: Member[];
  balances: Balance[];
  currentMemberId: string;
}) {
  const others = members.filter((member) => member.id !== currentMemberId);
  if (others.length === 0) return null;

  return (
    <section className="member-balances" aria-labelledby="member-balances-title">
      <h2 id="member-balances-title">Evdeki bakiyeler</h2>
      <p>Bütün evle olan hesap: + alacaklı, − borçlu</p>
      <ul aria-label="Ev arkadaşlarının net bakiyeleri">
        {others.map((member) => {
          const amountCents = balances.find((balance) => balance.memberId === member.id)?.amountCents ?? 0;
          return (
            <li key={member.id}>
              <PersonTile members={everyone} memberId={member.id} small />
              <span className="member-balances__name"><span>{member.name}</span>{!member.active && <small> ayrıldı</small>}</span>
              <span className="visually-hidden">{balanceState(amountCents)}</span>
              <strong>{formatSignedCurrency(amountCents)}</strong>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
