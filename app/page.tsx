import type { Metadata } from "next";
import FiniteFieldLab from "./FiniteFieldLab";

export const metadata: Metadata = {
  title: "Finite Field Atlas",
  description:
    "Explore subfields, Conway generators, Kronecker bases, and compatible matrix representations.",
};

export default function Home() {
  return <FiniteFieldLab />;
}
