import type { Member } from "@/features/household/types";

const personColors = 5;

/** Members arrive in the order they joined, so everyone in the household sees the same colours. They repeat after the fifth person. */
export function personClass(members: Pick<Member, "id">[], memberId: string) {
  return `person-${Math.max(0, members.findIndex((member) => member.id === memberId)) % personColors + 1}`;
}

/** The first letter of a name in the person's colour. The name itself always stands next to it. */
export function PersonTile({ members, memberId, small, receiverId }: {
  members: Pick<Member, "id" | "name">[];
  memberId: string;
  small?: boolean;
  /** Puts the person who got the money in the corner. */
  receiverId?: string;
}) {
  const initial = members.find((member) => member.id === memberId)?.name.trim()[0]?.toLocaleUpperCase("tr") ?? "?";
  return (
    <span className={`person-tile ${personClass(members, memberId)}${small ? " person-tile--small" : ""}`} aria-hidden="true">
      {initial}
      {receiverId && <PersonTile members={members} memberId={receiverId} />}
    </span>
  );
}
