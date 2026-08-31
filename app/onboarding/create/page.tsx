import { CreateShopForm } from "@/components/dashboard/create-shop-form";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";

export default function CreateShopPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-neutral-50 px-4 py-10">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Website Builder</CardTitle>
          <CardDescription>
            Do&apos;koningizni yarating va sozlang. Keyinroq Telegram kanalingizni ham ulashingiz mumkin (Dashboard →
            Telegram).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CreateShopForm />
        </CardContent>
      </Card>
    </div>
  );
}
