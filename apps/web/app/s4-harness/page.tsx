import { notFound } from "next/navigation";
import { S4Harness } from "./s4-harness";

export default function S4HarnessPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <S4Harness />;
}
