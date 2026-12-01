import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./standalone-ui.css";
import "./th-bridge/th-bridge.css";
import "./tokens.css";
import "./agent-run/agent-run.css";
import "./diagram-kit/controls/diagram-controls.css";
import "./evidence/evidence.css";
import "./components/JsonPane.css";
import "./components/VerifyMark.css";
import "./top-menu/top-menu.css";
import "./app.css";
import "./story/story.css";

createRoot(document.getElementById("root")).render(<App />);
