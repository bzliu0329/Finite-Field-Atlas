import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import FiniteFieldLab from "../app/FiniteFieldLab";
import "../app/globals.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <FiniteFieldLab />
  </StrictMode>,
);
