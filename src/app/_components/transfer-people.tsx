import { ArrowRight } from "lucide-react";
import type { Member, Transfer } from "@/features/household/types";
import { PersonTile } from "./person";

/** Who pays whom. Takes the first three columns of a `transfer-columns` list. */
export default function TransferPeople({ members, transfer }: { members: Member[]; transfer: Transfer }) {
  const person = (memberId: string) => {
    const member = members.find((item) => item.id === memberId);
    return <span><PersonTile members={members} memberId={memberId} small /><span className="transfer-people__name">{member?.name ?? "Eski üye"}{member?.active === false && <small> ayrıldı</small>}</span></span>;
  };
  return (
    <span className="transfer-people">
      {person(transfer.fromMemberId)}
      <ArrowRight role="img" aria-label="öder" aria-hidden={false} size={18} />
      {person(transfer.toMemberId)}
    </span>
  );
}
