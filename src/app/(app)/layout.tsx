import { Sidebar } from "@/components/layout/sidebar";
import { AICommandBar } from "@/components/layout/ai-command-bar";
import { ErrorBoundary } from "@/components/ui/error-boundary";

/** Chrome for signed-in pages. Auth pages use their own layout without it. */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="relative flex h-dvh min-h-dvh flex-col overflow-hidden md:flex-row">
        <Sidebar />
        <main className="min-w-0 flex-1 overflow-y-auto px-3 py-4 pb-24 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-7xl">
            <ErrorBoundary>{children}</ErrorBoundary>
          </div>
        </main>
      </div>
      <AICommandBar />
    </>
  );
}
