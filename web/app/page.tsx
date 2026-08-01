import { Checker } from "@/components/Checker";

// The page itself is static; only the checker needs to be a client component.
export default function Home() {
  return (
    <main>
      <Checker />
    </main>
  );
}
