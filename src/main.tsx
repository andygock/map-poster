import "@fontsource-variable/inter/wght.css";
import { createRoot } from "react-dom/client";
import { Route, Router, Switch } from "wouter";
import App from "./App";
import { CacheManager } from "./CacheManager";

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <Router base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
      <Switch>
        <Route path="/cache" component={CacheManager} />
        <Route component={App} />
      </Switch>
    </Router>,
  );
}
