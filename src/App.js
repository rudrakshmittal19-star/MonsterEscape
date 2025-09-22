// src/App.jsx
import React from "react";
import MonsterEscape from "./MonsterEscape";

/**
 * App root
 * - Keeps the app shell minimal so you can later add a header/nav or settings panel.
 * - If you use index.js to render inside StrictMode, this component remains simple.
 */
export default function App() {
  return (
    <main style={{ minHeight: "100vh", display: "flex", alignItems: "stretch", justifyContent: "center" }}>
      <MonsterEscape />
    </main>
  );
}
