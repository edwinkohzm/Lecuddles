import type { Pet } from "@/lib/types";

export function PetAvatar({ pet, size = 56 }: { pet: Pick<Pet, "name" | "photo_url">; size?: number }) {
  if (pet.photo_url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={pet.photo_url}
        alt={pet.name}
        width={size}
        height={size}
        className="shrink-0 rounded-full object-cover"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded-full bg-mint font-display text-teal"
      style={{ width: size, height: size, fontSize: size * 0.42 }}
    >
      {pet.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

/** "3 years old" style label from a birthday (YYYY-MM-DD). */
export function ageLabel(birthday: string | null) {
  if (!birthday) return null;
  const b = new Date(`${birthday}T00:00:00+08:00`);
  const now = new Date();
  let months = (now.getFullYear() - b.getFullYear()) * 12 + (now.getMonth() - b.getMonth());
  if (now.getDate() < b.getDate()) months -= 1;
  if (months < 0) return null;
  if (months < 12) return `${months} month${months === 1 ? "" : "s"} old`;
  const years = Math.floor(months / 12);
  return `${years} year${years === 1 ? "" : "s"} old`;
}

export function birthdayLabel(birthday: string | null) {
  if (!birthday) return null;
  return new Date(`${birthday}T00:00:00+08:00`).toLocaleDateString("en-SG", { timeZone: "Asia/Singapore", day: "numeric", month: "long" });
}
