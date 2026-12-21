import "./chandler.css";

export const metadata = {
  title: "CHANDLER | NOW4LATER",
  robots: { index: false, follow: false },
};

export default function ChandlerLayout({ children }: { children: React.ReactNode }) {
  return <div className="chandler-app">{children}</div>;
}
