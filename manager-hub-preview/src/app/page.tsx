import { Suspense } from "react";
import { PreviewHub } from "@/components/preview-hub";
import { loadPreviewBundle } from "@/lib/seed-queries";

export const instant = false;

async function PreviewData() {
  "use cache";
  const data = await loadPreviewBundle();
  return <PreviewHub data={data} />;
}

export default function Page() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-3xl px-4 py-16 text-sm text-slate-600">
          Loading isolated Manager Hub preview…
        </main>
      }
    >
      <PreviewData />
    </Suspense>
  );
}
