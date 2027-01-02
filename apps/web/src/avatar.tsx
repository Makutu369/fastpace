import { useContactPhoto } from "../../dashboard/app/components/contact-avatar";
import { initials } from "../../dashboard/app/lib/utils";
import { Avatar as Photo, AvatarImage, AvatarFallback } from "@/components/ui/avatar";

export function Avatar({ account, to, name }: { account?: string; to: string; name: string }) {
  const { ref, url } = useContactPhoto(account, to);
  return (
    <Photo ref={ref} aria-hidden className="size-9">
      {url && (
        <AvatarImage key={url} src={url} alt="" referrerPolicy="no-referrer" className="object-cover" />
      )}
      <AvatarFallback>{initials(name)}</AvatarFallback>
    </Photo>
  );
}
