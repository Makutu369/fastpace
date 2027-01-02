import { Link } from "@tanstack/react-router";

export function Brand() {
  return (
    <Link to="/" className="brand">
      <img src="/icon.svg" alt="" width="27" height="27" />
      PaceSend
    </Link>
  );
}
