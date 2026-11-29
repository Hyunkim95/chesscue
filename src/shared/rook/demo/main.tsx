import { createRoot } from "react-dom/client";
import "@fontsource/dm-sans/latin-500.css";
import "@fontsource/newsreader/latin-600.css";

import "../../../app/styles.css";
import { applyTokens } from "../../ui/apply-tokens";
import { MascotSheet } from "./MascotSheet";

applyTokens(document.documentElement.style);
const root = document.getElementById("root");
if (root) createRoot(root).render(<MascotSheet />);
