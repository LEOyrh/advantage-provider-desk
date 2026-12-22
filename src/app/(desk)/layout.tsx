import { Shell } from "@/components/shell";
import { longDate } from "@/domain/dates";
import { getSession } from "@/server/session";

export default async function DeskLayout({ children }: LayoutProps<"/">) {
  const { person, people, now } = await getSession();
  return (
    <>
      <Shell person={person} people={people} today={longDate(now.toISOString().slice(0, 10))} />
      <main className="mx-auto max-w-[84rem] px-5 pb-20 pt-8">{children}</main>
      <footer className="mx-auto max-w-[84rem] px-5 pb-8 text-sm text-soft">Everyone and everything in here is made up.</footer>
    </>
  );
}
