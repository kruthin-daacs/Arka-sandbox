import { redirect } from "next/navigation";

/** Middleware bounces unauthenticated visitors to /login. */
export default function Home() {
  redirect("/surface");
}
