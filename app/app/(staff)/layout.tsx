import { TopBar } from "@/components/TopBar";
import { getCurrentUser } from "@/lib/auth";
import { isDemoMode } from "@/lib/config";

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  return (
    <>
      <TopBar demo={isDemoMode()} user={user} />
      <main className="flex flex-1 flex-col">{children}</main>
      <footer className="mx-auto w-full max-w-[1200px] px-6 py-10 text-[14px] text-graphite">
        Built on Sully Text to JSON and Sully M1. Every flag cites the note line and the visit turn it rests on. Plain code matches the facts and raises the flags; M1 only rechecks them and suggests fixes, and plain code checks its answers. Nothing changes the note: a reviewer confirms or dismisses each flag and signs the check. Not medical advice.
      </footer>
    </>
  );
}
