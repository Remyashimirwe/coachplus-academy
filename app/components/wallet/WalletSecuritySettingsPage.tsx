import WalletSecurityPanel, { type WalletSecurityEventView, type WalletSecuritySection } from "@/app/components/wallet/WalletSecurityPanel";
import { getRecentWalletSecurityEvents, getWalletSecurityState } from "@/app/lib/wallet-security";

export default async function WalletSecuritySettingsPage({
  userId,
  basePath,
  section,
}: {
  userId: number;
  basePath: string;
  section: WalletSecuritySection;
}) {
  const [state, events] = await Promise.all([
    getWalletSecurityState(userId),
    section === "overview" ? getRecentWalletSecurityEvents(userId) : Promise.resolve([]),
  ]);

  return (
    <WalletSecurityPanel
      basePath={basePath}
      section={section}
      setupMode={!state.configured}
      initialState={{
        ...state,
        events: events.map((event): WalletSecurityEventView => ({
          id: event.id,
          action: event.action,
          detail: event.detail,
          createdAt: event.createdAt.toISOString(),
        })),
      }}
    />
  );
}