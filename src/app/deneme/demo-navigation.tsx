import { NavigationFrame } from "../_components/household-navigation";

/** The demo lists its own sections: a section that needs an account must not appear here by accident. */
export default function DemoNavigation({ householdName, memberCount, ...navigation }: {
  householdName: string;
  memberCount: number;
  current?: "account" | "summary";
  onAddExpense?: () => void;
  back?: { href: string; label: string };
}) {
  return (
    <NavigationFrame
      {...navigation}
      label="Örnek evin bölümleri"
      brand={{ href: "/deneme", label: "Örnek ev hesabı" }}
      household={
        <div className="app-nav__household">
          <span className="app-nav__household-name">{householdName}</span>
          <span className="visually-hidden">, {memberCount} kişi</span>
        </div>
      }
      links={[{ section: "account", href: "/deneme" }, { section: "summary", href: "/deneme/ozet" }]}
      addHref="/deneme?add=expense"
    />
  );
}
