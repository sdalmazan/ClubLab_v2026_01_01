import { redirect } from "next/navigation";

interface PageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default async function LegacyOnboardingPlayerRedirectPage({
  params,
  searchParams,
}: PageProps) {
  const { locale } = await params;
  const sParams = await searchParams;

  const queryParams = new URLSearchParams();
  for (const [key, value] of Object.entries(sParams)) {
    if (typeof value === "string") {
      queryParams.set(key, value);
    } else if (Array.isArray(value)) {
      value.forEach((v) => queryParams.append(key, v));
    }
  }

  const queryString = queryParams.toString();
  redirect(`/${locale}/invite${queryString ? `?${queryString}` : ""}`);
}
