import { LinkCodeForm } from "@/components/dashboard/link-code-form";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";

export default function LinkShopPage() {
  const botUsername = process.env.TELEGRAM_BOT_USERNAME || "Post2ShopBot";

  return (
    <div className="flex min-h-screen items-center justify-center bg-neutral-50 px-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Do&apos;koningizni ulang</CardTitle>
          <CardDescription>
            Do&apos;kon Telegram bot orqali yaratiladi. Dashboardga ulash uchun botga <code>/link</code> buyrug&apos;ini
            yuboring va olingan kodni shu yerga kiriting.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <ol className="list-decimal space-y-1 pl-5 text-sm text-neutral-600">
            <li>
              Telegram&apos;da <strong>@{botUsername}</strong> botini oching
            </li>
            <li>
              Hali do&apos;kon yaratmagan bo&apos;lsangiz <code>/start</code>, yaratgan bo&apos;lsangiz <code>/link</code>{" "}
              yozing
            </li>
            <li>Botdan kelgan 6 xonali kodni pastga kiriting</li>
          </ol>

          <LinkCodeForm />
        </CardContent>
      </Card>
    </div>
  );
}
