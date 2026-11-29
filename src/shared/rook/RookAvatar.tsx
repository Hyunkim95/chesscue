import portrait from "../../assets/brand/rook-avatar.webp";

export function RookAvatar({ className }: { readonly className?: string }) {
  return (
    <img className={className} src={portrait} alt="" width="28" height="28" />
  );
}
