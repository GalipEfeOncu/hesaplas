import DemoBar from "./demo-bar";
import "./demo.css";

export default function DemoLayout({ children }: { children: React.ReactNode }) {
  return <><DemoBar />{children}</>;
}
