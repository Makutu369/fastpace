import { ContactAvatar } from "../../dashboard/app/components/contact-avatar";
export function Avatar({ account, to, name }: { account?: string; to: string; name: string }) {
  return <ContactAvatar className="avatar" accountId={account} recipient={to} name={name} />;
}
