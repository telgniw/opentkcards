import { createRoot } from "react-dom/client";
import { App } from "./App.js";
import { fetchPack } from "./labels.js";
import "./theme.css";

await fetchPack();
createRoot(document.getElementById("root")!).render(<App />);
