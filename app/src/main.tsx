import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import App from "./App";
import { ThemeProvider } from "./lib/theme";
import { WellnessProvider } from "./lib/wellness";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <WellnessProvider>
        <App />
      </WellnessProvider>
    </ThemeProvider>
  </StrictMode>,
);
