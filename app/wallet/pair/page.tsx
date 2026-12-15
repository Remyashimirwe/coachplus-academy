import WalletDevicePairingPage from "@/app/components/wallet/WalletDevicePairingPage";

export default async function PairWalletDevicePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const params = await searchParams;
  const token = typeof params.token === "string" ? params.token : "";
  return <WalletDevicePairingPage token={token} />;
}