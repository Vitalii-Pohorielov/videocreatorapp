import { AuthGate } from "@/components/AuthGate";
import { ExpressVideoGenerationWorkspace } from "@/components/ExpressVideoGenerationWorkspace";

export default function ExpressVideoGenerationPage() {
  return (
    <AuthGate
      requirePremium
      title="Sign in to use Express Render"
      description="Google authentication is required to access Express Render."
      premiumTitle="Express Render is a Premium feature"
      premiumDescription="Upgrade your account to generate videos with Express Render."
    >
      <ExpressVideoGenerationWorkspace />
    </AuthGate>
  );
}
