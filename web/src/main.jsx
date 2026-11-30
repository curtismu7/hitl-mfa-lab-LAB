import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./standalone-ui.css";
import "./agent-run/agent-run.css";
import "./evidence/evidence.css";
import "./components/JsonPane.css";
import "./components/VerifyMark.css";
import "./top-menu/top-menu.css";
import "./tokens.css";
import "./app.css";
import "./gate-ui.css";
import "./story/story.css";

createRoot(document.getElementById("root")).render(<App />);
