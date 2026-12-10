import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { capturarDoFragmento } from "./services/credencial";

// Pareamento pelo fragmento (#token=...) antes de renderizar: grava a credencial e limpa a URL.
capturarDoFragmento();

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
