import { RegisterForm } from "@/features/auth";
import { sanitizeNextPath } from "@/lib/proxy-logic";

export default async function RegisterPage({
  searchParams
}: Readonly<{
  searchParams: Promise<{ next?: string | string[] }>;
}>) {
  const resolvedParams = await searchParams;
  const nextPath = sanitizeNextPath(resolvedParams.next);

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <RegisterForm nextPath={nextPath} />
    </main>
  );
}
